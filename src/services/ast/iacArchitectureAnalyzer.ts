import fs from 'node:fs';
import path from 'node:path';

export type IacProviderKind = 'DOCKER' | 'DOCKER_COMPOSE' | 'KUBERNETES' | 'TERRAFORM';

export interface IacResourceNode {
  provider: IacProviderKind;
  kind: string;
  name: string;
  file: string;
  ports: number[];
  images: string[];
}

export interface IacMisconfigurationFinding {
  ruleId:
    | 'OPEN_INGRESS_0_0_0_0'
    | 'UNPINNED_LATEST_IMAGE'
    | 'PRIVILEGED_CONTAINER'
    | 'HTTP_WITHOUT_TLS_INGRESS';
  severity: 'HIGH' | 'MEDIUM';
  file: string;
  resource: string;
  message: string;
}

export interface IacTopologyReport {
  provenance: 'STATIC_ANALYSIS';
  scannedFiles: number;
  resources: IacResourceNode[];
  services: string[];
  exposedPorts: number[];
  misconfigurations: IacMisconfigurationFinding[];
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', '.onespec-vault', 'coverage']);

function walkIacFiles(rootDir: string): string[] {
  const results: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const lower = entry.name.toLowerCase();
        if (
          lower === 'dockerfile' ||
          lower.startsWith('dockerfile.') ||
          lower.endsWith('.tf') ||
          lower.endsWith('.yml') ||
          lower.endsWith('.yaml')
        ) {
          results.push(full);
        }
      }
    }
  };
  walk(rootDir);
  return results;
}

function extractNumbers(matches: IterableIterator<RegExpMatchArray>): number[] {
  const nums = new Set<number>();
  for (const m of matches) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n > 0 && n <= 65535) nums.add(n);
  }
  return Array.from(nums).sort((a, b) => a - b);
}

