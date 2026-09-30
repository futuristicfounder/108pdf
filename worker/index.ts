// Static files are served straight from dist/; this Worker only sees requests that match no file.
// It stores 1-5 star tool ratings in D1 (no files, no personal data: just slug + stars + day).

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const SLUG = /^[a-z0-9-]{1,80}$/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/rate' && req.method === 'POST') {
      let body: { slug?: unknown; stars?: unknown };
      try {
        body = await req.json();
      } catch {
        return new Response('Bad JSON', { status: 400 });
      }
      const { slug, stars } = body;
      if (typeof slug !== 'string' || !SLUG.test(slug) || !Number.isInteger(stars) || (stars as number) < 1 || (stars as number) > 5) {
        return new Response('Bad rating', { status: 400 });
      }
      await env.DB.prepare('INSERT INTO ratings (slug, stars, day) VALUES (?, ?, date())').bind(slug, stars).run();
      return new Response(null, { status: 204 });
    }
    // Anything else falls back to the static site (its 404 page).
    return env.ASSETS.fetch(req);
  },
};
