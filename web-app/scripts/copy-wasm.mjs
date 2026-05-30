import { copyFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const publicDir = join(root, 'public');
const wasmSource = join(root, 'node_modules', 'web-ifc');

if (!existsSync(publicDir)) {
  mkdirSync(publicDir, { recursive: true });
}

const wasmFiles = readdirSync(wasmSource).filter(f => f.endsWith('.wasm'));
for (const file of wasmFiles) {
  const src = join(wasmSource, file);
  const dest = join(publicDir, file);
  copyFileSync(src, dest);
  console.log(`✅ Copied ${file} → public/`);
}

console.log('✅ WASM files ready!');
