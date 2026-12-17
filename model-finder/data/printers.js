// Printers in the picker. slots = colors it can load at once (combo / multicolor version).
// mix says how it handles different materials in one print:
//   'any'   separate nozzles or tool heads: no mixed-material warning
//   [pairs] only these pairs are officially supported; anything else gets a warning
//   'check' multicolor, but mixed-material support isn't verified here: soft note
//   'single' one color at a time
// Kobra X pairs come from Anycubic's store page (checked 2026-12-17).
export const PRINTERS = [
  {brand: 'Anycubic', name: 'Kobra X', slots: 4, mix: [['PLA', 'TPU 68D'], ['PLA', 'PVA'], ['TPU 68D', 'TPU 68D']], note: 'ACE Gen 2'},
  {brand: 'Anycubic', name: 'Kobra S1 Combo', slots: 4, mix: 'check', note: 'ACE Pro'},
  {brand: 'Anycubic', name: 'Kobra 3 Combo', slots: 4, mix: 'check', note: 'ACE Pro'},
  {brand: 'Anycubic', name: 'Kobra 3', slots: 1, mix: 'single'},
  {brand: 'Anycubic', name: 'Kobra 3 Max', slots: 1, mix: 'single'},
  {brand: 'Bambu Lab', name: 'A1 mini Combo', slots: 4, mix: 'check', note: 'AMS lite'},
  {brand: 'Bambu Lab', name: 'A1 Combo', slots: 4, mix: 'check', note: 'AMS lite'},
  {brand: 'Bambu Lab', name: 'P1S Combo', slots: 4, mix: 'check', note: 'AMS'},
  {brand: 'Bambu Lab', name: 'P2S Combo', slots: 4, mix: 'check', note: 'AMS 2 Pro'},
  {brand: 'Bambu Lab', name: 'X1 Carbon Combo', slots: 4, mix: 'check', note: 'AMS'},
  {brand: 'Bambu Lab', name: 'H2S Combo', slots: 4, mix: 'check', note: 'AMS 2 Pro'},
  {brand: 'Bambu Lab', name: 'H2D Combo', slots: 4, mix: 'any', note: 'Two nozzles'},
  {brand: 'Bambu Lab', name: 'A1 mini', slots: 1, mix: 'single'},
  {brand: 'Bambu Lab', name: 'A1', slots: 1, mix: 'single'},
  {brand: 'Prusa', name: 'MK4S', slots: 1, mix: 'single'},
  {brand: 'Prusa', name: 'MK4S + MMU3', slots: 5, mix: 'check', note: 'MMU3'},
  {brand: 'Prusa', name: 'Core One', slots: 1, mix: 'single'},
  {brand: 'Prusa', name: 'XL 5-toolhead', slots: 5, mix: 'any', note: 'Tool changer'},
  {brand: 'Creality', name: 'K2 Plus Combo', slots: 4, mix: 'check', note: 'CFS'},
  {brand: 'Creality', name: 'Hi Combo', slots: 4, mix: 'check', note: 'CFS-C'},
  {brand: 'Creality', name: 'K1C', slots: 1, mix: 'single'},
  {brand: 'Creality', name: 'K1 Max', slots: 1, mix: 'single'},
  {brand: 'Creality', name: 'Ender-3 V3', slots: 1, mix: 'single'},
  {brand: 'Elegoo', name: 'Centauri Carbon', slots: 1, mix: 'single'},
  {brand: 'Elegoo', name: 'Neptune 4 Pro', slots: 1, mix: 'single'},
  {brand: 'FlashForge', name: 'Adventurer 5M', slots: 1, mix: 'single'},
  {brand: 'FlashForge', name: 'AD5X', slots: 4, mix: 'check', note: 'IFS'},
  {brand: 'Qidi', name: 'Plus4', slots: 1, mix: 'single'},
  {brand: 'Qidi', name: 'Q1 Pro', slots: 1, mix: 'single'},
  {brand: 'Snapmaker', name: 'U1', slots: 4, mix: 'any', note: 'Tool changer'},
  {brand: 'Snapmaker', name: 'J1', slots: 2, mix: 'any', note: 'Two print heads'},
  {brand: 'Sovol', name: 'SV08', slots: 1, mix: 'single'},
];

export const printerId = p => p.brand + ' ' + p.name;
export const findPrinter = id => PRINTERS.find(p => printerId(p) === id) || PRINTERS[0];

// Material family used for warnings: 'TPU 95A' stays 'TPU 95A', 'PLA Silk' -> 'PLA', '' -> ''
export function family(material) {
  const m = String(material || '').toUpperCase();
  if (!m || m === '?') return '';
  const tpu = m.match(/TPU\s*(\d+\s*[AD])/);
  if (m.includes('TPU')) return tpu ? 'TPU ' + tpu[1].replace(/\s/g, '') : 'TPU';
  for (const f of ['PETG', 'PLA', 'ABS', 'ASA', 'PVA', 'PA', 'PC', 'HIPS']) if (m.includes(f)) return f;
  return m;
}

// Returns null (fine), or {level:'warn'|'note', text}
export function mixCheck(printer, materials) {
  const fams = [...new Set(materials.map(family).filter(Boolean))];
  if (fams.length < 2 || printer.mix === 'any') return null;
  if (printer.mix === 'single') return null;
  if (printer.mix === 'check') return {level: 'note', text: `Mixing ${fams.join(' and ')}: check that the ${printer.name} supports it.`};
  const ok = (a, b) => a === b || printer.mix.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const bad = [];
  for (let i = 0; i < fams.length; i++) for (let j = i + 1; j < fams.length; j++) if (!ok(fams[i], fams[j])) bad.push(fams[i] + ' + ' + fams[j]);
  return bad.length ? {level: 'warn', text: `The ${printer.name} doesn't support ${bad.join(', ')} in one print.`} : null;
}
