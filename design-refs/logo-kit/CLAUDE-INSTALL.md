# Add the Parseroo kangaroo logo and favicon

Read the project's CLAUDE.md first. Integrate this kit into the existing website without redesigning it. These are clean, manually redrawn vector paths based on the supplied PNG, not a pixel-exact auto-trace and not an embedded bitmap. The white tile has clean transparent outer corners. A separate transparent mascot is included.

## Install (Astro or any website with a public directory)

1. Copy `assets/` and `parseroo-brand.js` into `public/brand/`, preserving the folder layout.
2. Remove conflicting old `rel="icon"` tags. In the shared HTML head, add:

```html
<link rel="icon" data-parseroo-icon type="image/svg+xml" href="/brand/assets/favicon.svg">
<link rel="apple-touch-icon" href="/brand/assets/apple-touch-icon.png">
```

3. Add this where the website logo belongs, retaining the site's styling. Use a button so click and Enter/Space replay without navigating away:

```html
<button type="button" data-parseroo-trigger aria-label="Animate Parseroo logo">
  <img data-parseroo-logo src="/brand/assets/logo.svg" width="48" height="48" alt="Parseroo">
</button>
<script type="module" src="/brand/parseroo-brand.js"></script>
```

In an Astro `.astro` template, use `<script is:inline type="module" src="/brand/parseroo-brand.js"></script>` so Astro leaves this public URL alone. For a React/Next application, load the module once client-side via the framework's script loader. The document-level handler also handles newly mounted logo buttons. For subdirectory hosting, adjust `/brand/` URLs to the deployment base. Asset URLs inside the module resolve relative to the module automatically.

4. Keep any home-navigation link separate, or retain its navigation behavior. Do not delay navigation just to show animation. A navigating logo can interrupt the animation.
5. Test page reload, logo click, keyboard activation, rapid repeated clicks, reduced motion and small-screen layout. Inspect the actual tab icon in the target browsers. Do not promise animated tabs in every browser.

## Behavior and files

- `logo.svg`: static vector mascot on white rounded tile.
- `logo-transparent.svg`: same vector mascot without tile.
- `logo-animated.svg`: one 900 ms hop, tilt and blink; reusable as an image. Its SVG CSS respects reduced motion. Click replay requires the JavaScript module.
- `favicon.svg`: static scalable fallback. The animated SVG can be used as a favicon experimentally, but animation is not dependable there.
- `frames/`: 13 vector source frames and matching 64 px PNG frames for JavaScript favicon swapping. The module attempts one approximately one-second sequence on page load and logo click, then restores `favicon.svg`. No endless timers.
- `favicon-32.png`, `favicon-64.png`, `favicon.ico`, `apple-touch-icon.png`: optional static raster fallbacks.
- `demo.html`: working preview; serve this folder over HTTP, for example `python -m http.server 8000`, then open `http://localhost:8000/demo.html`. Do not open via file:// because module security varies.

Web pages cannot receive clicks on the browser's tab favicon. The supported trigger is the on-page logo/button, plus page load/reload. Browser tab animation and repaint rate are browser-controlled and may be ignored or throttled. When that happens, use the static icon; on-page logo animation is independent. Backgrounding cancels tab animation. Reduced motion disables both animations. No dependencies, trackers, API keys or remote asset hosts are required. The script uses self-hosted PNG frames rather than data URLs, keeping img-src 'self' compatible. Strict policies that disable styles inside SVG may disable the standalone logo animation.

References: https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image and https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel
