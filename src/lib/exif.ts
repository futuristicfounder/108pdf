import { findExif, isJpeg } from './dpi';

/* Minimal EXIF reader for JPEG: IFD0, the Exif sub-IFD and GPS. Enough for a metadata viewer. */

const TAGS: Record<number, string> = {
  0x010e: 'Description',
  0x010f: 'Camera make',
  0x0110: 'Camera model',
  0x0112: 'Orientation',
  0x011a: 'X resolution',
  0x011b: 'Y resolution',
  0x0128: 'Resolution unit',
  0x0131: 'Software',
  0x0132: 'Modified',
  0x013b: 'Artist',
  0x8298: 'Copyright',
  0x829a: 'Exposure time',
  0x829d: 'F-number',
  0x8822: 'Exposure program',
  0x8827: 'ISO',
  0x9003: 'Taken',
  0x9004: 'Digitised',
  0x9010: 'Time zone',
  0x9201: 'Shutter speed',
  0x9202: 'Aperture',
  0x9204: 'Exposure bias',
  0x9207: 'Metering mode',
  0x9209: 'Flash',
  0x920a: 'Focal length',
  0xa002: 'Pixel width',
  0xa003: 'Pixel height',
  0xa402: 'Exposure mode',
  0xa403: 'White balance',
  0xa405: 'Focal length (35 mm)',
  0xa406: 'Scene type',
  0xa433: 'Lens make',
  0xa434: 'Lens model',
};

const GPS_TAGS: Record<number, string> = { 1: 'lat ref', 2: 'lat', 3: 'lon ref', 4: 'lon', 5: 'alt ref', 6: 'alt', 29: 'date' };
const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

export interface ExifEntry {
  label: string;
  value: string;
}

export interface ExifResult {
  entries: ExifEntry[];
  gps?: { lat: number; lon: number; alt?: number };
}

export function readExif(b: Uint8Array): ExifResult {
  const out: ExifResult = { entries: [] };
  if (!isJpeg(b)) return out;
  const ex = findExif(b);
  if (!ex) return out;
  const { tiff, le, end } = ex;
  const u16 = (i: number) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
  const u32 = (i: number) => (le ? b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24) : (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const s32 = (i: number) => u32(i) | 0;

  const value = (type: number, count: number, at: number): number[] | string => {
    if (type === 2) {
      let s = '';
      for (let k = 0; k < count && at + k < end; k++) if (b[at + k]) s += String.fromCharCode(b[at + k]);
      return s.trim();
    }
    const vals: number[] = [];
    for (let k = 0; k < Math.min(count, 16); k++) {
      const p = at + k * SIZES[type];
      if (p + SIZES[type] > end) break;
      if (type === 1 || type === 7) vals.push(b[p]);
      else if (type === 3) vals.push(u16(p));
      else if (type === 4) vals.push(u32(p));
      else if (type === 9) vals.push(s32(p));
      else if (type === 5) vals.push(u32(p) / (u32(p + 4) || 1));
      else if (type === 10) vals.push(s32(p) / (s32(p + 4) || 1));
    }
    return vals;
  };

  const readIfd = (off: number, cb: (tag: number, v: number[] | string) => void) => {
    const ifd = tiff + off;
    if (ifd + 2 > end) return;
    const n = u16(ifd);
    for (let k = 0; k < n && k < 400; k++) {
      const e = ifd + 2 + k * 12;
      if (e + 12 > end) return;
      const tag = u16(e);
      const type = u16(e + 2);
      const count = u32(e + 4);
      if (!SIZES[type]) continue;
      const at = count * SIZES[type] > 4 ? tiff + u32(e + 8) : e + 8;
      cb(tag, value(type, count, at));
    }
  };

  let exifOff = 0;
  let gpsOff = 0;
  const add = (tag: number, v: number[] | string) => {
    if (tag === 0x8769) exifOff = (v as number[])[0];
    else if (tag === 0x8825) gpsOff = (v as number[])[0];
    else if (TAGS[tag]) out.entries.push({ label: TAGS[tag], value: format(tag, v) });
  };
  readIfd(u32(tiff + 4), add);
  if (exifOff) readIfd(exifOff, add);
  if (gpsOff) {
    const g: Record<string, number[] | string> = {};
    readIfd(gpsOff, (tag, v) => GPS_TAGS[tag] && (g[GPS_TAGS[tag]] = v));
    const dms = (v: number[] | string | undefined) => (Array.isArray(v) && v.length >= 3 ? v[0] + v[1] / 60 + v[2] / 3600 : NaN);
    let lat = dms(g.lat);
    let lon = dms(g.lon);
    if (g['lat ref'] === 'S') lat = -lat;
    if (g['lon ref'] === 'W') lon = -lon;
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const alt = Array.isArray(g.alt) ? g.alt[0] : undefined;
      out.gps = { lat, lon, alt };
      out.entries.push({ label: 'GPS location', value: `${lat.toFixed(6)}, ${lon.toFixed(6)}${alt !== undefined ? `, ${Math.round(alt)} m` : ''}` });
    }
  }
  return out;
}

function format(tag: number, v: number[] | string): string {
  if (typeof v === 'string') return v;
  const n = v[0];
  switch (tag) {
    case 0x829a:
      return n >= 1 ? `${n} s` : `1/${Math.round(1 / n)} s`;
    case 0x829d:
      return `f/${n.toFixed(1)}`;
    case 0x920a:
    case 0xa405:
      return `${Math.round(n * 10) / 10} mm`;
    case 0x0128:
      return n === 2 ? 'inches' : n === 3 ? 'cm' : 'none';
    case 0x0112:
      return ['', 'Normal', 'Mirrored', 'Rotated 180°', 'Flipped', 'Mirrored, rotated 90°', 'Rotated 90°', 'Mirrored, rotated 270°', 'Rotated 270°'][n] ?? String(n);
    case 0x9209:
      return n & 1 ? 'Fired' : 'Off';
    default:
      return v.map((x) => (Number.isInteger(x) ? x : Math.round(x * 100) / 100)).join(', ');
  }
}
