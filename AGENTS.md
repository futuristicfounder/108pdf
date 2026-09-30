## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Project notes

- Tools: definitions in `src/data/tools.ts`, option fields in `src/data/fields.ts`, engines in `src/lib/engines/` (registered in `index.ts`), English copy in `src/i18n/tools/en.ts` and `src/i18n/ui/en.ts`. Everything runs in the browser; files are never uploaded.
- Word/Excel/PowerPoint to PDF use LibreOffice WASM (`src/lib/libreoffice.ts`). Dev serves it at `/lo/` via `scripts/office-dev.mjs`; production needs the files from `node scripts/office-assets.mjs` uploaded to R2 and `PUBLIC_LO_BASE` set. Those pages need the COOP/COEP headers in `public/_headers`.
- Test files: `node scripts/make-samples.mjs` writes `.samples/`. In dev, POST a tool's output to `/__save?name=...` to save it in `.samples/out/`.
- Never put test or personal files in `public/`: everything there is published.
