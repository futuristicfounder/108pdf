/*
 * Reads and writes the DPI stored in JPEG and PNG files without touching the pixels.
 * JPEG keeps DPI in two places: the JFIF APP0 header and the EXIF XResolution/YResolution
 * tags. Windows and most portals read EXIF first when it exists, so both are updated.
 * PNG keeps it in the pHYs chunk as pixels per metre.
 */

export interface DpiInfo {
  x: number;
  y: number;
  /** Where the value came from. */
  source: 'exif' | 'jfif' | 'png' | 'none';
}

const u16 = (b: Uint8Array, i: number, le: boolean) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
const u32 = (b: Uint8Array, i: number, le: boolean) =>
  (le ? b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24) : (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

function w16(b: Uint8Array, i: number, v: number, le: boolean) {
  if (le) {
    b[i] = v & 255;
    b[i + 1] = (v >> 8) & 255;
  } else {
    b[i] = (v >> 8) & 255;
    b[i + 1] = v & 255;
  }
}
function w32(b: Uint8Array, i: number, v: number, le: boolean) {
  for (let k = 0; k < 4; k++) b[i + (le ? k : 3 - k)] = (v >>> (8 * k)) & 255;
}

export const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;
export const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

/** Walks JPEG marker segments up to the image data. */
export function* jpegSegments(b: Uint8Array) {
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    if (marker === 0xda || marker === 0xd9) return;
    const len = (b[i + 2] << 8) | b[i + 3];
    yield { marker, start: i, data: i + 4, len };
    i += 2 + len;
  }
}

/** Location of the EXIF TIFF block inside a JPEG, if any. */
export function findExif(b: Uint8Array) {
  for (const s of jpegSegments(b)) {
    if (s.marker === 0xe1 && b[s.data] === 0x45 && b[s.data + 1] === 0x78 && b[s.data + 2] === 0x69 && b[s.data + 3] === 0x66) {
      const tiff = s.data + 6;
      const le = b[tiff] === 0x49;
      return { tiff, le, end: s.start + 2 + s.len };
    }
  }
  return null;
}

/** IFD0 entries for resolution tags, with byte offsets into the file. */
function exifResolution(b: Uint8Array) {
  const ex = findExif(b);
  if (!ex) return null;
  const { tiff, le } = ex;
  const ifd = tiff + u32(b, tiff + 4, le);
  if (ifd + 2 > b.length) return null;
  const n = u16(b, ifd, le);
  const r: { x?: number; y?: number; unit?: number; le: boolean; tiff: number } = { le, tiff };
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    const tag = u16(b, e, le);
    if (tag === 0x011a) r.x = tiff + u32(b, e + 8, le);
    else if (tag === 0x011b) r.y = tiff + u32(b, e + 8, le);
    else if (tag === 0x0128) r.unit = e + 8;
  }
  return r;
}

function pngPhys(b: Uint8Array) {
  let i = 8;
  while (i + 8 <= b.length) {
    const len = u32(b, i, false);
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    if (type === 'pHYs') return i;
    if (type === 'IDAT' || type === 'IEND') return -1;
    i += 12 + len;
  }
  return -1;
}

export function readDpi(b: Uint8Array): DpiInfo {
  if (isJpeg(b)) {
    const r = exifResolution(b);
    if (r?.x && r.y && r.x + 8 <= b.length) {
      const unit = r.unit ? u16(b, r.unit, r.le) : 2;
      const rat = (o: number) => u32(b, o, r.le) / (u32(b, o + 4, r.le) || 1);
      const f = unit === 3 ? 2.54 : 1;
      if (unit !== 1) return { x: Math.round(rat(r.x) * f), y: Math.round(rat(r.y) * f), source: 'exif' };
    }
    for (const s of jpegSegments(b)) {
      if (s.marker === 0xe0 && b[s.data] === 0x4a && b[s.data + 1] === 0x46 && b[s.data + 2] === 0x49 && b[s.data + 3] === 0x46) {
        const unit = b[s.data + 7];
        const x = u16(b, s.data + 8, false);
        const y = u16(b, s.data + 10, false);
        if (unit === 1) return { x, y, source: 'jfif' };
        if (unit === 2) return { x: Math.round(x * 2.54), y: Math.round(y * 2.54), source: 'jfif' };
      }
    }
    return { x: 0, y: 0, source: 'none' };
  }
  if (isPng(b)) {
    const i = pngPhys(b);
    if (i > 0 && b[i + 16] === 1) return { x: Math.round(u32(b, i + 8, false) * 0.0254), y: Math.round(u32(b, i + 12, false) * 0.0254), source: 'png' };
  }
  return { x: 0, y: 0, source: 'none' };
}

/* ---------------- writing ---------------- */

let crcTable: Uint32Array | null = null;
export function crc32(b: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function writeJpegDpi(src: Uint8Array, dpi: number): Uint8Array {
  const b = src.slice();
  // EXIF, in place: rationals become dpi/1 and the unit becomes inches.
  const r = exifResolution(b);
  if (r) {
    if (r.x && r.x + 8 <= b.length) {
      w32(b, r.x, dpi, r.le);
      w32(b, r.x + 4, 1, r.le);
    }
    if (r.y && r.y + 8 <= b.length) {
      w32(b, r.y, dpi, r.le);
      w32(b, r.y + 4, 1, r.le);
    }
    if (r.unit) w16(b, r.unit, 2, r.le);
  }
  // JFIF: update in place, or insert one right after SOI.
  for (const s of jpegSegments(b)) {
    if (s.marker === 0xe0 && b[s.data] === 0x4a && b[s.data + 1] === 0x46 && b[s.data + 2] === 0x49 && b[s.data + 3] === 0x46) {
      b[s.data + 7] = 1;
      w16(b, s.data + 8, dpi, false);
      w16(b, s.data + 10, dpi, false);
      return b;
    }
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0x00, 0x00]);
  const out = new Uint8Array(b.length + app0.length);
  out.set(b.subarray(0, 2));
  out.set(app0, 2);
  out.set(b.subarray(2), 2 + app0.length);
  return out;
}

function writePngDpi(b: Uint8Array, dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  w32(chunk, 0, 9, false);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  w32(chunk, 8, ppm, false);
  w32(chunk, 12, ppm, false);
  chunk[16] = 1; // unit: metre
  w32(chunk, 17, crc32(chunk.subarray(4, 17)), false);
  const at = pngPhys(b);
  if (at > 0) {
    const out = b.slice();
    out.set(chunk, at);
    return out;
  }
  // Insert right after IHDR (8-byte signature + 25-byte IHDR chunk).
  const ihdrEnd = 8 + 12 + u32(b, 8, false);
  const out = new Uint8Array(b.length + chunk.length);
  out.set(b.subarray(0, ihdrEnd));
  out.set(chunk, ihdrEnd);
  out.set(b.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return out;
}

/** Returns a copy with the DPI set, or null for formats that cannot store DPI. */
export function writeDpi(b: Uint8Array, dpi: number): Uint8Array | null {
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  if (isJpeg(b)) return writeJpegDpi(b, d);
  if (isPng(b)) return writePngDpi(b, d);
  return null;
}
