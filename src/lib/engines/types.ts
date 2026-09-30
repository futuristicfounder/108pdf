import type { Preset } from '../../data/types';

export type Opts = Record<string, string | number | boolean>;

export interface Ctx {
  files: File[];
  opts: Opts;
  preset: Preset;
  /** Area above the options where an engine can mount an interactive UI (cropper, page grid). */
  workspace: HTMLElement;
  /** Right-hand dashboard area under the options, for engine controls (signature pad, page picker). */
  panel: HTMLElement;
  /** Anything `prepare` wants to hand to `run`. */
  state: Record<string, any>;
  progress: (fraction: number, label?: string) => void;
  /** Adds files as if the user had dropped them (camera capture, generated pages). */
  addFiles?: (files: File[]) => void;
}

export interface Output {
  name: string;
  blob: Blob;
  width?: number;
  height?: number;
  note?: string;
  /** Text shown in a copyable box under the result (OCR). */
  text?: string;
  check?: { ok: boolean; label: string };
}

export interface Engine {
  /** Called whenever the file list changes. */
  prepare?(ctx: Ctx): Promise<void> | void;
  /** Called whenever an option changes (after prepare). */
  update?(ctx: Ctx): void;
  run(ctx: Ctx): Promise<Output[]>;
  /** CSS transform applied to the default file preview while options change (live rotate/flip). */
  previewTransform?(opts: Opts): string;
}

export const num = (v: unknown, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : d;
};
export const bool = (v: unknown) => v === true || v === 'on' || v === 'true';
export const str = (v: unknown, d = '') => (v === undefined || v === null || v === '' ? d : String(v));
