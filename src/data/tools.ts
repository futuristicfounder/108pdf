import type { Category, Preset, Spec, Tool, EngineId } from './types';
import { defaultLang, type Lang } from '../i18n/config';
import { copyFor, enCopy } from '../i18n/tools';
import type { ExamKind, ToolCopy, ToolText } from '../i18n/tools/types';

/*
 * Tool structure lives here: slugs, engines, presets, related tools and English search keywords.
 * Everything a visitor reads comes from src/i18n/tools/<lang>.ts and is merged in by `getCatalog`.
 */

type SharedFaq = 'privacy' | 'free' | 'mobile';

interface Def {
  slug: string;
  category: Category;
  icon: string;
  tier: 'free' | 'soon';
  engine?: EngineId;
  preset?: Preset;
  popular?: boolean;
  accept?: string;
  multiple?: boolean;
  input?: 'none';
  formats?: string;
  minFiles?: number;
  related?: string[];
  /** English search keywords. Always searchable, whatever the page language. */
  keywords?: string[];
  /** Shared questions appended after the tool's own. */
  shared?: SharedFaq[];
  specs?: Spec[];
  specsNote?: boolean;
  text: (c: ToolCopy) => ToolText | undefined;
  label?: (c: ToolCopy) => string;
  group?: (c: ToolCopy) => string;
}

/** Any picture: the real format is detected from the file's bytes (src/lib/decode.ts), so HEIC, TIFF and SVG work too. */
const IMG_ACCEPT = 'image/*,.jpg,.jpeg,.jfif,.pjpeg,.png,.webp,.avif,.gif,.bmp,.heic,.heif,.tif,.tiff,.svg,.ico';
const PDF_ACCEPT = 'application/pdf,.pdf';

const kbLabel = (kb: number) => (kb >= 1024 ? `${kb / 1024}MB` : `${kb}KB`);
const kbSlug = (kb: number) => (kb >= 1024 ? `${kb / 1024}mb` : `${kb}kb`);

/** A hand-written tool whose copy is keyed by slug. */
const own = (d: Omit<Def, 'text' | 'tier'> & { tier?: 'free' | 'soon' }): Def => ({ tier: 'free', ...d, text: (c) => c.tools[d.slug] });

const PF: SharedFaq[] = ['privacy', 'free'];

/* ------------------------------------------------------------------ */
/* PDF tools                                                           */
/* ------------------------------------------------------------------ */

const pdfTools: Def[] = [
  own({ slug: 'merge-pdf', category: 'pdf', icon: 'ph:stack', engine: 'pdf-merge', popular: true, accept: PDF_ACCEPT, multiple: true, keywords: ['merge pdf', 'combine pdf', 'join pdf files', 'merge pdf online free', 'pdf merger'], shared: PF, related: ['split-pdf', 'compress-pdf', 'organize-pdf', 'jpg-to-pdf'] }),
  own({ slug: 'split-pdf', category: 'pdf', icon: 'ph:scissors', engine: 'pdf-split', preset: { splitMode: 'ranges' }, popular: true, accept: PDF_ACCEPT, keywords: ['split pdf', 'split pdf pages', 'separate pdf pages', 'pdf splitter', 'split pdf online'], shared: PF, related: ['extract-pages-from-pdf', 'merge-pdf', 'organize-pdf'] }),
  own({ slug: 'extract-pages-from-pdf', category: 'pdf', icon: 'ph:file-arrow-up', engine: 'pdf-split', preset: { splitMode: 'extract' }, accept: PDF_ACCEPT, keywords: ['extract pages from pdf', 'save pages of pdf', 'pdf page extractor'], shared: PF, related: ['split-pdf', 'delete-pdf-pages', 'merge-pdf'] }),
  own({ slug: 'compress-pdf', category: 'pdf', icon: 'ph:arrows-in', engine: 'pdf-compress', preset: { level: 'balanced' }, popular: true, accept: PDF_ACCEPT, keywords: ['compress pdf', 'reduce pdf size', 'pdf compressor', 'shrink pdf', 'compress pdf online free'], shared: PF, related: ['compress-pdf-to-100kb', 'compress-pdf-to-200kb', 'compress-pdf-to-500kb', 'merge-pdf'] }),
  own({ slug: 'pdf-to-jpg', category: 'pdf', icon: 'ph:file-jpg', engine: 'pdf-to-img', preset: { format: 'jpeg' }, popular: true, accept: PDF_ACCEPT, keywords: ['pdf to jpg', 'convert pdf to jpg', 'pdf to image', 'pdf to jpeg', 'pdf page to jpg'], shared: PF, related: ['pdf-to-png', 'jpg-to-pdf', 'compress-image'] }),
  own({ slug: 'pdf-to-png', category: 'pdf', icon: 'ph:file-png', engine: 'pdf-to-img', preset: { format: 'png' }, accept: PDF_ACCEPT, keywords: ['pdf to png', 'convert pdf to png', 'pdf to png high quality'], shared: PF, related: ['pdf-to-jpg', 'png-to-pdf'] }),
  own({ slug: 'jpg-to-pdf', category: 'pdf', icon: 'ph:file-pdf', engine: 'img-to-pdf', preset: { pageSize: 'a4' }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['jpg to pdf', 'image to pdf', 'convert jpg to pdf', 'photo to pdf', 'multiple images to pdf'], shared: PF, related: ['jpg-to-pdf-under-100kb', 'png-to-pdf', 'merge-pdf', 'compress-pdf'] }),
  own({ slug: 'png-to-pdf', category: 'pdf', icon: 'ph:file-pdf', engine: 'img-to-pdf', preset: { pageSize: 'fit' }, accept: IMG_ACCEPT, multiple: true, keywords: ['png to pdf', 'convert png to pdf', 'screenshot to pdf'], shared: PF, related: ['jpg-to-pdf', 'pdf-to-png'] }),
  own({ slug: 'rotate-pdf', category: 'pdf', icon: 'ph:arrow-clockwise', engine: 'pdf-rotate', accept: PDF_ACCEPT, keywords: ['rotate pdf', 'rotate pdf pages', 'rotate pdf and save'], shared: ['privacy'], related: ['organize-pdf', 'merge-pdf'] }),
  own({ slug: 'organize-pdf', category: 'pdf', icon: 'ph:squares-four', engine: 'pdf-organize', preset: { organizeMode: 'organize' }, accept: PDF_ACCEPT, keywords: ['organize pdf', 'rearrange pdf pages', 'reorder pdf pages', 'sort pdf pages'], shared: PF, related: ['delete-pdf-pages', 'rotate-pdf', 'split-pdf'] }),
  own({ slug: 'delete-pdf-pages', category: 'pdf', icon: 'ph:trash', engine: 'pdf-organize', preset: { organizeMode: 'delete' }, accept: PDF_ACCEPT, keywords: ['delete pdf pages', 'remove pages from pdf', 'pdf page remover'], shared: PF, related: ['organize-pdf', 'extract-pages-from-pdf'] }),
  own({ slug: 'add-page-numbers-to-pdf', category: 'pdf', icon: 'ph:list-numbers', engine: 'pdf-pagenum', accept: PDF_ACCEPT, keywords: ['add page numbers to pdf', 'number pdf pages', 'pdf page numbering'], shared: PF, related: ['add-watermark-to-pdf', 'merge-pdf'] }),
  own({ slug: 'add-watermark-to-pdf', category: 'pdf', icon: 'ph:stamp', engine: 'pdf-watermark', accept: PDF_ACCEPT, keywords: ['watermark pdf', 'add watermark to pdf', 'pdf watermark online'], shared: PF, related: ['add-page-numbers-to-pdf', 'compress-pdf'] }),
];

/* PDF: compress to exact size */
const pdfTargets = [100, 200, 300, 500, 1024, 2048];
for (const kb of pdfTargets) {
  const s = kbSlug(kb);
  pdfTools.push({
    slug: `compress-pdf-to-${s}`,
    category: 'pdf',
    icon: 'ph:arrows-in',
    tier: 'free',
    engine: 'pdf-compress',
    preset: { maxKB: kb },
    accept: PDF_ACCEPT,
    keywords: [`compress pdf to ${s}`, `pdf ${s}`, `reduce pdf size to ${s}`, `pdf size reducer ${s}`],
    shared: PF,
    related: ['compress-pdf', ...pdfTargets.filter((x) => x !== kb).slice(0, 3).map((x) => `compress-pdf-to-${kbSlug(x)}`)],
    text: (c) => c.pdfTarget(kbLabel(kb), kb),
  });
}

