// Renders the PNG app icons from public/icons/icon.svg: `node scripts/make-icons.mjs` (in apps/web).
// Uses Playwright's Chromium, so no image tool is needed. The PNGs are committed.
import { readFile, writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { chromium } from '@playwright/test';

const dir = new URL('../public/icons/', import.meta.url);
const source = await readFile(new URL('icon.svg', dir), 'utf8');

// Maskable and Apple icons are cut to shape by the system: full-bleed ground, no corners of ours.
const square = source.replace(' rx="112"', '');
// Android may crop to a circle of 80% of the width: the mark is drawn smaller inside it.
const maskable = square.replace(
  '<g id="mark">',
  '<g id="mark" transform="translate(256 256) scale(0.92) translate(-256 -256)">',
);

const icons = [
  ['icon-192.png', 192, source],
  ['icon-512.png', 512, source],
  ['icon-maskable-512.png', 512, maskable],
  ['apple-touch-icon.png', 180, square],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, svg] of icons) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await writeFile(new URL(name, dir), await page.screenshot({ omitBackground: true }));
}
await browser.close();
