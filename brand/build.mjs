// The whole identity, generated. Edit the constants, run `npm run brand`.
//
// The mark: three vertical bars of decreasing width. The first is what you
// spend, the last is a hairline — what you set aside. "Tabi" is Tagalog for
// beside, and *itabi* is to set aside.
//
// ponytail: one script, no design tool. Every asset comes from these numbers.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const assets = join(here, '..', 'assets');

export const INK = '#0A0A0A';
export const PAPER = '#FFFFFF';

// The mark lives in a 100 x 100 box. Everything else scales from it.
// Four rules, each a little narrower, the last one a hairline. The gap never
// changes, so the eye reads one object getting smaller, not four shapes.
export const WIDTHS = [17, 11, 6, 2.5];
const GAP = 7;
const TOP = 20;
const HEIGHT = 60;

export const BARS = (() => {
  const span = WIDTHS.reduce((n, w) => n + w, 0) + GAP * (WIDTHS.length - 1);
  let x = (100 - span) / 2;
  return WIDTHS.map((w) => {
    const bar = { x, w };
    x += w + GAP;
    return bar;
  });
})();

function bars(fill) {
  return BARS.map(({ x, w }) => {
    const r = Math.min(w / 2, 2);
    return `<rect x="${x}" y="${TOP}" width="${w}" height="${HEIGHT}" rx="${r}" fill="${fill}"/>`;
  }).join('\n    ');
}

/** The mark on its own, on nothing. */
function mark(fill) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
    ${bars(fill)}
  </svg>`;
}

/** The app icon: paper bars on an ink square. */
function icon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
    <rect width="100" height="100" fill="${INK}"/>
    ${bars(PAPER)}
  </svg>`;
}

/**
 * Android draws the foreground inside a circle of 66%, so the mark shrinks to
 * fit that circle and nothing is cut.
 */
function adaptive(fill) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
    <g transform="translate(17 17) scale(0.66)">
      ${bars(fill)}
    </g>
  </svg>`;
}

function plain(fill, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
    ${color ? `<rect width="100" height="100" fill="${color}"/>` : ''}
    ${bars(fill)}
  </svg>`;
}

const png = (svg, size) =>
  sharp(Buffer.from(svg)).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

const FILES = [
  // Brand sources, for anything made later.
  ['brand/mark-ink.svg', mark(INK)],
  ['brand/mark-paper.svg', mark(PAPER)],
  ['brand/icon.svg', icon()],
];

const IMAGES = [
  ['assets/icon.png', icon(), 1024],
  ['assets/android-icon-foreground.png', adaptive(PAPER), 1024],
  ['assets/android-icon-background.png', plain(INK, INK), 1024],
  ['assets/android-icon-monochrome.png', adaptive(PAPER), 1024],
  ['assets/favicon.png', icon(), 64],
  // The splash shows the mark alone. The colour behind it comes from app.json.
  ['assets/splash-icon.png', plain(INK), 512],
  ['assets/splash-icon-dark.png', plain(PAPER), 512],
];

const root = join(here, '..');
await mkdir(here, { recursive: true });
await mkdir(assets, { recursive: true });

for (const [path, body] of FILES) {
  await writeFile(join(root, path), body);
  console.log('wrote', path);
}
for (const [path, svg, size] of IMAGES) {
  await writeFile(join(root, path), await png(svg, size));
  console.log('wrote', path, `${size}px`);
}
console.log('\nbrand built');