/* Images to PDF under size */
for (const kb of [100, 200, 500]) {
  const s = kbSlug(kb);
  pdfTools.push({
    slug: `jpg-to-pdf-under-${s}`,
    category: 'pdf',
    icon: 'ph:file-pdf',
    tier: 'free',
    engine: 'img-to-pdf',
    preset: { pageSize: 'a4', maxKB: kb },
    accept: IMG_ACCEPT,
    multiple: true,
    keywords: [`jpg to pdf under ${s}`, `jpg to pdf ${s}`, `image to pdf below ${s}`],
    shared: PF,
    related: ['jpg-to-pdf', `compress-pdf-to-${s}`, 'compress-pdf'],
    text: (c) => c.jpgPdfUnder(kbLabel(kb), kb),
  });
}

/* ------------------------------------------------------------------ */
/* Image tools                                                          */
/* ------------------------------------------------------------------ */

const imageTools: Def[] = [
  own({ slug: 'compress-image', category: 'image', icon: 'ph:arrows-in-simple', engine: 'img-compress', preset: { quality: 0.75, format: 'keep' }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['compress image', 'image compressor', 'reduce image size', 'compress jpg', 'compress photo online'], shared: ['privacy', 'free', 'mobile'], related: ['compress-image-to-50kb', 'compress-image-to-20kb', 'resize-image', 'jpg-to-png'] }),
  own({ slug: 'resize-image', category: 'image', icon: 'ph:arrows-out', engine: 'img-resize', preset: { unit: 'px', fit: 'scale', format: 'keep' }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['resize image', 'image resizer', 'resize photo', 'resize image in cm', 'change image size'], shared: PF, related: ['resize-image-in-cm', 'passport-size-photo', 'compress-image', 'crop-image'] }),
  own({ slug: 'resize-image-in-cm', category: 'image', icon: 'ph:ruler', engine: 'img-resize', preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 300, fit: 'cover', format: 'jpeg' }, accept: IMG_ACCEPT, keywords: ['resize image in cm', 'resize photo in cm', 'image size in cm', 'cm to pixel image'], shared: PF, related: ['resize-image-in-mm', 'resize-image-in-inches', 'passport-size-photo'] }),
  own({ slug: 'resize-image-in-mm', category: 'image', icon: 'ph:ruler', engine: 'img-resize', preset: { unit: 'mm', width: 35, height: 45, dpi: 300, fit: 'cover', format: 'jpeg' }, accept: IMG_ACCEPT, keywords: ['resize image in mm', 'resize photo 35x45 mm', 'image size in mm'], shared: PF, related: ['resize-image-in-cm', 'resize-signature-50x20-mm'] }),
  own({ slug: 'resize-image-in-inches', category: 'image', icon: 'ph:ruler', engine: 'img-resize', preset: { unit: 'in', width: 2, height: 2, dpi: 300, fit: 'cover', format: 'jpeg' }, accept: IMG_ACCEPT, keywords: ['resize image in inches', 'resize photo 2x2 inches', '4x6 photo resize'], shared: PF, related: ['resize-image-to-2x2-inch', 'resize-image-in-cm'] }),
  own({
    slug: 'passport-size-photo', category: 'image', icon: 'ph:identification-card', engine: 'img-resize',
    preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 300, fit: 'cover', format: 'jpeg', lockUnit: true }, popular: true, accept: IMG_ACCEPT,
    keywords: ['passport size photo', 'passport size photo maker', '3.5 x 4.5 cm photo', 'passport photo online'],
    specs: [{ label: 'Size', value: '3.5 cm x 4.5 cm' }, { label: 'Pixels at 300 DPI', value: '413 x 531 px' }, { label: 'Format', value: 'JPG' }],
    shared: PF, related: ['ssc-photo-resize', 'resize-image-in-cm', 'compress-image-to-50kb'],
  }),
  own({ slug: 'resize-image-to-2x2-inch', category: 'image', icon: 'ph:square', engine: 'img-resize', preset: { unit: 'in', width: 2, height: 2, dpi: 300, fit: 'cover', format: 'jpeg', lockUnit: true }, accept: IMG_ACCEPT, keywords: ['2x2 photo', 'resize image to 2x2 inches', '600x600 photo', '2x2 passport photo'], shared: PF, related: ['us-visa-photo', 'resize-image-to-600x600', 'passport-size-photo'] }),
  own({ slug: 'resize-image-to-600x600', category: 'image', icon: 'ph:square', engine: 'img-resize', preset: { unit: 'px', width: 600, height: 600, fit: 'cover', format: 'jpeg' }, accept: IMG_ACCEPT, keywords: ['resize image to 600x600', '600x600 pixels', '600x600 photo converter'], shared: PF, related: ['resize-image-to-2x2-inch', 'resize-image'] }),
  own({ slug: 'resize-signature-50x20-mm', category: 'image', icon: 'ph:signature', engine: 'img-resize', preset: { unit: 'mm', width: 50, height: 20, dpi: 200, fit: 'contain', format: 'jpeg', lockUnit: true }, accept: IMG_ACCEPT, keywords: ['signature resize 50x20 mm', 'resize signature online', 'signature 50mm x 20mm'], shared: PF, related: ['resize-signature-6x2-cm', 'ssc-signature-resize'] }),
  own({ slug: 'resize-signature-6x2-cm', category: 'image', icon: 'ph:signature', engine: 'img-resize', preset: { unit: 'cm', width: 6, height: 2, dpi: 200, fit: 'contain', format: 'jpeg', lockUnit: true }, accept: IMG_ACCEPT, keywords: ['signature resize 6x2 cm', 'resize signature 6cm 2cm', 'signature size converter'], shared: PF, related: ['resize-signature-50x20-mm', 'ssc-signature-resize', 'compress-image-to-20kb'] }),
  own({ slug: 'crop-image', category: 'image', icon: 'ph:crop', engine: 'img-crop', preset: { aspect: null, shape: 'rect' }, popular: true, accept: IMG_ACCEPT, keywords: ['crop image', 'crop photo online', 'image cropper', 'crop picture'], shared: ['privacy', 'free', 'mobile'], related: ['crop-image-circle', 'resize-image', 'rotate-image'] }),
  own({ slug: 'crop-image-circle', category: 'image', icon: 'ph:circle', engine: 'img-crop', preset: { aspect: 1, shape: 'circle' }, accept: IMG_ACCEPT, keywords: ['circle crop', 'crop image in circle', 'round image maker', 'circle profile picture'], shared: PF, related: ['crop-image', 'resize-image-to-600x600'] }),
  own({ slug: 'rotate-image', category: 'image', icon: 'ph:arrow-clockwise', engine: 'img-rotate', accept: IMG_ACCEPT, multiple: true, keywords: ['rotate image', 'flip image', 'mirror image online', 'rotate photo'], shared: PF, related: ['crop-image', 'resize-image'] }),
  own({ slug: 'merge-photo-and-signature', category: 'exam', icon: 'ph:rows', engine: 'img-join', preset: { direction: 'vertical', maxKB: 50 }, accept: IMG_ACCEPT, multiple: true, keywords: ['merge photo and signature', 'join photo and signature', 'photo with signature online'], shared: PF, related: ['join-images', 'ssc-photo-resize', 'compress-image-to-50kb'] }),
  own({ slug: 'join-images', category: 'image', icon: 'ph:columns', engine: 'img-join', preset: { direction: 'horizontal' }, accept: IMG_ACCEPT, multiple: true, keywords: ['join images', 'combine images', 'merge images online', 'images side by side'], shared: PF, related: ['merge-photo-and-signature', 'jpg-to-pdf'] }),
];

