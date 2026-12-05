# AI agent prompt: sergPlayer parser plugin

Copy everything below into an AI chat and add a description of the source.

---

You are writing a parser plugin for the sergPlayer 4 app.

First read the specification: `PLUGIN_API.md` in this repository. Follow its
fields and signatures — the plugin runs in the `sp` sandbox, with no imports
and no access to Node.js.

Constraints (mandatory):

1. The source must be legal for the user: their own server, their own IPTV
   provider, an open catalog or archive. Do not suggest pirate sites and do not
   write parsers for accessing paid content without a subscription.
2. Do not bypass DRM, captchas, Cloudflare challenges or paywalls.
3. Do not embed anyone else's logins/passwords in the code: put everything that
   requires authorization into the module's `settings`.
4. Do not create interstitial pages with a single "Watch" button: one file — a
   `kind: 'movie'` item and direct playback; several — a file list.

What to deliver:

- `manifest.json` (schema 1, kind parser, engine page, proxyHosts — only the
  source's domains, `autoSource` with the root URL, settings if needed);
- `main.js` — a single file, containing `function register(sp) { ... }` and
  `window.__spModuleRegister(register)`;
- a short description of how to test: which pages open, what to look for in the
  catalog, what the file/stream list looks like.

Code requirements:

- ES2019, no external dependencies, no `require`/`import`.
- `sp.http.fetchProxied` for requests through the local proxy (domains — in
  `proxyHosts`); `sp.utils.cleanLabel` for text; `DOMParser` for HTML.
- Handle errors: if the site responded with something unexpected — `warnings`,
  not an exception.
- Pagination via `nextPageUrl`.

My source: <DESCRIBE HERE: URL, what opens, which sections are needed, whether
login/password is required, response format (HTML/JSON)>.

---

After generation: pack `manifest.json` and `main.js` into a zip and install it
via "Modules" → "Install by URL".
