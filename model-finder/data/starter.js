// Jay's spools (inventory from 2026-12-17). Colors come from the brand's line in the
// Open Filament Database where one matches; 'approx' marks colors picked by hand.
// Materials are PLA (regular or high-speed) unless Jay said otherwise (2026-12-17). Brand '' = not given.
// left: grams left on a 1 kg spool (new/full 1000, almost full 800, half 500, unknown null)
const S = (name, brand, material, hex, left, extra = {}) => ({name, brand, material, hex, left, ...extra});

export const JAY_SPOOLS = [
  S('Texture grey, high-speed', 'Anycubic', 'PLA', '#75787B', 1000),
  S('Grey, high-speed', '', 'PLA', '#75787B', 1000, {approx: true}),
  S('White', '', 'PLA', '#F4F4F2', 1000, {approx: true}),
  S('Tropical turquoise', '', 'PLA', '#009CBD', 1000),
  S('Blue', 'Anycubic', 'PLA', '#003594', 1000),
  S('Clear', 'Insignia', 'PETG', '#DDEEF2', 1000, {approx: true, clear: true}),
  S('Midnight sapphire glitter', 'Insignia', 'PLA', '#1B2A5E', 1000, {approx: true}),
  S('Neon green, high-speed', '', 'PLA', '#39E01F', 1000, {approx: true}),
  S('Matte silk white', 'Anycubic', 'PLA', '#E9E9E7', 800),
  S('Christmas green silk', '', 'PLA', '#008755', 800),
  S('Purple', 'Anycubic', 'PLA', '#6A6DCD', 800),
  S('Brick marble', 'Anycubic', 'PLA', '#9D4815', 800),
  S('Red silk', '', 'PLA', '#D22630', 800),
  S('Texture grey', 'Anycubic', 'PLA', '#75787B', 500),
  S('Pink and white silk', 'Anycubic', 'PLA', '#FCAFC0', 500),
  S('Spring leaf', 'Anycubic', 'PLA', '#89A84F', 500),
  S('Gold', 'Anycubic', 'PLA', '#F2A900', 500),
  S('Orange', 'Anycubic', 'PLA', '#FF7F32', 500),
  S('White, regular', 'Anycubic', 'PLA', '#EFF0F1', 500),
  S('White, Hyper', 'Creality', 'PLA', '#FFFFFF', 500),
  S('Neon green', '', 'TPU 95A', '#39E01F', null, {approx: true}),
];

export const INTERESTS = [
  {id: 'toys', label: 'Toys and figures', words: ['articulated', 'flexi', 'figure', 'fidget', 'toy']},
  {id: 'useful', label: 'Useful stuff', words: ['organizer', 'holder', 'storage box', 'desk', 'hook']},
  {id: 'decor', label: 'Decor and gifts', words: ['vase', 'ornament', 'lamp', 'sign', 'gift']},
  {id: 'cosplay', label: 'Cosplay and props', words: ['cosplay', 'helmet', 'sword', 'mask', 'prop']},
];

// Month-based picks (0 = January)
export const HOLIDAYS = [
  {months: [11], label: 'Christmas', words: ['christmas ornament', 'christmas tree', 'snowflake', 'santa', 'nativity']},
  {months: [0], label: 'Winter', words: ['snowflake', 'penguin', 'snowman']},
  {months: [1], label: "Valentine's Day", words: ['valentine', 'heart box', 'rose']},
  {months: [2], label: "St. Patrick's Day", words: ['shamrock', 'leprechaun']},
  {months: [3], label: 'Easter', words: ['easter egg', 'easter bunny']},
  {months: [4, 5], label: 'Summer', words: ['planter', 'fidget', 'garden']},
  {months: [6], label: 'Fourth of July', words: ['fourth of july', 'american flag', 'firework']},
  {months: [7, 8], label: 'Back to school', words: ['desk organizer', 'pencil holder', 'bookmark']},
  {months: [9], label: 'Halloween', words: ['halloween', 'skull', 'pumpkin', 'bat', 'ghost']},
  {months: [10], label: 'Thanksgiving', words: ['turkey', 'thanksgiving', 'autumn leaf']},
];
