// Line icons, drawn on a 24 by 24 grid. They are decoration: the words are always beside them or in the label.
import { svg } from './dom.js';

const PATHS = {
  back: 'M15 5l-7 7 7 7', more: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500', close: 'M6 6l12 12M18 6L6 18',
  next: 'M9 5l7 7-7 7', grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  overview: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z', plan: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', explore: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  share: 'M12 15V3.500M8 7l4-3.500L16 7M7 11H5v10h14V11h-2', add: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 8v8M8 12h8',
  home: 'M4 11l8-7 8 7M6 10v10h12V10',
  train: 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 10h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4',
  bus: 'M5 4h14a1 1 0 0 1 1 1v12H4V5a1 1 0 0 1 1-1zM4 11h16M7 17v3M17 17v3M8 14h.01M16 14h.01',
  car: 'M5 16v3M19 16v3M3 16h18v-4l-2-1-2-5H7l-2 5-2 1zM7 13h.01M17 13h.01M5 11h14',
  moto: 'M5 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 16h6l4-6h-5M13 7h3l3 6',
  bike: 'M6 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM6 15.5l4-7h5l3 7M10 8.5l3 7H6M8.5 6H11M15 8.5V6h2',
  walk: 'M13 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM9 21l2.2-6-2-3 1-4.5 2.8 1 2 3 3 1M11.2 15l2.8 2 1 4M10.2 7.5l-3 2V13',
  plane: 'M10 13.5L3 11l1-1.500 7 .5 4.500-5C16.500 4 18.500 3.500 19.500 4.500s.5 3-.5 4l-5 4.500.5 7-1.500 1-3-6-3 2.500v2L6 21l-1.500-3.500L1.500 16 2.500 15h2z'
};
const THICK = { more: 3, grip: 2.6 };

export const icon = (name, size = 20) => svg('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': THICK[name] ?? 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' }, svg('path', { d: PATHS[name] }));

/** The picture on the first trip card: a mountain, the sun and a lake. */
export const scenery = () => svg('svg', { viewBox: '0 0 350 170', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', class: 'scenery' },
  svg('rect', { width: 350, height: 170, fill: '#F3D9C6' }), svg('circle', { cx: 262, cy: 50, r: 22, fill: '#E9825A' }),
  svg('path', { d: 'M0 118C60 112 108 66 140 38L150 33 163 36 172 32C208 66 262 110 350 118V170H0Z', fill: '#4F6F86' }),
  svg('path', { d: 'M112 65L140 38 150 33 163 36 172 32 203 62 190 58 180 68 166 57 152 70 138 58 126 68Z', fill: '#fff' }),
  svg('path', { d: 'M0 128C70 116 120 130 190 124S300 118 350 126V170H0Z', fill: '#2F5A4C' }), svg('path', { d: 'M0 146C90 138 200 150 350 142V170H0Z', fill: '#8FB9C9' }));
