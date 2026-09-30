export type Category = 'pdf' | 'image' | 'exam' | 'convert' | 'utility';

export type EngineId =
  | 'img-compress'
  | 'img-increase'
  | 'img-edit'
  | 'img-dpi'
  | 'img-text'
  | 'img-resize'
  | 'img-convert'
  | 'img-crop'
  | 'img-rotate'
  | 'img-join'
  | 'img-to-pdf'
  | 'pdf-merge'
  | 'pdf-split'
  | 'pdf-compress'
  | 'pdf-to-img'
  | 'pdf-rotate'
  | 'pdf-organize'
  | 'pdf-pagenum'
  | 'pdf-watermark'
  | 'pdf-crop'
  | 'pdf-edit'
  | 'pdf-text'
  | 'pdf-images'
  | 'pdf-compare'
  | 'img-ico'
  | 'img-split'
  | 'img-svg'
  | 'img-base64'
  | 'img-meta'
  | 'img-picker'
  | 'img-collage'
  | 'img-censor'
  | 'img-eps'
  | 'gen-handwriting'
  | 'gen-signature'
  | 'gen-lorem'
  | 'data-csv'
  | 'data-xml'
  | 'file-zip'
  | 'pdf-sign'
  | 'img-heic'
  | 'pdf-protect'
  | 'pdf-unlock'
  | 'img-ocr'
  | 'img-bg'
  | 'img-upscale'
  | 'pdf-office'
  | 'office-pdf';

export interface Faq {
  q: string;
  a: string;
}

export interface Spec {
  /** English label, stable across languages. */
  key?: string;
  label: string;
  value: string;
}

/** Engine presets. Every field is optional; the engine falls back to its own defaults. */
export interface Preset {
  // image output
  format?: 'jpeg' | 'png' | 'webp' | 'keep';
  quality?: number;
  maxKB?: number;
  minKB?: number;
  /** Exact output size for "increase size" tools. */
  targetKB?: number;
  enlarge?: boolean;
  /** Operation for multi-purpose engines (img-edit, img-text, ...). */
  op?: string;
  /** Starting values for option fields, keyed by field name. */
  defaults?: Record<string, string | number | boolean>;
  dpi?: number;
  // resize
  unit?: 'px' | 'cm' | 'mm' | 'in';
  width?: number;
  height?: number;
  fit?: 'cover' | 'contain' | 'stretch' | 'bounds' | 'scale';
  minSide?: number;
  maxSide?: number;
  percent?: number;
  caption?: boolean;
  lockUnit?: boolean;
  // crop
  aspect?: number | null;
  shape?: 'rect' | 'circle';
  // convert
  from?: string;
  // join
  direction?: 'vertical' | 'horizontal';
  // pdf
  pageSize?: 'a4' | 'letter' | 'fit';
  splitMode?: 'ranges' | 'each' | 'extract';
  level?: 'light' | 'balanced' | 'strong';
  organizeMode?: 'organize' | 'delete';
}

export interface Tool {
  slug: string;
  name: string;
  /** One line shown on cards. */
  short: string;
  category: Category;
  icon: string;
  tier: 'free' | 'soon';
  engine?: EngineId;
  preset?: Preset;
  popular?: boolean;
  accept?: string;
  multiple?: boolean;
  /** 'none' for generators that start from a blank form instead of a file. */
  input?: 'none';
  /** Short list of accepted formats shown under the drop zone, e.g. "CSV". */
  formats?: string;
  /** Minimum files before Run makes sense (Compare PDF needs 2). */
  minFiles?: number;
  // SEO
  title: string;
  description: string;
  h1: string;
  lead: string;
  keywords: string[];
  steps: string[];
  body: { h: string; p: string[] }[];
  faqs: Faq[];
  specs?: Spec[];
  specsNote?: string;
  related?: string[];
  /** Short card label for exam presets, e.g. "SSC Photo". */
  label?: string;
  /** Exam name used to group exam presets. */
  group?: string;
}