/* Compress image to exact KB */
const imgTargets = [10, 15, 20, 25, 30, 40, 50, 100, 150, 200, 300, 500, 1024, 2048];
for (const kb of imgTargets) {
  const s = kbSlug(kb);
  imageTools.push({
    slug: `compress-image-to-${s}`,
    category: 'image',
    icon: 'ph:arrows-in-simple',
    tier: 'free',
    engine: 'img-compress',
    preset: { maxKB: kb, format: 'jpeg' },
    popular: kb === 20 || kb === 50 || kb === 100,
    accept: IMG_ACCEPT,
    multiple: true,
    keywords: [`compress image to ${s}`, `resize image to ${s}`, `reduce image size to ${s}`, `photo ${s}`, `jpg to ${s}`],
    shared: ['privacy'],
    related: [
      ...imgTargets.filter((x) => x !== kb && Math.abs(Math.log(x / kb)) < 1.2).slice(0, 4).map((x) => `compress-image-to-${kbSlug(x)}`),
      'compress-image-20kb-to-50kb',
    ],
    text: (c) => c.imgTarget(kbLabel(kb), kb),
  });
}
/* Increase image size in KB */
const increaseTargets = [10, 20, 30, 50, 100, 200, 500, 1024, 2048];
imageTools.push(
  own({
    slug: 'increase-image-size-in-kb', category: 'image', icon: 'ph:arrows-out-simple', engine: 'img-increase', preset: { targetKB: 50 }, popular: true, accept: IMG_ACCEPT, multiple: true,
    keywords: ['increase image size in kb', 'increase photo size in kb', 'increase jpg size', 'image size increaser', 'increase kb of photo', 'convert image kb to mb'],
    shared: ['privacy', 'free', 'mobile'], related: ['increase-image-size-to-20kb', 'increase-image-size-to-50kb', 'compress-image-20kb-to-50kb', 'compress-image'],
  }),
);
for (const kb of increaseTargets) {
  const s = kbSlug(kb);
  imageTools.push({
    slug: `increase-image-size-to-${s}`,
    category: 'image',
    icon: 'ph:arrows-out-simple',
    tier: 'free',
    engine: 'img-increase',
    preset: { targetKB: kb },
    accept: IMG_ACCEPT,
    multiple: true,
    keywords: [`increase image size to ${s}`, `increase photo size to ${s}`, `image ${s} converter`, `jpg to ${s}`, ...(kb >= 1024 ? [`convert image kb to ${s}`] : [])],
    shared: ['privacy'],
    related: ['increase-image-size-in-kb', ...increaseTargets.filter((x) => x !== kb && Math.abs(Math.log(x / kb)) < 1.2).slice(0, 3).map((x) => `increase-image-size-to-${kbSlug(x)}`), `compress-image-to-${s}`],
    text: (c) => c.imgIncrease?.(kbLabel(kb), kb),
  });
}
imageTools.push(
  own({ slug: 'compress-image-20kb-to-50kb', category: 'exam', icon: 'ph:arrows-in-simple', engine: 'img-compress', preset: { minKB: 20, maxKB: 50, format: 'jpeg' }, popular: true, accept: IMG_ACCEPT, keywords: ['compress image 20kb to 50kb', 'photo between 20kb to 50kb', 'jpeg 20-50 kb', 'image size 20 to 50 kb'], shared: PF, related: ['ssc-photo-resize', 'ibps-photo-resize', 'compress-image-to-50kb', 'compress-image-to-20kb'] }),
);

/* Photo effects and frames (img-edit engine) */
const edit = (slug: string, icon: string, op: string, keywords: string[], related: string[], defaults?: Preset['defaults'], popular?: boolean) =>
  own({ slug, category: 'image', icon, engine: 'img-edit', preset: { op, defaults }, popular, accept: IMG_ACCEPT, multiple: true, keywords, shared: PF, related });

imageTools.push(
  edit('grayscale-image', 'ph:circle-half', 'grayscale', ['grayscale image', 'convert image to grayscale', 'gray photo online', 'greyscale converter'], ['black-and-white-image', 'sepia-filter', 'invert-image-colors'], undefined, true),
  edit('black-and-white-image', 'ph:circle-half-tilt', 'bw', ['black and white image', 'convert image to black and white', 'photo to black and white', 'bw image converter', 'image to line art'], ['grayscale-image', 'invert-image-colors', 'sharpen-image']),
  edit('invert-image-colors', 'ph:swap', 'invert', ['invert image', 'invert colors', 'negative image online', 'color inverter'], ['grayscale-image', 'black-and-white-image']),
  edit('sepia-filter', 'ph:drop-half', 'sepia', ['sepia filter', 'vintage photo effect', 'old photo filter'], ['grayscale-image', 'beautify-image']),
  edit('beautify-image', 'ph:sparkle', 'adjust', ['beautify image', 'photo enhancer', 'improve photo colors', 'photo filter online'], ['adjust-brightness-contrast', 'sharpen-image', 'increase-image-size-in-kb'], { brightness: 6, contrast: 12, saturation: 18, warmth: 8 }, true),
  edit('adjust-brightness-contrast', 'ph:sun', 'adjust', ['adjust brightness', 'increase brightness of image', 'image contrast', 'saturation editor'], ['beautify-image', 'sharpen-image']),
  edit('sharpen-image', 'ph:diamond', 'sharpen', ['sharpen image', 'sharpen photo online', 'make image clearer', 'unblur image free'], ['beautify-image', 'blur-image', 'adjust-brightness-contrast'], undefined, true),
  edit('blur-image', 'ph:drop', 'blur', ['blur image', 'blur photo online', 'gaussian blur', 'blur picture'], ['pixelate-image', 'motion-blur', 'sharpen-image'], undefined, true),
  edit('pixelate-image', 'ph:grid-four', 'pixelate', ['pixelate image', 'mosaic effect', 'pixelate photo online', 'censor image'], ['blur-image', 'pixel-art-maker']),
  edit('motion-blur', 'ph:wind', 'motion', ['motion blur', 'motion blur effect online', 'speed blur photo'], ['blur-image', 'pixelate-image']),
  edit('deep-fry-image', 'ph:fire', 'deepfry', ['deep fry image', 'deep fried meme', 'deep fryer photo'], ['pixelate-image', 'beautify-image']),
  edit('pixel-art-maker', 'ph:game-controller', 'pixelart', ['pixel art maker', 'picture to pixel art', 'image to 8 bit', 'photo to pixel art'], ['pixelate-image', 'deep-fry-image']),
  edit('add-border-to-image', 'ph:frame-corners', 'border', ['add border to image', 'photo border', 'image frame online', 'add outline to picture'], ['add-white-border-to-image', 'round-corners-image'], { size: 20, color: '#000000' }),
  edit('add-white-border-to-image', 'ph:frame-corners', 'border', ['add white border to photo', 'white frame for image', 'polaroid border'], ['add-border-to-image', 'resize-image-for-instagram'], { size: 60, color: '#ffffff' }),
  edit('round-corners-image', 'ph:square-half', 'round', ['round corners image', 'rounded corners online', 'round image corners png'], ['crop-image-circle', 'add-border-to-image']),
  edit('resize-image-for-instagram', 'ph:instagram-logo', 'pad', ['resize image for instagram', 'instagram no crop', 'fit whole photo on instagram', 'square photo with blur background'], ['whatsapp-dp-no-crop', 'change-aspect-ratio', 'crop-image'], { aspect: '1:1', bg: 'blur', outW: 1080 }, true),
  edit('whatsapp-dp-no-crop', 'ph:whatsapp-logo', 'pad', ['whatsapp dp no crop', 'full size whatsapp dp', 'whatsapp profile picture fit'], ['resize-image-for-instagram', 'crop-image-circle'], { aspect: '1:1', bg: 'white', outW: 720 }),
  edit('change-aspect-ratio', 'ph:rectangle', 'pad', ['change aspect ratio', 'image aspect ratio changer', 'convert image to 16:9', 'make image square without cropping'], ['resize-image-for-instagram', 'crop-image', 'zoom-out-image'], { aspect: '16:9', bg: 'blur' }),
  edit('zoom-out-image', 'ph:magnifying-glass-minus', 'pad', ['zoom out image', 'shrink image in frame', 'add space around image'], ['change-aspect-ratio', 'add-white-border-to-image'], { aspect: '', bg: 'white', zoom: 80 }),
);

/* Text, watermark and logo (img-text engine) */
imageTools.push(
  own({ slug: 'add-name-and-date-on-photo', category: 'exam', icon: 'ph:calendar-plus', engine: 'img-text', preset: { op: 'caption' }, popular: true, accept: IMG_ACCEPT, keywords: ['add name and date on photo', 'name and date on photo online', 'photo with name and date of birth', 'upsc photo with name and date', 'add dob on photo'], shared: ['privacy', 'free', 'mobile'], related: ['upsc-photo-resize', 'passport-size-photo', 'compress-image-20kb-to-50kb'] }),
  own({ slug: 'add-text-to-image', category: 'image', icon: 'ph:text-t', engine: 'img-text', preset: { op: 'text' }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['add text to image', 'write on photo', 'text on picture online', 'caption photo', 'put text on image'], shared: PF, related: ['watermark-image', 'add-logo-to-image', 'add-name-and-date-on-photo'] }),
  own({ slug: 'watermark-image', category: 'image', icon: 'ph:drop', engine: 'img-text', preset: { op: 'watermark' }, accept: IMG_ACCEPT, multiple: true, keywords: ['watermark image', 'add watermark to photo', 'photo watermark online', 'watermark pictures in bulk'], shared: PF, related: ['add-logo-to-image', 'add-text-to-image', 'add-watermark-to-pdf'] }),
  own({ slug: 'add-logo-to-image', category: 'image', icon: 'ph:seal', engine: 'img-text', preset: { op: 'logo' }, accept: IMG_ACCEPT, multiple: true, keywords: ['add logo to image', 'logo on photo', 'put logo on picture', 'brand photos with logo'], shared: PF, related: ['watermark-image', 'add-text-to-image'] }),
);