export function analyzeRepoIacTopology(repoDir: string): IacTopologyReport {
  const files = walkIacFiles(repoDir);
  const resources: IacResourceNode[] = [];
  const misconfigurations: IacMisconfigurationFinding[] = [];
  const serviceSet = new Set<string>();
  const portSet = new Set<number>();
  let scannedFiles = 0;

  for (const absPath of files) {
    const rel = path.relative(repoDir, absPath).replace(/\\/g, '/');
    const base = path.basename(absPath).toLowerCase();
    let content = '';
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    if (base === 'dockerfile' || base.startsWith('dockerfile.')) {
      scannedFiles++;
      const images = Array.from(content.matchAll(/^\s*FROM\s+([^\s]+)/gim)).map((m) => m[1]);
      const ports = extractNumbers(content.matchAll(/^\s*EXPOSE\s+(\d+)/gim));
      ports.forEach((p) => portSet.add(p));
      resources.push({ provider: 'DOCKER', kind: 'ContainerImage', name: rel, file: rel, ports, images });
      for (const img of images) {
        if (/:latest$/i.test(img)) {
          misconfigurations.push({
            ruleId: 'UNPINNED_LATEST_IMAGE',
            severity: 'MEDIUM',
            file: rel,
            resource: img,
            message: `Dockerfile uses unpinned ":latest" base image (${img}). Pin to immutable version or SHA digest.`,
          });
        }
      }
      continue;
    }

    if (base.endsWith('.tf')) {
      scannedFiles++;
      const resMatches = content.matchAll(/resource\s+"([^"]+)"\s+"([^"]+)"\s*\{([\s\S]*?)\n\}/g);
      for (const m of resMatches) {
        const tfType = m[1];
        const tfName = m[2];
        const block = m[3] || '';
        const ports = extractNumbers(block.matchAll(/(?:from_port|to_port|port)\s*=\s*(\d+)/g));
        ports.forEach((p) => portSet.add(p));
        const resLabel = `${tfType}.${tfName}`;
        resources.push({ provider: 'TERRAFORM', kind: tfType, name: tfName, file: rel, ports, images: [] });
        serviceSet.add(resLabel);

        if (/0\.0\.0\.0\/0/.test(block) && /ingress|security_group|firewall/i.test(tfType + block)) {
          misconfigurations.push({
            ruleId: 'OPEN_INGRESS_0_0_0_0',
            severity: 'HIGH',
            file: rel,
            resource: resLabel,
            message: `Terraform resource ${resLabel} allows unrestricted 0.0.0.0/0 ingress.`,
          });
        }
      }
      continue;
    }

    if (base.includes('docker-compose') || base === 'compose.yml' || base === 'compose.yaml') {
      scannedFiles++;
      const servicesSection = content.split(/^services:\s*$/m)[1] || '';
      const svcBlocks = servicesSection.split(/\n(?=\s{2}[a-zA-Z0-9_-]+:\s*$)/);
      for (const block of svcBlocks) {
        const header = block.match(/^\s*([a-zA-Z0-9_-]+):\s*$/m);
        if (!header) continue;
        const svcName = header[1];
        serviceSet.add(svcName);
        const images = Array.from(block.matchAll(/image:\s*['"]?([^\s'"]+)/g)).map((m) => m[1]);
        const ports = extractNumbers(block.matchAll(/['"]?(\d+):\d+['"]?/g));
        ports.forEach((p) => portSet.add(p));
        resources.push({
          provider: 'DOCKER_COMPOSE',
          kind: 'ComposeService',
          name: svcName,
          file: rel,
          ports,
          images,
        });
        for (const img of images) {
          if (/:latest$/i.test(img)) {
            misconfigurations.push({
              ruleId: 'UNPINNED_LATEST_IMAGE',
              severity: 'MEDIUM',
              file: rel,
              resource: svcName,
              message: `Docker Compose service "${svcName}" uses unpinned image tag (${img}).`,
            });
          }
        }
        if (/privileged:\s*true/i.test(block)) {
          misconfigurations.push({
            ruleId: 'PRIVILEGED_CONTAINER',
            severity: 'HIGH',
            file: rel,
            resource: svcName,
            message: `Docker Compose service "${svcName}" runs with privileged: true.`,
          });
        }
      }
      continue;
    }

    if (/apiVersion:\s*\S+/m.test(content) && /kind:\s*(Deployment|Service|Ingress|StatefulSet)/m.test(content)) {
      scannedFiles++;
      const docs = content.split(/^---\s*$/m);
      for (const doc of docs) {
        const kindMatch = doc.match(/^kind:\s*(Deployment|Service|Ingress|StatefulSet)\s*$/m);
        if (!kindMatch) continue;
        const kind = kindMatch[1];
        const nameMatch = doc.match(/metadata:\s*[\s\S]*?\n\s+name:\s*['"]?([a-zA-Z0-9._-]+)['"]?/);
        const name = nameMatch ? nameMatch[1] : `${kind.toLowerCase()}-unnamed`;
        const images = Array.from(doc.matchAll(/image:\s*['"]?([^\s'"]+)/g)).map((m) => m[1]);
        const ports = extractNumbers(doc.matchAll(/(?:containerPort|port):\s*(\d+)/g));
        ports.forEach((p) => portSet.add(p));
        serviceSet.add(`${kind}/${name}`);
        resources.push({ provider: 'KUBERNETES', kind, name, file: rel, ports, images });

        for (const img of images) {
          if (/:latest$/i.test(img)) {
            misconfigurations.push({
              ruleId: 'UNPINNED_LATEST_IMAGE',
              severity: 'MEDIUM',
              file: rel,
              resource: `${kind}/${name}`,
              message: `Kubernetes ${kind}/${name} deploys unpinned ":latest" image (${img}).`,
            });
          }
        }
        if (/privileged:\s*true/i.test(doc)) {
          misconfigurations.push({
            ruleId: 'PRIVILEGED_CONTAINER',
            severity: 'HIGH',
            file: rel,
            resource: `${kind}/${name}`,
            message: `Kubernetes ${kind}/${name} enables privileged container execution.`,
          });
        }
        if (kind === 'Ingress' && !/\btls:\s*$/m.test(doc)) {
          misconfigurations.push({
            ruleId: 'HTTP_WITHOUT_TLS_INGRESS',
            severity: 'MEDIUM',
            file: rel,
            resource: `Ingress/${name}`,
            message: `Kubernetes Ingress/${name} does not declare a TLS block.`,
          });
        }
      }
    }
  }

  return {
    provenance: 'STATIC_ANALYSIS',
    scannedFiles,
    resources,
    services: Array.from(serviceSet).sort(),
    exposedPorts: Array.from(portSet).sort((a, b) => a - b),
    misconfigurations,
  };
}
