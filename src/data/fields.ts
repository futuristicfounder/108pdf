import type { EngineId, Preset } from './types';

/*
 * Option fields for engines that do not need a hand-built form.
 * `label`, `help`, `placeholder` and option labels are UI keys (src/i18n/ui/en.ts); a string
 * that is not a key, such as "JPG", is shown as it is.
 * A preset's `defaults` override `value`/`checked` by field name. `show` works like Field's showIf.
 */

type Opt = { value: string | number; label: string };
type Base = { name: string; label: string; show?: string; help?: string };

export type FieldDef =
  | (Base & { k: 'number' | 'text' | 'range' | 'color' | 'password'; value?: string | number; min?: number; max?: number; step?: number | 'any'; suffix?: string; placeholder?: string })
  | (Base & { k: 'textarea'; value?: string; rows?: number; placeholder?: string })
  | (Base & { k: 'seg' | 'select'; options: Opt[]; value?: string | number })
  | (Base & { k: 'toggle'; checked?: boolean })
  | { k: 'hidden'; name: string; value: string | number }
  | { k: 'note'; text: string; show?: string }
  | { k: 'chips'; name: string; values: (string | number)[]; suffix?: string; show?: string };

const imgFormat = (withKeep = true): FieldDef => ({
  k: 'seg',
  name: 'format',
  label: 'opt.format',
  value: withKeep ? 'keep' : 'png',
  options: [...(withKeep ? [{ value: 'keep', label: 'opt.same' }] : []), { value: 'jpeg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }],
});

export const HANDWRITING_FONTS = ['Caveat', 'Kalam', 'Homemade Apple', 'Indie Flower', 'Shadows Into Light', 'Nothing You Could Do'];
export const SIGNATURE_FONTS = ['Great Vibes', 'Dancing Script', 'Sacramento', 'Allura', 'Alex Brush', 'Mr Dafoe'];

export function fieldsFor(engine: EngineId | undefined, preset: Preset = {}): FieldDef[] | null {
  const op = preset.op ?? '';
  switch (engine) {
    case 'img-ico':
      return op === 'favicon'
        ? [
            { k: 'hidden', name: 'op', value: 'favicon' },
            { k: 'text', name: 'appName', label: 'opt.appName', value: '', placeholder: 'opt.appNamePh' },
            { k: 'color', name: 'color', label: 'opt.themeColor', value: '#ffffff' },
            { k: 'seg', name: 'fit', label: 'opt.whenShape', value: 'contain', options: [{ value: 'contain', label: 'opt.fitContain' }, { value: 'cover', label: 'opt.fitCover' }] },
          ]
        : [
            { k: 'hidden', name: 'op', value: 'ico' },
            { k: 'select', name: 'sizes', label: 'opt.icoSizes', value: 'all', options: [{ value: 'all', label: 'opt.icoAll' }, ...[16, 32, 48, 64, 128, 256].map((n) => ({ value: n, label: `${n} x ${n}` }))] },
            { k: 'seg', name: 'fit', label: 'opt.whenShape', value: 'contain', options: [{ value: 'contain', label: 'opt.fitContain' }, { value: 'cover', label: 'opt.fitCover' }] },
          ];
    case 'img-split':
      return [
        { k: 'hidden', name: 'square', value: String(op === 'instagram') },
        { k: 'number', name: 'rows', label: 'opt.rows', value: 1, min: 1, max: 20, step: 1 },
        { k: 'number', name: 'cols', label: 'opt.cols', value: 3, min: 1, max: 20, step: 1 },
        imgFormat(),
      ];
    case 'img-svg':
      return [
        { k: 'number', name: 'width', label: 'opt.widthPx', value: '', min: 1, max: 12000, step: 1, placeholder: 'opt.original' },
        { k: 'seg', name: 'format', label: 'opt.format', value: preset.format ?? 'png', options: [{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPG' }, { value: 'webp', label: 'WebP' }] },
        { k: 'seg', name: 'bg', label: 'opt.background', value: 'transparent', show: 'format!=jpeg', options: [{ value: 'transparent', label: 'opt.transparent' }, { value: '#ffffff', label: 'opt.white' }] },
      ];
    case 'img-base64':
      return [{ k: 'note', text: 'opt.b64Note' }];
    case 'img-meta':
      return [{ k: 'note', text: 'opt.metaNote' }];
    case 'img-picker':
      return [{ k: 'range', name: 'count', label: 'opt.colourCount', value: 8, min: 3, max: 16, step: 1 }];
    case 'img-collage':
      return [
        {
          k: 'select',
          name: 'layout',
          label: 'opt.layout',
          value: 'grid',
          options: [
            { value: 'grid', label: 'opt.lyGrid' },
            { value: 'feature', label: 'opt.lyFeature' },
            { value: 'row', label: 'opt.sideBySide' },
            { value: 'column', label: 'opt.stacked' },
            { value: 'masonry', label: 'opt.lyMasonry' },
          ],
        },
        { k: 'seg', name: 'aspect', label: 'opt.ratio', value: '1:1', show: 'layout=grid|feature', options: [{ value: '1:1', label: 'opt.square' }, { value: '4:5', label: '4:5' }, { value: '16:9', label: '16:9' }, { value: '9:16', label: '9:16' }] },
        { k: 'range', name: 'gap', label: 'opt.gap', value: 12, min: 0, max: 80, step: 1, suffix: ' px' },
        { k: 'range', name: 'radius', label: 'opt.corners', value: 0, min: 0, max: 60, step: 1, suffix: ' px' },
        { k: 'color', name: 'bg', label: 'opt.background', value: '#ffffff' },
        { k: 'number', name: 'width', label: 'opt.widthPx', value: 2000, min: 200, max: 8000, step: 1 },
        { ...imgFormat(false), value: 'jpeg' } as FieldDef,
      ];
    case 'img-censor':
      return [
        { k: 'note', text: 'opt.censorNote' },
        {
          k: 'seg',
          name: 'mode',
          label: 'opt.censorMode',
          value: (preset.defaults?.mode as string) ?? 'box',
          options: [{ value: 'box', label: 'opt.cBox' }, { value: 'blur', label: 'opt.cBlur' }, { value: 'pixelate', label: 'opt.cPixel' }],
        },
        { k: 'color', name: 'color', label: 'opt.colour', value: '#000000', show: 'mode=box' },
        { k: 'range', name: 'strength', label: 'opt.strength', value: 60, min: 10, max: 100, step: 1, suffix: '%', show: 'mode!=box' },
        { k: 'seg', name: 'shape', label: 'opt.shape', value: (preset.defaults?.shape as string) ?? 'rect', options: [{ value: 'rect', label: 'opt.rect' }, { value: 'ellipse', label: 'opt.ellipse' }] },
        imgFormat(),
      ];
    case 'img-eps':
      return [
        { k: 'note', text: 'opt.epsNote' },
        { k: 'range', name: 'quality', label: 'opt.quality', value: 92, min: 40, max: 100, step: 1, suffix: '%' },
      ];
    case 'gen-handwriting':
      return [
        { k: 'textarea', name: 'text', label: 'opt.yourText', value: '', rows: 8, placeholder: 'opt.hwPh' },
        { k: 'select', name: 'font', label: 'opt.font', value: HANDWRITING_FONTS[0], options: HANDWRITING_FONTS.map((f) => ({ value: f, label: f })) },
        { k: 'seg', name: 'ink', label: 'opt.ink', value: '#1a3d8f', options: [{ value: '#1a3d8f', label: 'opt.blue' }, { value: '#1d1d1f', label: 'opt.black' }, { value: '#b3261e', label: 'opt.red' }] },
        { k: 'seg', name: 'paper', label: 'opt.paper', value: 'lined', options: [{ value: 'lined', label: 'opt.lined' }, { value: 'plain', label: 'opt.plain' }, { value: 'grid', label: 'opt.gridPaper' }] },
        { k: 'range', name: 'size', label: 'opt.textSize', value: 34, min: 16, max: 56, step: 1, suffix: ' px' },
        { k: 'range', name: 'jitter', label: 'opt.messiness', value: 40, min: 0, max: 100, step: 1, suffix: '%' },
        { k: 'seg', name: 'out', label: 'opt.format', value: 'pdf', options: [{ value: 'pdf', label: 'PDF' }, { value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPG' }] },
      ];
    case 'gen-signature':
      return [
        { k: 'seg', name: 'mode', label: 'opt.sigMode', value: 'draw', options: [{ value: 'draw', label: 'opt.draw' }, { value: 'type', label: 'opt.type' }] },
        { k: 'text', name: 'name', label: 'opt.yourName', value: '', placeholder: 'opt.namePh', show: 'mode=type' },
        { k: 'select', name: 'font', label: 'opt.font', value: SIGNATURE_FONTS[0], show: 'mode=type', options: SIGNATURE_FONTS.map((f) => ({ value: f, label: f })) },
        { k: 'seg', name: 'ink', label: 'opt.ink', value: '#1d1d1f', options: [{ value: '#1d1d1f', label: 'opt.black' }, { value: '#1a3d8f', label: 'opt.blue' }, { value: '#b3261e', label: 'opt.red' }] },
        { k: 'range', name: 'pen', label: 'opt.penSize', value: 4, min: 1, max: 12, step: 1, suffix: ' px', show: 'mode=draw' },
        { k: 'seg', name: 'bg', label: 'opt.background', value: 'transparent', options: [{ value: 'transparent', label: 'opt.transparent' }, { value: '#ffffff', label: 'opt.white' }] },
      ];
    case 'img-upscale':
      return [
        { k: 'seg', name: 'scale', label: 'opt.upscaleBy', value: 2, options: [{ value: 2, label: '2x' }, { value: 4, label: '4x' }] },
        imgFormat(),
        { k: 'note', text: 'opt.upscaleNote' },
      ];
    case 'img-bg':
      return [
        { k: 'seg', name: 'bg', label: 'opt.newBackground', value: 'transparent', options: [{ value: 'transparent', label: 'opt.transparent' }, { value: 'white', label: 'opt.white' }, { value: 'color', label: 'opt.colour' }, { value: 'blur', label: 'opt.bgBlur' }] },
        { k: 'color', name: 'color', label: 'opt.bgColour', value: '#0071e3', show: 'bg=color' },
        { k: 'range', name: 'blur', label: 'opt.blurAmount', value: 12, min: 2, max: 40, step: 1, show: 'bg=blur' },
        { k: 'note', text: 'opt.bgNote' },
      ];
    case 'img-ocr':
      return [
        { k: 'seg', name: 'lang', label: 'opt.ocrLang', value: 'eng', options: [{ value: 'eng', label: 'English' }, { value: 'hin', label: 'हिन्दी Hindi' }, { value: 'both', label: 'opt.ocrBoth' }] },
        { k: 'toggle', name: 'join', label: 'opt.ocrJoin', help: 'opt.ocrJoinHelp' },
        { k: 'note', text: 'opt.ocrNote' },
      ];
    case 'pdf-protect':
      return [
        { k: 'password', name: 'password', label: 'opt.password', value: '', placeholder: 'opt.passwordPh' },
        { k: 'password', name: 'confirm', label: 'opt.confirmPassword', value: '' },
        { k: 'toggle', name: 'restrict', label: 'opt.restrict', help: 'opt.restrictHelp' },
        { k: 'toggle', name: 'allowPrint', label: 'opt.allowPrint', checked: true, show: 'restrict=true' },
        { k: 'toggle', name: 'allowCopy', label: 'opt.allowCopy', show: 'restrict=true' },
        { k: 'toggle', name: 'allowEdit', label: 'opt.allowEdit', show: 'restrict=true' },
        { k: 'password', name: 'owner', label: 'opt.ownerPassword', value: '', placeholder: 'opt.ownerPasswordPh', show: 'restrict=true', help: 'opt.ownerPasswordHelp' },
        { k: 'note', text: 'opt.protectNote' },
      ];
    case 'pdf-unlock':
      return [
        { k: 'password', name: 'password', label: 'opt.currentPassword', value: '', placeholder: 'opt.currentPasswordPh', help: 'opt.currentPasswordHelp' },
        { k: 'note', text: 'opt.unlockNote' },
      ];
    case 'img-heic':
      return [
        { k: 'seg', name: 'format', label: 'opt.convertTo', value: preset.format ?? 'jpeg', options: [{ value: 'jpeg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }] },
        { k: 'range', name: 'quality', label: 'opt.quality', value: 92, min: 40, max: 100, step: 1, suffix: '%', show: 'format!=png' },
        { k: 'note', text: 'opt.heicNote' },
      ];
    case 'pdf-sign':
      return [
        { k: 'seg', name: 'mode', label: 'opt.sigMode', value: 'draw', options: [{ value: 'draw', label: 'opt.draw' }, { value: 'type', label: 'opt.type' }, { value: 'upload', label: 'opt.upload' }] },
        { k: 'text', name: 'name', label: 'opt.yourName', value: '', placeholder: 'opt.namePh', show: 'mode=type' },
        { k: 'select', name: 'font', label: 'opt.font', value: SIGNATURE_FONTS[0], show: 'mode=type', options: SIGNATURE_FONTS.map((f) => ({ value: f, label: f })) },
        { k: 'seg', name: 'ink', label: 'opt.ink', value: '#1d1d1f', show: 'mode!=upload', options: [{ value: '#1d1d1f', label: 'opt.black' }, { value: '#1a3d8f', label: 'opt.blue' }, { value: '#b3261e', label: 'opt.red' }] },
        { k: 'range', name: 'pen', label: 'opt.penSize', value: 4, min: 1, max: 12, step: 1, suffix: ' px', show: 'mode=draw' },
        { k: 'toggle', name: 'clean', label: 'opt.clearPaper', checked: true, help: 'opt.clearPaperHelp', show: 'mode=upload' },
      ];
    case 'gen-lorem':
      return [
        { k: 'number', name: 'count', label: 'opt.howMany', value: 5, min: 1, max: 500, step: 1 },
        { k: 'seg', name: 'unit', label: 'opt.unitOf', value: 'paragraphs', options: [{ value: 'paragraphs', label: 'opt.paragraphs' }, { value: 'sentences', label: 'opt.sentences' }, { value: 'words', label: 'opt.words' }] },
        { k: 'toggle', name: 'classic', label: 'opt.loremStart', checked: true },
        { k: 'seg', name: 'as', label: 'opt.format', value: 'text', options: [{ value: 'text', label: 'opt.plainText' }, { value: 'html', label: 'HTML' }, { value: 'md', label: 'Markdown' }] },
      ];
    case 'data-csv':
      return [
        { k: 'seg', name: 'by', label: 'opt.split', value: 'rows', options: [{ value: 'rows', label: 'opt.byRows' }, { value: 'parts', label: 'opt.byParts' }] },
        { k: 'number', name: 'rows', label: 'opt.rowsPerFile', value: 1000, min: 1, step: 1, show: 'by=rows' },
        { k: 'number', name: 'parts', label: 'opt.partsCount', value: 2, min: 2, max: 500, step: 1, show: 'by=parts' },
        { k: 'toggle', name: 'header', label: 'opt.keepHeader', checked: true, help: 'opt.keepHeaderHelp' },
      ];
    case 'data-xml':
      return [
        { k: 'hidden', name: 'op', value: op || 'csv' },
        { k: 'text', name: 'record', label: 'opt.recordTag', value: '', placeholder: 'opt.auto', help: 'opt.recordTagHelp' },
        ...(op === 'json' ? [{ k: 'toggle', name: 'pretty', label: 'opt.pretty', checked: true } as FieldDef] : []),
      ];
    case 'file-zip':
      return [
        { k: 'text', name: 'zipName', label: 'opt.zipName', value: 'files', suffix: '.zip' },
        { k: 'seg', name: 'level', label: 'opt.compression', value: 'deflate', options: [{ value: 'deflate', label: 'opt.normal' }, { value: 'store', label: 'opt.storeOnly' }] },
      ];
    case 'pdf-crop':
      return [
        { k: 'note', text: 'opt.pdfCropNote' },
        { k: 'seg', name: 'apply', label: 'opt.applyTo', value: 'all', options: [{ value: 'all', label: 'opt.allPages' }, { value: 'current', label: 'opt.thisPage' }] },
      ];
    case 'pdf-edit':
      return [
        { k: 'hidden', name: 'op', value: op || 'edit' },
        { k: 'note', text: `opt.pdfEditNote.${op || 'edit'}` },
        { k: 'range', name: 'fontSize', label: 'opt.textSize', value: 16, min: 6, max: 72, step: 1, suffix: ' pt' },
        { k: 'color', name: 'color', label: 'opt.colour', value: '#1d1d1f' },
        { k: 'select', name: 'font', label: 'opt.font', value: 'Helvetica', options: [{ value: 'Helvetica', label: 'Helvetica' }, { value: 'TimesRoman', label: 'Times' }, { value: 'Courier', label: 'Courier' }] },
      ];
    case 'pdf-text':
      return [
        { k: 'hidden', name: 'op', value: op || 'txt' },
        { k: 'text', name: 'pages', label: 'opt.pagesOpt', value: '', placeholder: 'opt.allPages', help: 'opt.rangesHelp' },
        ...(op === 'txt' || !op ? [{ k: 'toggle', name: 'layout', label: 'opt.keepLayout', help: 'opt.keepLayoutHelp' } as FieldDef] : []),
        ...(op === 'csv' ? [{ k: 'seg', name: 'delim', label: 'opt.delimiter', value: ',', options: [{ value: ',', label: 'opt.comma' }, { value: ';', label: 'opt.semicolon' }, { value: 'tab', label: 'Tab' }] } as FieldDef] : []),
      ];
    case 'pdf-office':
      return op === 'xlsx'
        ? [
            { k: 'hidden', name: 'op', value: 'xlsx' },
            { k: 'text', name: 'pages', label: 'opt.pagesOpt', value: '', placeholder: 'opt.allPages', help: 'opt.pagesPickHelp' },
            { k: 'seg', name: 'content', label: 'opt.xlsxContent', value: 'tables', options: [{ value: 'tables', label: 'opt.tablesOnly' }, { value: 'all', label: 'opt.allText' }] },
            { k: 'seg', name: 'sheets', label: 'opt.xlsxSheets', value: 'one', options: [{ value: 'one', label: 'opt.oneSheet' }, { value: 'page', label: 'opt.sheetPerPage' }] },
            { k: 'note', text: 'opt.pdfOfficeNote' },
          ]
        : [
            { k: 'hidden', name: 'op', value: 'docx' },
            { k: 'text', name: 'pages', label: 'opt.pagesOpt', value: '', placeholder: 'opt.allPages', help: 'opt.pagesPickHelp' },
            { k: 'toggle', name: 'images', label: 'opt.keepImages', checked: true },
            { k: 'note', text: 'opt.pdfOfficeNote' },
          ];
    case 'office-pdf':
      return [
        { k: 'seg', name: 'quality', label: 'opt.pdfQuality', value: 90, options: [{ value: 90, label: 'opt.qualityHigh' }, { value: 70, label: 'opt.qualitySmaller' }] },
        { k: 'toggle', name: 'pdfa', label: 'opt.pdfa', help: 'opt.pdfaHelp' },
        { k: 'password', name: 'password', label: 'opt.docPassword', value: '', placeholder: 'opt.docPasswordPh' },
        { k: 'note', text: 'opt.officeNote' },
      ];
    case 'pdf-images':
      return [
        { k: 'seg', name: 'format', label: 'opt.format', value: 'png', options: [{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPG' }] },
        { k: 'number', name: 'minSide', label: 'opt.minImgSide', value: 32, min: 1, step: 1, suffix: 'px', help: 'opt.minImgSideHelp' },
      ];
    case 'pdf-compare':
      return [
        { k: 'note', text: 'opt.compareNote' },
        { k: 'toggle', name: 'ignoreSpace', label: 'opt.ignoreSpace', checked: true },
        { k: 'toggle', name: 'ignoreCase', label: 'opt.ignoreCase' },
      ];
  }
  return null;
}