/* DPI */
imageTools.push(
  own({ slug: 'convert-dpi', category: 'image', icon: 'ph:printer', engine: 'img-dpi', preset: { op: 'set', defaults: { dpi: 300 } }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['convert dpi', 'change dpi of image', 'image dpi converter', 'set dpi online', 'increase dpi'], shared: PF, related: ['change-dpi-to-300', 'dpi-checker', 'resize-image-in-cm'] }),
  own({ slug: 'dpi-checker', category: 'image', icon: 'ph:magnifying-glass', engine: 'img-dpi', preset: { op: 'check' }, accept: IMG_ACCEPT, multiple: true, keywords: ['check image dpi', 'dpi checker', 'find dpi of image', 'what is my image dpi'], shared: PF, related: ['convert-dpi', 'change-dpi-to-300'] }),
);
for (const dpi of [72, 150, 200, 300, 600]) {
  imageTools.push({
    slug: `change-dpi-to-${dpi}`,
    category: 'image',
    icon: 'ph:printer',
    tier: 'free',
    engine: 'img-dpi',
    preset: { op: 'set', defaults: { dpi } },
    accept: IMG_ACCEPT,
    multiple: true,
    keywords: [`change dpi to ${dpi}`, `convert image to ${dpi} dpi`, `${dpi} dpi image converter`, `${dpi} dpi photo`],
    shared: PF,
    related: ['convert-dpi', 'dpi-checker', ...[200, 300, 600].filter((x) => x !== dpi).map((x) => `change-dpi-to-${x}`)],
    text: (c) => c.dpiTarget?.(dpi),
  });
}

/* ------------------------------------------------------------------ */
/* Converters                                                           */
/* ------------------------------------------------------------------ */

const convertTools: Def[] = [];
const conversions: Array<[string, string, 'jpeg' | 'png' | 'webp', boolean?]> = [
  ['PNG', 'JPG', 'jpeg', true],
  ['JPG', 'PNG', 'png', true],
  ['WebP', 'JPG', 'jpeg', true],
  ['WebP', 'PNG', 'png'],
  ['JPG', 'WebP', 'webp'],
  ['PNG', 'WebP', 'webp'],
  ['AVIF', 'JPG', 'jpeg'],
  ['JFIF', 'JPG', 'jpeg'],
  ['JPEG', 'JPG', 'jpeg'],
  ['GIF', 'JPG', 'jpeg'],
  ['BMP', 'JPG', 'jpeg'],
];
for (const [from, to, fmt, popular] of conversions) {
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  convertTools.push({
    slug: `${f}-to-${t}`,
    category: 'convert',
    icon: 'ph:swap',
    tier: 'free',
    engine: 'img-convert',
    preset: { format: fmt, from },
    popular: !!popular,
    accept: IMG_ACCEPT,
    multiple: true,
    keywords: [`${f} to ${t}`, `convert ${f} to ${t}`, `${f} to ${t} converter`],
    shared: ['privacy', 'free', 'mobile'],
    related: ['image-converter', 'compress-image', ...conversions.filter((c) => c[1] === to && c[0] !== from).slice(0, 2).map((c) => `${c[0].toLowerCase()}-to-${c[1].toLowerCase()}`)],
    text: (c) => c.convert(from, to, fmt),
  });
}
convertTools.push(
  own({ slug: 'image-converter', category: 'convert', icon: 'ph:swap', engine: 'img-convert', preset: { format: 'jpeg' }, accept: IMG_ACCEPT, multiple: true, keywords: ['image converter', 'convert image format', 'photo converter online'], shared: PF, related: ['png-to-jpg', 'webp-to-jpg', 'jpg-to-png'] }),
  own({ slug: 'remove-exif-data', category: 'convert', icon: 'ph:map-pin-line', engine: 'img-convert', preset: { format: 'keep' }, accept: IMG_ACCEPT, multiple: true, keywords: ['remove exif data', 'remove gps from photo', 'delete photo metadata'], shared: ['privacy'], related: ['compress-image', 'image-converter'] }),
);

/* ------------------------------------------------------------------ */
/* More PDF, image, convert and utility tools                          */
/* ------------------------------------------------------------------ */

const SVG_ACCEPT = IMG_ACCEPT;
const CSV_ACCEPT = 'text/csv,.csv,.txt';
const XML_ACCEPT = 'text/xml,application/xml,.xml';
const HEIC_ACCEPT = IMG_ACCEPT;

pdfTools.push(
  own({ slug: 'edit-pdf', category: 'pdf', icon: 'ph:pencil-simple-line', engine: 'pdf-edit', preset: { op: 'edit' }, popular: true, accept: PDF_ACCEPT, keywords: ['edit pdf', 'pdf editor online free', 'edit pdf text', 'whiteout pdf', 'add image to pdf'], shared: PF, related: ['add-text-to-pdf', 'annotate-pdf', 'add-watermark-to-pdf'] }),
  own({ slug: 'add-text-to-pdf', category: 'pdf', icon: 'ph:text-t', engine: 'pdf-edit', preset: { op: 'text' }, accept: PDF_ACCEPT, keywords: ['add text to pdf', 'type on pdf', 'write on pdf', 'fill pdf online'], shared: PF, related: ['edit-pdf', 'annotate-pdf', 'add-page-numbers-to-pdf'] }),
  own({ slug: 'annotate-pdf', category: 'pdf', icon: 'ph:highlighter', engine: 'pdf-edit', preset: { op: 'annotate' }, accept: PDF_ACCEPT, keywords: ['annotate pdf', 'highlight pdf', 'draw on pdf', 'mark up pdf', 'pdf annotator'], shared: PF, related: ['edit-pdf', 'add-text-to-pdf'] }),
  own({ slug: 'crop-pdf', category: 'pdf', icon: 'ph:crop', engine: 'pdf-crop', accept: PDF_ACCEPT, keywords: ['crop pdf', 'crop pdf pages', 'trim pdf margins', 'cut pdf page'], shared: PF, related: ['rotate-pdf', 'organize-pdf', 'edit-pdf'] }),
  own({ slug: 'extract-text-from-pdf', category: 'pdf', icon: 'ph:text-align-left', engine: 'pdf-text', preset: { op: 'txt' }, accept: PDF_ACCEPT, keywords: ['extract text from pdf', 'pdf to text', 'pdf to txt', 'copy text from pdf'], shared: PF, related: ['pdf-to-markdown', 'pdf-to-csv', 'extract-images-from-pdf'] }),
  own({ slug: 'pdf-to-markdown', category: 'pdf', icon: 'ph:markdown-logo', engine: 'pdf-text', preset: { op: 'md' }, accept: PDF_ACCEPT, keywords: ['pdf to markdown', 'convert pdf to md', 'pdf to markdown converter'], shared: PF, related: ['extract-text-from-pdf', 'pdf-to-csv'] }),
  own({ slug: 'pdf-to-csv', category: 'pdf', icon: 'ph:file-csv', engine: 'pdf-text', preset: { op: 'csv' }, accept: PDF_ACCEPT, keywords: ['pdf to csv', 'convert pdf table to csv', 'pdf table extractor'], shared: PF, related: ['extract-text-from-pdf', 'split-csv', 'pdf-to-markdown'] }),
  own({ slug: 'extract-images-from-pdf', category: 'pdf', icon: 'ph:images', engine: 'pdf-images', accept: PDF_ACCEPT, keywords: ['extract images from pdf', 'save images from pdf', 'pdf image extractor', 'get pictures out of pdf'], shared: PF, related: ['pdf-to-jpg', 'extract-text-from-pdf'] }),
  own({ slug: 'compare-pdf', category: 'pdf', icon: 'ph:git-diff', engine: 'pdf-compare', accept: PDF_ACCEPT, multiple: true, minFiles: 2, keywords: ['compare pdf', 'compare two pdf files', 'pdf diff', 'find differences between pdfs'], shared: PF, related: ['extract-text-from-pdf', 'merge-pdf'] }),
  own({ slug: 'protect-pdf', category: 'pdf', icon: 'ph:lock', engine: 'pdf-protect', popular: true, accept: PDF_ACCEPT, keywords: ['protect pdf', 'password protect pdf', 'lock pdf', 'encrypt pdf', 'add password to pdf', 'pdf password online free'], shared: PF, related: ['unlock-pdf', 'sign-pdf', 'add-watermark-to-pdf', 'compress-pdf'] }),
  own({ slug: 'unlock-pdf', category: 'pdf', icon: 'ph:lock-open', engine: 'pdf-unlock', popular: true, accept: PDF_ACCEPT, keywords: ['unlock pdf', 'remove pdf password', 'decrypt pdf', 'pdf password remover', 'unlock pdf online free'], shared: PF, related: ['protect-pdf', 'compress-pdf', 'merge-pdf', 'edit-pdf'] }),
  own({ slug: 'sign-pdf', category: 'pdf', icon: 'ph:pen-nib', engine: 'pdf-sign', popular: true, accept: PDF_ACCEPT, keywords: ['sign pdf', 'sign pdf online free', 'add signature to pdf', 'e-sign pdf', 'electronic signature pdf', 'put signature on pdf'], shared: PF, related: ['signature-generator', 'edit-pdf', 'add-text-to-pdf', 'protect-pdf'] }),
  own({ slug: 'scan-to-pdf', category: 'pdf', icon: 'ph:scan', engine: 'img-to-pdf', preset: { op: 'scan', pageSize: 'a4' }, popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['scan to pdf', 'phone photo to pdf scanner', 'document scanner online', 'camera to pdf'], shared: ['privacy', 'free', 'mobile'], related: ['jpg-to-pdf', 'compress-pdf', 'merge-pdf'] }),
);

