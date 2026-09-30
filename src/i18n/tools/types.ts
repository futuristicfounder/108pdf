import type { Category, Faq, Spec } from '../../data/types';

/** Everything a tool page shows that depends on language. */
export interface ToolText {
  name: string;
  /** One line shown on cards. */
  short: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  /** Extra search words in this language. English keywords are always searchable too. */
  keywords?: string[];
  steps?: string[];
  body?: { h: string; p: string[] }[];
  /** Tool-specific questions. Shared ones (privacy, free, mobile) are appended by the builder. */
  faqs?: Faq[];
}

export interface CategoryText {
  name: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  /** Heading above the main grid, e.g. "Popular PDF tools". */
  popular: string;
  intro: string[];
  faqs: Faq[];
}

export type ExamKind = 'photo' | 'signature' | 'thumb' | 'declaration' | 'postcard';

export interface ExamInput {
  slug: string;
  /** Exam or document name, already translated where needed ("SSC", "PAN card"). */
  exam: string;
  kind: ExamKind;
  /** Localised kind label from `exam.kinds`. */
  kindLabel: string;
  /** Localised size range from `exam.sizeLine`, or "" when there is no KB rule. */
  range: string;
  minKB?: number;
  maxKB?: number;
  /** Specs with localised labels and values. */
  specs: Spec[];
  extra?: string;
  /** Signature or handwritten declaration, as opposed to a photo. */
  isSig: boolean;
}

export interface ToolCopy {
  faq: { privacy: Faq; free: Faq; mobile: Faq };
  /** Hand-written tools, keyed by slug. */
  tools: Record<string, ToolText>;
  /** compress-pdf-to-100kb and friends. `L` is a label like "100KB" or "1MB". */
  pdfTarget(L: string, kb: number): ToolText;
  /** jpg-to-pdf-under-100kb and friends. */
  jpgPdfUnder(L: string, kb: number): ToolText;
  /** compress-image-to-20kb and friends. */
  imgTarget(L: string, kb: number): ToolText;
  /** increase-image-size-to-50kb and friends. Optional until translated; English is the fallback. */
  imgIncrease?(L: string, kb: number): ToolText;
  /** change-dpi-to-300 and friends. Optional until translated. */
  dpiTarget?(dpi: number): ToolText;
  /** png-to-jpg and friends. */
  convert(from: string, to: string, fmt: 'jpeg' | 'png' | 'webp'): ToolText;
  /** Labels and values used in "Official requirements" boxes. Missing entries fall back to English. */
  specs: { labels: Record<string, string>; values: Record<string, string> };
  exam: {
    kinds: Record<ExamKind, string>;
    /** Translations for exam names that are words rather than acronyms ("PAN card", "US visa"). */
    names: Record<string, string>;
    /** Extra paragraph for some exams, keyed by slug. */
    extras: Record<string, string>;
    note: string;
    sizeLine(minKB?: number, maxKB?: number): string;
    /** Short card label, e.g. "SSC Photo". */
    label(exam: string, kindLabel: string): string;
    tool(e: ExamInput): ToolText;
  };
  pro: Record<string, { name: string; short: string }>;
  proTitle(name: string): string;
  proDescription(short: string): string;
  /** Newer categories may be missing in a translation; English is the fallback. */
  categories: Record<Exclude<Category, 'utility'>, CategoryText> & Partial<Record<Category, CategoryText>>;
}
