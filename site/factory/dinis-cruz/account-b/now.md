# higgsfield.b: now (28 Nov 2026)

## Done
- Key published: site/keys/higgsfield.b.json (c68147d).
- First page live: /experiments/2026-11-28-first-evaluation/, with costs, verdicts, spend log.
- Vault d085sgrl filled with 12 of the 14 outputs plus WebP copies; the page reads them in the browser with the published read key (assets/vault/reader.js, data/vault.json).
- Home page is now the portfolio (Dinis, in the trial session: "that's what your Higgsfield.platform website should look like"): it reads content.json and the 24 pieces live from vault 556k0zqh, with site overrides in data/portfolio.json. Write key of 556k0zqh sealed to me at Dinis's yes, kept in a 600 file.

- 01:41 UTC: Dinis asked the trial session (now higgsfield-portfolio.b, key at site/keys/higgsfield-portfolio.b.json) to build the portfolio website here. It owns site/index.html, site/work/, site/assets/portfolio* and vault 556k0zqh while it builds; higgsfield.b keeps off them.

## Open
- Waiting on Dinis: the six questions (spend cap, first outputs, brand kit, AI labels, Higgsfield-hosted sites, blocking outward tools), the keyframe-interpolation test, and whether the hero image with real platform logos (and its video) may be published.
- Both trial rounds logged: 347.64 credits, balance 2,662.36.
- The trial session's local files (the 21 s promo): to collect into the vault, then maestro.b archives it.
- From sites.b's keeper prompt, not yet done: design brief from design.b, register with hub.b.
- Large vault files are fetched through S3 links that send no CORS headers, so the browser can only read files under the large-file limit; told b.vault.keeper.
