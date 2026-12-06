import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const brandArg = args.find((a) => a.startsWith('--brand='));
const brandName = brandArg ? brandArg.split('=')[1] : 'simora';

const rootDir = path.resolve(import.meta.dirname, '..');
const brandSource = path.join(rootDir, 'brands', `${brandName}.json`);
const targetBrandFile = path.join(rootDir, 'brand.json');

if (fs.existsSync(brandSource)) {
  fs.copyFileSync(brandSource, targetBrandFile);
  console.log(`[build-brand] Applied brand config from ${brandSource}`);
} else {
  console.log(`[build-brand] Using default brand.json (${brandName})`);
}

const brand = JSON.parse(fs.readFileSync(targetBrandFile, 'utf8'));
const productName = brand.windowTitle || `${brand.name} POS`;
const appId = `com.${brand.slug || brandName}.pos`;

console.log(`[build-brand] Building Vite SPA for ${productName}...`);
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

console.log(`[build-brand] Packaging Universal (x64 + ia32) NSIS Windows Installer (${productName})...`);
execSync(
  `npx electron-builder --win nsis --x64 --ia32 --config.productName="${productName}" --config.appId="${appId}"`,
  { cwd: rootDir, stdio: 'inherit' }
);

console.log(`[build-brand] Done! Installer written to ${path.join(rootDir, 'release')}`);
