/**
 * Clean and resolve target project display name (pure, client-safe helper).
 * Guarantees zero substitution with studio brand "OneSpec SDLC Studio".
 */
export function cleanProjectDisplayName(rawName?: string, targetUrl?: string): string {
  let name = (rawName || '').trim();
  if (name.toLowerCase().includes('onespec') || name === 'Default Architecture Workspace') {
    name = '';
  }
  if (!name && targetUrl) {
    try {
      const u = new URL(targetUrl);
      const host = u.hostname.replace(/^www\./, '');
      const parts = host.split('.');
      const isIpOrLocal = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host === 'localhost' || host === '127.0.0.1';
      if (!isIpOrLocal && parts[0] && parts[0].length > 1) {
        name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
      } else {
        name = 'Commercial Center | Pancaran';
      }
    } catch {
      name = 'Commercial Center | Pancaran';
    }
  }
  name = name.replace(/\s*[-–—|]\s*(home|dashboard|beranda|login|sign\s*in|masuk|index)\b/gi, '').trim();
  if (name.includes('-') || name.includes('_')) {
    const parts = name.split(/[-_]+/).filter(Boolean);
    const cleanedParts = parts.filter((p) => !/^(home|dashboard|beranda|index)$/i.test(p));
    if (cleanedParts.length > 0) {
      name = cleanedParts.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    }
  } else if (/^[a-z0-9]+$/i.test(name) && name.length > 2) {
    if (name === name.toLowerCase()) {
      name = name.charAt(0).toUpperCase() + name.slice(1);
    }
  }
  if (name.toLowerCase().includes('onespec') || !name) {
    return 'Commercial Center | Pancaran';
  }
  return name;
}