imageTools.push(
  own({ slug: 'image-to-text', category: 'image', icon: 'ph:text-aa', engine: 'img-ocr', popular: true, accept: IMG_ACCEPT + ',' + PDF_ACCEPT, multiple: true, formats: 'JPG, PNG, WebP, scanned PDF', keywords: ['image to text', 'ocr online', 'extract text from image', 'photo to text', 'hindi ocr', 'jpg to text', 'scanned pdf to text', 'copy text from image'], shared: ['privacy', 'free', 'mobile'], related: ['extract-text-from-pdf', 'crop-image', 'scan-to-pdf', 'sharpen-image'] }),
  own({ slug: 'remove-background', category: 'image', icon: 'ph:magic-wand', engine: 'img-bg', popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['remove background', 'background remover', 'remove bg', 'transparent background', 'white background photo', 'remove background from image free', 'passport photo white background'], shared: ['privacy', 'free', 'mobile'], related: ['passport-size-photo', 'crop-image-circle', 'upscale-image', 'resize-image-for-instagram'] }),
  own({ slug: 'upscale-image', category: 'image', icon: 'ph:arrows-out-cardinal', engine: 'img-upscale', popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['upscale image', 'ai image upscaler', 'increase image resolution', 'enhance photo quality', 'enlarge image without losing quality', '4x upscale', 'improve image quality'], shared: ['privacy', 'free'], related: ['sharpen-image', 'resize-image', 'remove-background', 'increase-image-size-in-kb'] }),
  own({ slug: 'flip-image', category: 'image', icon: 'ph:flip-horizontal', engine: 'img-rotate', preset: { defaults: { rotate: 0, flipH: true } }, accept: IMG_ACCEPT, multiple: true, keywords: ['flip image', 'mirror image', 'flip photo horizontally', 'flip picture vertically'], shared: PF, related: ['rotate-image', 'crop-image'] }),
  own({ slug: 'photo-collage-maker', category: 'image', icon: 'ph:squares-four', engine: 'img-collage', popular: true, accept: IMG_ACCEPT, multiple: true, keywords: ['photo collage maker', 'collage maker online free', 'photo grid', 'combine photos into one'], shared: PF, related: ['join-images', 'instagram-grid-maker', 'add-border-to-image'] }),
  own({ slug: 'censor-photo', category: 'image', icon: 'ph:prohibit-inset', engine: 'img-censor', preset: { defaults: { mode: 'box', shape: 'rect' } }, accept: IMG_ACCEPT, keywords: ['censor photo', 'black out part of image', 'redact image', 'hide information in screenshot'], shared: PF, related: ['blur-face', 'pixelate-face', 'blur-image'] }),
  own({ slug: 'blur-face', category: 'image', icon: 'ph:smiley-blank', engine: 'img-censor', preset: { defaults: { mode: 'blur', shape: 'ellipse' } }, accept: IMG_ACCEPT, keywords: ['blur face', 'blur face in photo', 'hide face online', 'face blur tool'], shared: PF, related: ['pixelate-face', 'censor-photo', 'blur-image'] }),
  own({ slug: 'pixelate-face', category: 'image', icon: 'ph:grid-nine', engine: 'img-censor', preset: { defaults: { mode: 'pixelate', shape: 'rect' } }, accept: IMG_ACCEPT, keywords: ['pixelate face', 'mosaic face', 'pixelate part of image'], shared: PF, related: ['blur-face', 'censor-photo', 'pixelate-image'] }),
  own({ slug: 'instagram-grid-maker', category: 'image', icon: 'ph:instagram-logo', engine: 'img-split', preset: { op: 'instagram', defaults: { rows: 1, cols: 3 } }, accept: IMG_ACCEPT, keywords: ['instagram grid maker', 'split photo for instagram', 'instagram puzzle feed', '3x3 grid instagram'], shared: PF, related: ['split-image', 'resize-image-for-instagram', 'photo-collage-maker'] }),
  own({ slug: 'split-image', category: 'image', icon: 'ph:grid-four', engine: 'img-split', preset: { defaults: { rows: 2, cols: 2 } }, accept: IMG_ACCEPT, keywords: ['split image', 'cut image into pieces', 'image splitter', 'divide picture into grid'], shared: PF, related: ['instagram-grid-maker', 'crop-image'] }),
  own({ slug: 'color-picker-from-image', category: 'image', icon: 'ph:eyedropper', engine: 'img-picker', accept: IMG_ACCEPT, keywords: ['color picker from image', 'get color from image', 'image color palette', 'hex code from photo'], shared: PF, related: ['image-metadata-viewer', 'invert-image-colors'] }),
  own({ slug: 'image-metadata-viewer', category: 'image', icon: 'ph:info', engine: 'img-meta', accept: IMG_ACCEPT, multiple: true, keywords: ['exif viewer', 'image metadata viewer', 'photo location finder', 'check photo exif data'], shared: ['privacy'], related: ['remove-exif-data', 'dpi-checker'] }),
  own({ slug: 'a4-size-photo', category: 'image', icon: 'ph:file', engine: 'img-resize', preset: { unit: 'mm', width: 210, height: 297, dpi: 300, fit: 'contain', format: 'jpeg', lockUnit: true }, accept: IMG_ACCEPT, keywords: ['a4 size photo', 'resize image to a4', 'a4 size image converter', 'photo to a4 size'], shared: PF, related: ['jpg-to-pdf', 'resize-image-in-mm', 'passport-size-photo'] }),
  own({ slug: 'youtube-banner-maker', category: 'image', icon: 'ph:youtube-logo', engine: 'img-resize', preset: { unit: 'px', width: 2560, height: 1440, fit: 'cover', format: 'jpeg', maxKB: 6144, lockUnit: true }, accept: IMG_ACCEPT, keywords: ['youtube banner size', 'youtube banner maker', 'resize image for youtube banner', '2560x1440 banner'], shared: PF, related: ['resize-image-for-instagram', 'crop-image'] }),
);

