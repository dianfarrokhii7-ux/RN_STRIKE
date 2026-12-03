import { mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', 'three');
const target = path.join(root, 'public', 'vendor');
await mkdir(target, { recursive: true });
await copyFile(path.join(source, 'build', 'three.module.js'), path.join(target, 'three.module.js'));
await copyFile(path.join(source, 'examples', 'jsm', 'loaders', 'GLTFLoader.js'), path.join(target, 'GLTFLoader.js'));
console.log('Three.js browser modules copied into public/vendor');
