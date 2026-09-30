interface Prose {
  title: string;
  description: string;
  h1: string;
  /** Trusted HTML. */
  html: string;
  updated?: string;
}

export interface PagesCopy {
  about: Prose;
  privacy: Prose;
  terms: Prose;
  contact: {
    title: string;
    description: string;
    h1: string;
    intro: string;
    detailsH: string;
    details: string[];
    note: string;
    why?: string;
  };
}