convertTools.push(
  own({ slug: 'heic-to-jpg', category: 'convert', icon: 'ph:swap', engine: 'img-heic', preset: { format: 'jpeg' }, popular: true, accept: HEIC_ACCEPT, multiple: true, formats: 'HEIC, HEIF or any other image', keywords: ['heic to jpg', 'convert heic to jpg', 'iphone photo to jpg', 'heic to jpeg', 'heic to png', 'heif to jpg', 'heic converter'], shared: ['privacy', 'free', 'mobile'], related: ['png-to-jpg', 'webp-to-jpg', 'compress-image', 'jpg-to-pdf'] }),
  own({ slug: 'png-to-ico', category: 'convert', icon: 'ph:app-window', engine: 'img-ico', preset: { op: 'ico' }, accept: IMG_ACCEPT, multiple: true, keywords: ['png to ico', 'jpg to ico', 'image to ico converter', 'create ico file'], shared: PF, related: ['favicon-generator', 'png-to-jpg'] }),
  own({ slug: 'svg-to-png', category: 'convert', icon: 'ph:bezier-curve', engine: 'img-svg', preset: { format: 'png' }, accept: SVG_ACCEPT, multiple: true, formats: 'SVG or any other image', keywords: ['svg to png', 'convert svg to png', 'svg to png high resolution'], shared: PF, related: ['svg-to-jpg', 'png-to-ico'] }),
  own({ slug: 'svg-to-jpg', category: 'convert', icon: 'ph:bezier-curve', engine: 'img-svg', preset: { format: 'jpeg' }, accept: SVG_ACCEPT, multiple: true, formats: 'SVG or any other image', keywords: ['svg to jpg', 'convert svg to jpeg', 'svg to jpg converter'], shared: PF, related: ['svg-to-png', 'png-to-jpg'] }),
  own({ slug: 'png-to-eps', category: 'convert', icon: 'ph:file-image', engine: 'img-eps', accept: IMG_ACCEPT, multiple: true, keywords: ['png to eps', 'jpg to eps', 'image to eps converter', 'convert png to eps free'], shared: PF, related: ['svg-to-png', 'png-to-jpg'] }),
  own({ slug: 'image-to-base64', category: 'convert', icon: 'ph:code', engine: 'img-base64', accept: IMG_ACCEPT, keywords: ['image to base64', 'base64 encode image', 'png to base64', 'data uri generator'], shared: PF, related: ['svg-to-png', 'compress-image'] }),
  own({ slug: 'xml-to-csv', category: 'convert', icon: 'ph:file-csv', engine: 'data-xml', preset: { op: 'csv' }, accept: XML_ACCEPT, formats: 'XML', keywords: ['xml to csv', 'convert xml to csv', 'xml to csv converter online'], shared: PF, related: ['xml-to-json', 'split-csv'] }),
  own({ slug: 'xml-to-json', category: 'convert', icon: 'ph:brackets-curly', engine: 'data-xml', preset: { op: 'json' }, accept: XML_ACCEPT, formats: 'XML', keywords: ['xml to json', 'convert xml to json', 'xml to json converter'], shared: PF, related: ['xml-to-csv'] }),
);

const utilityTools: Def[] = [
  own({ slug: 'signature-generator', category: 'utility', icon: 'ph:signature', engine: 'gen-signature', input: 'none', popular: true, keywords: ['signature generator', 'create signature online', 'draw signature', 'handwritten signature maker', 'digital signature png'], shared: ['privacy', 'free', 'mobile'], related: ['resize-signature-6x2-cm', 'edit-pdf', 'text-to-handwriting'] }),
  own({ slug: 'text-to-handwriting', category: 'utility', icon: 'ph:pen-nib', engine: 'gen-handwriting', input: 'none', popular: true, keywords: ['text to handwriting', 'handwriting converter', 'assignment handwriting generator', 'typed text to handwritten'], shared: PF, related: ['signature-generator', 'lorem-ipsum-generator'] }),
  own({ slug: 'favicon-generator', category: 'utility', icon: 'ph:globe', engine: 'img-ico', preset: { op: 'favicon' }, accept: IMG_ACCEPT, keywords: ['favicon generator', 'create favicon', 'favicon ico maker', 'website icon generator'], shared: PF, related: ['png-to-ico', 'resize-image'] }),
  own({ slug: 'create-zip', category: 'utility', icon: 'ph:file-zip', engine: 'file-zip', accept: '*', multiple: true, formats: 'Any file', keywords: ['create zip file', 'zip files online', 'compress files to zip', 'make zip'], shared: PF, related: ['merge-pdf', 'compress-image'] }),
  own({ slug: 'split-csv', category: 'utility', icon: 'ph:file-csv', engine: 'data-csv', accept: CSV_ACCEPT, formats: 'CSV', keywords: ['split csv', 'csv splitter', 'split large csv file', 'divide csv into multiple files'], shared: PF, related: ['xml-to-csv', 'pdf-to-csv'] }),
  own({ slug: 'lorem-ipsum-generator', category: 'utility', icon: 'ph:paragraph', engine: 'gen-lorem', input: 'none', keywords: ['lorem ipsum generator', 'dummy text generator', 'placeholder text', 'lorem ipsum'], shared: PF, related: ['text-to-handwriting'] }),
];

/* ------------------------------------------------------------------ */
/* Exam & ID presets                                                    */
/* ------------------------------------------------------------------ */

interface ExamDef {
  slug: string;
  exam: string;
  kind: ExamKind;
  preset: Preset;
  specs: Spec[];
  keywords: string[];
  popular?: boolean;
  related: string[];
  icon?: string;
}

