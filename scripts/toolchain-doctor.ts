import { probeToolchain } from '../src/services/platform/toolCapabilityRegistry';

const tools = probeToolchain();
for (const tool of tools) {
  console.log(`${tool.status === 'AVAILABLE' ? 'OK ' : '-- '} ${tool.displayName.padEnd(28)} ${tool.category.padEnd(18)} ${tool.status}${tool.version ? ` (${tool.version})` : ''}`);
  if (tool.status !== 'AVAILABLE') console.log(`   install: ${tool.installHint}`);
}
const available = tools.filter((t) => t.status === 'AVAILABLE').length;
console.log(`\nToolchain available: ${available}/${tools.length}`);
