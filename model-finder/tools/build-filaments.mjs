// Builds model-finder/data/filaments.json from a clone of the Open Filament Database
// (https://github.com/SimplyPrint/open-filament-database, MIT).
// Usage: node build-filaments.mjs <path-to-open-filament-database>
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = process.argv[2];
if (!root) { console.error('Usage: node build-filaments.mjs <open-filament-database folder>'); process.exit(1); }
const dataDir = path.join(root, 'data');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'filaments.json');

const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const dirs = d => fs.existsSync(d) ? fs.readdirSync(d, {withFileTypes: true}).filter(e => e.isDirectory()).map(e => e.name) : [];
// "ChristmasGreen" -> "Christmas green", "TextureGrey" -> "Texture grey"
const nice = s => {
  const t = String(s).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
};
const hexOk = h => typeof h === 'string' && /^#?[0-9a-f]{6}$/i.test(h);

const brands = [];
let colors = 0;
for (const b of dirs(dataDir)) {
  const brand = read(path.join(dataDir, b, 'brand.json'));
  if (!brand) continue;
  const lines = [];
  for (const mat of dirs(path.join(dataDir, b))) {
    const matInfo = read(path.join(dataDir, b, mat, 'material.json'));
    const material = (matInfo && matInfo.material) || mat;
    for (const fil of dirs(path.join(dataDir, b, mat))) {
      const fInfo = read(path.join(dataDir, b, mat, fil, 'filament.json'));
      if (!fInfo) continue;
      const list = [];
      for (const v of dirs(path.join(dataDir, b, mat, fil))) {
        const vInfo = read(path.join(dataDir, b, mat, fil, v, 'variant.json'));
        if (!vInfo || vInfo.discontinued) continue;
        let hex = vInfo.color_hex;
        if (Array.isArray(hex)) hex = hex[0];
        if (!hexOk(hex)) continue;
        const sizes = read(path.join(dataDir, b, mat, fil, v, 'sizes.json')) || [];
        const s175 = sizes.find(s => s.diameter === 1.75) || sizes[0] || {};
        const buy = (s175.purchase_links || [])[0];
        const traits = Object.keys(vInfo.traits || {}).filter(k => vInfo.traits[k]).join(',');
        list.push([nice(vInfo.name || v), '#' + hex.replace('#', '').toUpperCase(), s175.gtin || '', buy ? buy.url : '', traits]);
        colors++;
      }
      if (list.length) lines.push([fInfo.name || nice(fil), material, list.sort((a, b) => a[0].localeCompare(b[0]))]);
    }
  }
  if (lines.length) brands.push([brand.name, lines.sort((a, b) => a[0].localeCompare(b[0]))]);
}
brands.sort((a, b) => a[0].localeCompare(b[0]));
fs.mkdirSync(path.dirname(out), {recursive: true});
fs.writeFileSync(out, JSON.stringify({
  source: 'Open Filament Database by SimplyPrint ApS and contributors, MIT license',
  built: new Date().toISOString().slice(0, 10),
  fields: ['name', 'hex', 'gtin', 'buy', 'traits'],
  brands
}));
console.log(`${brands.length} brands, ${colors} colors -> ${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