const exams: ExamDef[] = [
  {
    slug: 'ssc-photo-resize', exam: 'SSC', kind: 'photo', popular: true,
    preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 200, fit: 'cover', format: 'jpeg', minKB: 20, maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 50 KB' }, { label: 'Dimensions', value: '3.5 cm x 4.5 cm' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Exams', value: 'SSC CGL, CHSL, MTS, GD, CPO, Steno' }],
    keywords: ['ssc photo resize', 'ssc cgl photo size', 'ssc photo 20kb to 50kb', 'ssc chsl photo resize', 'ssc mts photo size'],
    related: ['ssc-signature-resize', 'compress-image-20kb-to-50kb', 'passport-size-photo'],
  },
  {
    slug: 'ssc-signature-resize', exam: 'SSC', kind: 'signature',
    preset: { unit: 'cm', width: 4, height: 2, dpi: 200, fit: 'contain', format: 'jpeg', minKB: 10, maxKB: 20, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 20 KB' }, { label: 'Dimensions', value: '4.0 cm x 2.0 cm' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['ssc signature resize', 'ssc signature size', 'ssc signature 10kb to 20kb', 'ssc cgl signature size'],
    related: ['ssc-photo-resize', 'compress-image-to-20kb', 'resize-signature-6x2-cm'],
  },
  {
    slug: 'upsc-photo-resize', exam: 'UPSC', kind: 'photo', popular: true,
    preset: { unit: 'px', width: 550, height: 550, fit: 'cover', format: 'jpeg', minKB: 20, maxKB: 300, caption: true, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 300 KB' }, { label: 'Dimensions', value: '350 to 1000 px on each side' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Extra', value: 'Name and date the photo was taken, printed below the face' }],
    keywords: ['upsc photo resize', 'upsc photo size', 'upsc photo with name and date', 'upsc cse photo 20kb to 300kb', 'upsc otr photo'],
    related: ['upsc-signature-resize', 'compress-image-to-300kb', 'passport-size-photo'],
  },
  {
    slug: 'upsc-signature-resize', exam: 'UPSC', kind: 'signature',
    preset: { unit: 'px', fit: 'bounds', minSide: 350, maxSide: 1000, format: 'jpeg', minKB: 20, maxKB: 300, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 300 KB' }, { label: 'Dimensions', value: '350 to 1000 px on each side' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['upsc signature resize', 'upsc signature size', 'upsc three signature'],
    related: ['upsc-photo-resize', 'compress-image-to-100kb'],
  },
  {
    slug: 'ibps-photo-resize', exam: 'IBPS', kind: 'photo', popular: true,
    preset: { unit: 'px', width: 200, height: 230, fit: 'cover', format: 'jpeg', minKB: 20, maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 50 KB' }, { label: 'Dimensions', value: '200 x 230 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Exams', value: 'IBPS PO, Clerk, SO, RRB PO & Office Assistant' }],
    keywords: ['ibps photo resize', 'ibps po photo size', 'ibps clerk photo 200x230', 'bank exam photo resize'],
    related: ['ibps-signature-resize', 'ibps-thumb-impression-resize', 'ibps-handwritten-declaration-resize', 'sbi-photo-resize'],
  },
  {
    slug: 'ibps-signature-resize', exam: 'IBPS', kind: 'signature',
    preset: { unit: 'px', width: 140, height: 60, fit: 'contain', format: 'jpeg', minKB: 10, maxKB: 20, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 20 KB' }, { label: 'Dimensions', value: '140 x 60 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['ibps signature resize', 'ibps signature size 140x60', 'bank exam signature resize'],
    related: ['ibps-photo-resize', 'compress-image-to-20kb'],
  },
  {
    slug: 'ibps-thumb-impression-resize', exam: 'IBPS', kind: 'thumb', icon: 'ph:fingerprint',
    preset: { unit: 'px', width: 240, height: 240, fit: 'cover', format: 'jpeg', minKB: 20, maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 50 KB' }, { label: 'Dimensions', value: '240 x 240 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['ibps left thumb impression size', 'thumb impression resize', 'left thumb impression 240x240'],
    related: ['ibps-photo-resize', 'ibps-handwritten-declaration-resize'],
  },
  {
    slug: 'ibps-handwritten-declaration-resize', exam: 'IBPS', kind: 'declaration', icon: 'ph:note-pencil',
    preset: { unit: 'px', width: 800, height: 400, fit: 'contain', format: 'jpeg', minKB: 50, maxKB: 100, lockUnit: true },
    specs: [{ label: 'File size', value: '50 KB to 100 KB' }, { label: 'Dimensions', value: '800 x 400 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['ibps handwritten declaration size', 'handwritten declaration resize 800x400', 'bank exam declaration upload'],
    related: ['ibps-thumb-impression-resize', 'ibps-signature-resize'],
  },
  {
    slug: 'sbi-photo-resize', exam: 'SBI', kind: 'photo',
    preset: { unit: 'px', width: 200, height: 230, fit: 'cover', format: 'jpeg', minKB: 20, maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: '20 KB to 50 KB' }, { label: 'Dimensions', value: '200 x 230 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Exams', value: 'SBI PO, SBI Clerk (JA)' }],
    keywords: ['sbi po photo size', 'sbi clerk photo resize', 'sbi photo 20kb to 50kb'],
    related: ['sbi-signature-resize', 'ibps-photo-resize'],
  },
  {
    slug: 'sbi-signature-resize', exam: 'SBI', kind: 'signature',
    preset: { unit: 'px', width: 140, height: 60, fit: 'contain', format: 'jpeg', minKB: 10, maxKB: 20, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 20 KB' }, { label: 'Dimensions', value: '140 x 60 px (preferred)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['sbi signature size', 'sbi po signature resize', 'sbi clerk signature 10kb 20kb'],
    related: ['sbi-photo-resize', 'ibps-signature-resize'],
  },
  {
    slug: 'neet-photo-resize', exam: 'NEET', kind: 'photo', popular: true,
    preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 200, fit: 'cover', format: 'jpeg', minKB: 10, maxKB: 200, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 200 KB' }, { label: 'Size', value: 'Passport size, 3.5 cm x 4.5 cm' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Face', value: 'About 80% of the photo, ears visible, no mask' }],
    keywords: ['neet photo resize', 'neet photo size', 'neet passport size photo 10kb to 200kb', 'nta photo resize'],
    related: ['neet-signature-resize', 'neet-postcard-photo-resize', 'jee-main-photo-resize'],
  },
  {
    slug: 'neet-signature-resize', exam: 'NEET', kind: 'signature',
    preset: { unit: 'cm', width: 6, height: 2, dpi: 150, fit: 'contain', format: 'jpeg', minKB: 4, maxKB: 30, lockUnit: true },
    specs: [{ label: 'File size', value: '4 KB to 30 KB' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Tip', value: 'Black ink on white paper, running hand' }],
    keywords: ['neet signature size', 'neet signature resize 4kb to 30kb', 'nta signature size'],
    related: ['neet-photo-resize', 'jee-main-signature-resize'],
  },
  {
    slug: 'neet-postcard-photo-resize', exam: 'NEET', kind: 'postcard',
    preset: { unit: 'in', width: 4, height: 6, dpi: 150, fit: 'cover', format: 'jpeg', minKB: 10, maxKB: 200, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 200 KB' }, { label: 'Size', value: '4 x 6 inches (postcard)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['neet postcard size photo', '4x6 photo neet', 'postcard size photo resize'],
    related: ['neet-photo-resize', 'resize-image-in-inches'],
  },
  {
    slug: 'jee-main-photo-resize', exam: 'JEE Main', kind: 'photo',
    preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 200, fit: 'cover', format: 'jpeg', minKB: 10, maxKB: 200, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 200 KB' }, { label: 'Size', value: 'Passport size, 3.5 cm x 4.5 cm' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['jee main photo size', 'jee main photo resize', 'jee photo 10kb to 200kb'],
    related: ['jee-main-signature-resize', 'neet-photo-resize', 'cuet-photo-resize'],
  },
  {
    slug: 'jee-main-signature-resize', exam: 'JEE Main', kind: 'signature',
    preset: { unit: 'cm', width: 6, height: 2, dpi: 150, fit: 'contain', format: 'jpeg', minKB: 4, maxKB: 30, lockUnit: true },
    specs: [{ label: 'File size', value: '4 KB to 30 KB' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['jee main signature size', 'jee signature resize'],
    related: ['jee-main-photo-resize', 'neet-signature-resize'],
  },
  {
    slug: 'cuet-photo-resize', exam: 'CUET', kind: 'photo',
    preset: { unit: 'cm', width: 3.5, height: 4.5, dpi: 200, fit: 'cover', format: 'jpeg', minKB: 10, maxKB: 200, lockUnit: true },
    specs: [{ label: 'File size', value: '10 KB to 200 KB' }, { label: 'Size', value: 'Passport size, 3.5 cm x 4.5 cm' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['cuet photo size', 'cuet ug photo resize', 'cuet photo 10kb to 200kb'],
    related: ['cuet-signature-resize', 'neet-photo-resize'],
  },
  {
    slug: 'cuet-signature-resize', exam: 'CUET', kind: 'signature',
    preset: { unit: 'cm', width: 6, height: 2, dpi: 150, fit: 'contain', format: 'jpeg', minKB: 4, maxKB: 30, lockUnit: true },
    specs: [{ label: 'File size', value: '4 KB to 30 KB' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['cuet signature size', 'cuet signature resize'],
    related: ['cuet-photo-resize'],
  },
  {
    slug: 'pan-card-photo-resize', exam: 'PAN card', kind: 'photo', popular: true,
    preset: { unit: 'px', width: 213, height: 213, dpi: 300, fit: 'cover', format: 'jpeg', maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: 'Up to 50 KB' }, { label: 'Dimensions', value: '213 x 213 px at 300 DPI (3.5 x 2.5 cm crop)' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Portal', value: 'Protean (NSDL) and UTIITSL' }],
    keywords: ['pan card photo resize', 'pan card photo size', 'nsdl photo 213x213', 'pan card photo 300 dpi'],
    related: ['pan-card-signature-resize', 'passport-size-photo'],
  },
  {
    slug: 'pan-card-signature-resize', exam: 'PAN card', kind: 'signature',
    preset: { unit: 'cm', width: 4.5, height: 2, dpi: 300, fit: 'contain', format: 'jpeg', maxKB: 50, lockUnit: true },
    specs: [{ label: 'File size', value: 'Up to 50 KB' }, { label: 'Dimensions', value: '4.5 cm x 2.0 cm at 300 DPI' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['pan card signature resize', 'pan card signature size', 'nsdl signature 4.5 x 2 cm'],
    related: ['pan-card-photo-resize'],
  },
  {
    slug: 'us-visa-photo', exam: 'US visa', kind: 'photo', icon: 'ph:airplane-tilt',
    preset: { unit: 'px', width: 600, height: 600, fit: 'cover', format: 'jpeg', maxKB: 240, lockUnit: true },
    specs: [{ label: 'File size', value: 'Up to 240 KB' }, { label: 'Dimensions', value: 'Square, 600 x 600 to 1200 x 1200 px' }, { label: 'Format', value: 'JPEG' }, { label: 'Background', value: 'Plain white or off-white' }],
    keywords: ['us visa photo', 'us visa photo size 600x600', 'ds-160 photo resize', 'us visa photo 240kb'],
    related: ['resize-image-to-2x2-inch', 'resize-image-to-600x600'],
  },
  {
    slug: 'kerala-psc-photo-resize', exam: 'Kerala PSC', kind: 'photo', popular: true,
    preset: { unit: 'px', width: 150, height: 200, fit: 'cover', format: 'jpeg', maxKB: 30, caption: true, lockUnit: true },
    specs: [{ label: 'File size', value: 'Up to 30 KB' }, { label: 'Dimensions', value: '150 x 200 px (width x height)' }, { label: 'Format', value: 'JPG / JPEG' }, { label: 'Extra', value: 'Name and date the photo was taken, printed below the face' }],
    keywords: ['psc photo resize', 'kerala psc photo size', 'kerala psc photo with name and date', 'thulasi photo upload', 'psc photo 150x200'],
    related: ['kerala-psc-signature-resize', 'add-name-and-date-on-photo', 'compress-image-to-30kb'],
  },
  {
    slug: 'kerala-psc-signature-resize', exam: 'Kerala PSC', kind: 'signature',
    preset: { unit: 'px', width: 150, height: 100, fit: 'contain', format: 'jpeg', maxKB: 30, lockUnit: true },
    specs: [{ label: 'File size', value: 'Up to 30 KB' }, { label: 'Dimensions', value: '150 x 100 px (width x height)' }, { label: 'Format', value: 'JPG / JPEG' }],
    keywords: ['kerala psc signature size', 'psc signature resize', 'psc signature 150x100'],
    related: ['kerala-psc-photo-resize', 'resize-signature-6x2-cm'],
  },
];

const KIND_ICON = { photo: 'ph:user-square', signature: 'ph:signature', thumb: 'ph:fingerprint', declaration: 'ph:note-pencil', postcard: 'ph:image-square' } as const;

const translateSpecs = (c: ToolCopy, specs: Spec[]): Spec[] =>
  specs.map((s) => ({ key: s.label, label: c.specs.labels[s.label] ?? s.label, value: c.specs.values[s.value] ?? s.value }));

const examName = (c: ToolCopy, e: ExamDef) => c.exam.names[e.exam] ?? e.exam;

const examTools: Def[] = exams.map((e) => ({
  slug: e.slug,
  category: 'exam',
  icon: e.icon ?? KIND_ICON[e.kind],
  tier: 'free',
  engine: 'img-resize',
  preset: e.preset,
  popular: e.popular,
  accept: IMG_ACCEPT,
  keywords: e.keywords,
  specs: e.specs,
  specsNote: true,
  shared: ['privacy', 'mobile'],
  related: e.related,
  label: (c) => c.exam.label(examName(c, e), c.exam.kinds[e.kind]),
  group: (c) => examName(c, e),
  text: (c) => {
    const text = c.exam.tool({
      slug: e.slug,
      exam: examName(c, e),
      kind: e.kind,
      kindLabel: c.exam.kinds[e.kind],
      range: c.exam.sizeLine(e.preset.minKB, e.preset.maxKB),
      minKB: e.preset.minKB,
      maxKB: e.preset.maxKB,
      specs: translateSpecs(c, e.specs),
      extra: c.exam.extras[e.slug],
      isSig: e.kind === 'signature' || e.kind === 'declaration',
    });
    // The US visa page reads better as a document name than as "<exam> Photo Resize".
    return e.slug === 'us-visa-photo' ? { ...text, name: c.exam.label(examName(c, e), c.exam.kinds.photo) } : text;
  },
}));

/* ------------------------------------------------------------------ */
/* Office conversions                                                  */
/* ------------------------------------------------------------------ */

const WORD_ACCEPT = '.doc,.docx,.odt,.rtf,.txt,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf';
const EXCEL_ACCEPT = '.xls,.xlsx,.ods,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet,text/csv';
const PPT_ACCEPT = '.ppt,.pptx,.odp,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation';

const officeTools: Def[] = [
  own({ slug: 'pdf-to-word', category: 'convert', icon: 'ph:file-doc', engine: 'pdf-office', preset: { op: 'docx' }, popular: true, accept: PDF_ACCEPT, keywords: ['pdf to word', 'pdf to docx', 'convert pdf to word', 'pdf to word converter free', 'pdf to editable word', 'pdf to doc'], shared: PF, related: ['word-to-pdf', 'pdf-to-excel', 'extract-text-from-pdf', 'image-to-text'] }),
  own({ slug: 'word-to-pdf', category: 'convert', icon: 'ph:file-doc', engine: 'office-pdf', popular: true, accept: WORD_ACCEPT, multiple: true, formats: 'DOCX, DOC, ODT, RTF, TXT', keywords: ['word to pdf', 'docx to pdf', 'doc to pdf', 'convert word to pdf', 'word to pdf converter free'], shared: PF, related: ['pdf-to-word', 'merge-pdf', 'compress-pdf', 'excel-to-pdf'] }),
  own({ slug: 'excel-to-pdf', category: 'convert', icon: 'ph:file-xls', engine: 'office-pdf', popular: true, accept: EXCEL_ACCEPT, multiple: true, formats: 'XLSX, XLS, ODS, CSV', keywords: ['excel to pdf', 'xlsx to pdf', 'xls to pdf', 'convert excel to pdf', 'spreadsheet to pdf'], shared: PF, related: ['pdf-to-excel', 'word-to-pdf', 'merge-pdf'] }),
  own({ slug: 'pdf-to-excel', category: 'convert', icon: 'ph:file-xls', engine: 'pdf-office', preset: { op: 'xlsx' }, popular: true, accept: PDF_ACCEPT, keywords: ['pdf to excel', 'pdf to xlsx', 'convert pdf to excel', 'bank statement pdf to excel', 'pdf table to excel'], shared: PF, related: ['excel-to-pdf', 'pdf-to-csv', 'pdf-to-word'] }),
  own({ slug: 'ppt-to-pdf', category: 'convert', icon: 'ph:file-ppt', engine: 'office-pdf', popular: true, accept: PPT_ACCEPT, multiple: true, formats: 'PPTX, PPT, ODP', keywords: ['ppt to pdf', 'pptx to pdf', 'powerpoint to pdf', 'convert ppt to pdf', 'slides to pdf'], shared: PF, related: ['word-to-pdf', 'compress-pdf', 'merge-pdf'] }),
];

const defs: Def[] = [...pdfTools, ...imageTools, ...examTools, ...convertTools, ...utilityTools, ...officeTools];

/* ------------------------------------------------------------------ */
/* Build per language                                                   */
/* ------------------------------------------------------------------ */

const CATEGORY_META: Record<Category, { slug: string; icon: string }> = {
  pdf: { slug: 'pdf-tools', icon: 'ph:file-pdf' },
  image: { slug: 'image-tools', icon: 'ph:image' },
  exam: { slug: 'exam-photo-tools', icon: 'ph:student' },
  convert: { slug: 'convert-tools', icon: 'ph:swap' },
  utility: { slug: 'utility-tools', icon: 'ph:toolbox' },
};

export const categoryOrder: Category[] = ['pdf', 'image', 'exam', 'convert', 'utility'];

function buildTool(d: Def, c: ToolCopy): Tool {
  const text = d.text(c) ?? d.text(enCopy)!;
  const { text: _t, label, group, shared = [], keywords = [], specs, specsNote, ...rest } = d;
  return {
    ...rest,
    name: text.name,
    short: text.short,
    title: text.title,
    description: text.description,
    h1: text.h1,
    lead: text.lead,
    keywords: [...keywords, ...(text.keywords ?? [])],
    steps: text.steps ?? [],
    body: text.body ?? [],
    faqs: [...(text.faqs ?? []), ...shared.map((k) => c.faq[k])],
    specs: specs && translateSpecs(c, specs),
    specsNote: specsNote ? c.exam.note : undefined,
    label: label?.(c),
    group: group?.(c),
  };
}

function buildCatalog(lang: Lang) {
  const c = copyFor(lang);
  const tools = defs.map((d) => buildTool(d, c));
  const categories = Object.fromEntries(categoryOrder.map((k) => [k, { ...CATEGORY_META[k], ...(c.categories[k] ?? enCopy.categories[k]!) }])) as Record<Category, (typeof CATEGORY_META)[Category] & ToolCopy['categories'][Category]>;
  return {
    tools,
    toolBySlug: new Map(tools.map((t) => [t.slug, t])),
    categories,
    toolsIn: (cat: Category) => tools.filter((t) => t.category === cat),
  };
}

export type Catalog = ReturnType<typeof buildCatalog>;
const cache = new Map<Lang, Catalog>();

/** All tools and categories with copy in the given language. */
export function getCatalog(lang: Lang = defaultLang): Catalog {
  let cat = cache.get(lang);
  if (!cat) cache.set(lang, (cat = buildCatalog(lang)));
  return cat;
}

/* English shortcuts, for code that does not care about language (routes, counts). */
export const { tools, toolBySlug, categories, toolsIn } = getCatalog(defaultLang);
export const freeCount = tools.filter((t) => t.tier === 'free').length;
