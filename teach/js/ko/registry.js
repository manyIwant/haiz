// Knowledge Object registry. A course names its object; the runtime loads only that module.
export const KO = {
  freefall: () => import('./freefall.js'),
  monotonic: () => import('./monotonic.js'),
  earth: () => import('./earth.js'),
  membrane: () => import('./membrane.js'),
  origins: () => import('./origins.js'),
  terrain: () => import('./terrain.js'),
  cell: () => import('./cell.js'),
};
export const COURSES = {
  'free-fall': () => import('../../courses/free-fall.js'),
  monotonic: () => import('../../courses/monotonic.js'),
  'earth-motion': () => import('../../courses/earth-motion.js'),
  'cell-membrane': () => import('../../courses/cell-membrane.js'),
  'early-china': () => import('../../courses/early-china.js'),
  'contour-terrain': () => import('../../courses/contour-terrain.js'),
  'cell-organelles': () => import('../../courses/cell-organelles.js'),
};
