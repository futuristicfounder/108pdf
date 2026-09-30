// Generates the favicon kit and social image from the vector logo in public/brand/assets.
// Run with: node scripts/build-icons.mjs
import sharp from 'sharp';
import { readFile, writeFile, copyFile } from 'node:fs/promises';

const pub = new URL('../public/', import.meta.url);
const brand = new URL('brand/assets/', pub);
const tile = await readFile(new URL('logo.svg', brand));
const mascot = await readFile(new URL('logo-transparent.svg', brand));

const png = (svg, size) => sharp(svg, { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** Mascot centred on an opaque square, `scale` of the canvas. Used where the OS applies its own mask. */
async function onSquare(size, scale, bg = '#ffffff') {
  const inner = Math.round(size * scale);
  const art = await png(mascot, inner);
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: art, gravity: 'centre' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Multi-image ICO with PNG payloads (supported by every browser since IE Vista era). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...images.map((x) => x.data)]);
}

const out = (name, data) => writeFile(new URL(name, pub), data);
const outBrand = (name, data) => writeFile(new URL(name, brand), data);

// Tab icons keep the rounded white tile with transparent corners.
const f16 = await png(tile, 16);
const f32 = await png(tile, 32);
const f48 = await png(tile, 48);
const f64 = await png(tile, 64);
await outBrand('favicon-16.png', f16);
await outBrand('favicon-32.png', f32);
await outBrand('favicon-48.png', f48);
await outBrand('favicon-64.png', f64);
await out('favicon.ico', ico([{ size: 16, data: f16 }, { size: 32, data: f32 }, { size: 48, data: f48 }]));
await copyFile(new URL('favicon.svg', brand), new URL('favicon.svg', pub));

// iOS fills transparency with black, so the touch icon is opaque and full-bleed.
const apple = await onSquare(180, 0.78);
await out('apple-touch-icon.png', apple);
await outBrand('apple-touch-icon.png', apple);

// PWA / Android icons.
await out('icon-192.png', await png(tile, 192));
await out('icon-512.png', await png(tile, 512));
// Maskable: art inside the 80% safe zone on an opaque background.
await out('icon-maskable-512.png', await onSquare(512, 0.66));

// Social share card (1200 x 630).
const logo = (await png(tile, 220)).toString('base64');
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f5f5f7"/><stop offset="1" stop-color="#e8f1fc"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1080" cy="80" r="260" fill="#0066cc" opacity="0.06"/>
  <image href="data:image/png;base64,${logo}" x="84" y="84" width="132" height="132"/>
  <text x="236" y="168" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="56" font-weight="700" fill="#1d1d1f" letter-spacing="-1.5">108<tspan fill="#0066cc">pdf</tspan></text>
  <text x="84" y="350" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="84" font-weight="700" fill="#1d1d1f" letter-spacing="-3">Small tasks.</text>
  <text x="84" y="446" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="84" font-weight="700" fill="#0066cc" letter-spacing="-3">Big relief.</text>
  <text x="84" y="532" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="30" fill="#6e6e73">Free PDF and image tools that run in your browser. No uploads.</text>
</svg>`;
await out('og.png', await sharp(Buffer.from(og)).png({ compressionLevel: 9 }).toBuffer());

console.log('Icons written.');
