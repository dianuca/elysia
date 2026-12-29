// The map of ELYSIA and every number worth tuning in one place.

export const HALF = 130; // the world spans -130..130 m on both axes
export const WATER = -1.0;

export const PLACES = [
  { id: 'meadow', name: 'The Awakening Meadow', line: 'Where the first seed landed.', x: 0, z: 0, r: 34, stand: [6, 21] },
  { id: 'woods', name: 'The Whispering Woods', line: 'The trees talk when the wind lets them.', x: -72, z: 22, r: 32, stand: [-54, 17] },
  { id: 'caverns', name: 'The Crystal Caverns', line: 'Light went to sleep here and dreamed in colour.', x: -46, z: -66, r: 27, stand: [-44, -62] },
  { id: 'falls', name: 'The Floating Waterfalls', line: 'Water that forgot which way was down.', x: 40, z: -68, r: 31, stand: [31, -47] },
  { id: 'sanctuary', name: 'The Ancient Sanctuary', line: 'Someone knelt to listen and never got up.', x: 76, z: 8, r: 28, stand: [60, 7] },
  { id: 'celestial', name: 'The Celestial Garden', line: 'Flowers tall enough to touch the evening.', x: 10, z: 78, r: 27, stand: [6, 63] },
];
export const place = (id) => PLACES.find((p) => p.id === id);

// The river leaves the floating falls, loops the meadow and drains west.
export const RIVER = [[40, -68], [35, -46], [43, -24], [36, -2], [38, 24], [24, 45], [-12, 50], [-42, 52], [-84, 62], [-134, 74]];

export const PATHS = [
  [[0, 8], [-18, 15], [-36, 11], [-54, 17], [-72, 22]],
  [[-7, -3], [-16, -20], [-30, -40], [-46, -66], [-60, -88]],
  [[5, -7], [12, -24], [24, -38], [30, -46]],
  [[8, 2], [24, 7], [44, 3], [60, 7], [76, 8]],
  [[3, 9], [2, 26], [9, 44], [5, 60], [10, 78]],
  [[-66, 10], [-74, -14], [-70, -40], [-46, -66]],
  [[-30, -58], [-10, -60], [14, -52], [30, -46]],
  [[52, -50], [66, -34], [74, -14], [76, 8]],
  [[74, 24], [58, 46], [36, 62], [10, 78]],
];

// Only the Light magic shows these.
export const HIDDEN_PATHS = [
  [[-72, 22], [-86, 34], [-98, 28], [-104, 8]],
  [[76, 8], [92, -2], [98, -22], [90, -40]],
  [[10, 78], [-6, 92], [-28, 90], [-40, 78]],
  [[0, -9], [-3, -30], [4, -46], [2, -76]],
];

export const GARDEN = { x: 15, z: 16, r: 7.6 };

export const MAGICS = [
  { id: 'growth', name: 'Growth', color: '#b6e35a', hint: 'Hurry leaf, vine and flower along.' },
  { id: 'light', name: 'Light', color: '#ffd98a', hint: 'Show paths the dark is keeping.' },
  { id: 'water', name: 'Water', color: '#7fd4f2', hint: 'Bring dry ground back.' },
  { id: 'wind', name: 'Wind', color: '#dfe9ff', hint: 'Move leaves, seeds and ash.' },
];

export const SEASONS = [
  { id: 'spring', name: 'Spring' },
  { id: 'summer', name: 'Summer' },
  { id: 'autumn', name: 'Autumn' },
  { id: 'winter', name: 'Winter' },
];

// Each wound asks for one or two kinds of magic, in order.
export const WOUNDS = [
  { x: -13, z: 9, r: 6.5, need: ['water'], title: 'Parched hollow' },
  { x: 15, z: -13, r: 6.5, need: ['growth'], title: 'Bare ground' },
  { x: -58, z: 30, r: 7.5, need: ['wind', 'growth'], title: 'Ash clearing' },
  { x: -84, z: 14, r: 7.5, need: ['light'], title: 'Swallowed glade' },
  { x: -36, z: -46, r: 7, need: ['water', 'growth'], title: 'Cracked threshold' },
  { x: -52, z: -72, r: 6, need: ['light'], title: 'Sleeping crystals' },
  { x: 20, z: -58, r: 7.5, need: ['water'], title: 'Silent shore' },
  { x: 60, z: -56, r: 7.5, need: ['wind'], title: 'Drowned in dust' },
  { x: 66, z: 20, r: 7, need: ['growth', 'light'], title: 'Forgotten court' },
  { x: 88, z: -4, r: 7, need: ['wind', 'water'], title: 'Weathered steps' },
  { x: -2, z: 72, r: 6.5, need: ['light', 'growth'], title: 'Dimmed bed' },
  { x: 21, z: 86, r: 6.5, need: ['water', 'light'], title: 'Empty star pool' },
];

// Things you can find, plant and grow.
export const SEEDS = [
  { id: 'moonbell', name: 'Moonbell', model: 'moonbell', scale: 1.5, color: '#b9a8ff' },
  { id: 'sunwhorl', name: 'Sunwhorl', model: 'sunwhorl', scale: 1.5, color: '#ffc86b' },
  { id: 'frostlily', name: 'Frostlily', model: 'frostlily', scale: 2.0, color: '#a9e6ff' },
  { id: 'glasscap', name: 'Glasscap', model: 'glasscap', scale: 1.9, color: '#7ff0d2' },
  { id: 'emberfern', name: 'Emberfern', model: 'fern', scale: 1.25, color: '#ff9a6b' },
  { id: 'starflower', name: 'Starflower', model: 'starflower', scale: 0.62, color: '#ff9fd0' },
];
export const GROW_MS = 5 * 60 * 1000; // a seed needs five minutes, open tab or not
