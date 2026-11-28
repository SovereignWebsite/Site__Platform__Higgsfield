#!/usr/bin/env python3
"""Write the portfolio's three pages (/, /day/, /work/) from one template, so their head, header, sheet and
footer never drift. Run from the repository root: python3 tools/build-portfolio-pages.py
The words and the work itself come from the vault at run time (assets/portfolio/lab.js); these pages are the frame."""
import re, os
SITE = 'https://higgsfield.platform.sovereignweb.site'
src = open('site/index.html').read()
family_html = src[src.index('<details class="family-credit">'):src.index('</details>') + len('</details>')]
style = src[src.index('<style>'):src.index('</style>') + len('</style>')]
family_css = style[style.index('/* The Sovereign Website credit'):style.index('@media print{.family-credit{display:none}}') + len('@media print{.family-credit{display:none}}')]

def head(title, desc, path):
    url = f'{SITE}{path}'
    t = title.replace('"', '&quot;'); d = desc.replace('"', '&quot;')
    return f'''<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t}</title>
<meta name="description" content="{d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Higgsfield experiments (unofficial)">
<meta property="og:locale" content="en_GB">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:image" content="{SITE}/assets/share/card-1200x630.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Higgsfield experiments (unofficial)">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{SITE}/assets/share/card-1200x630.jpg">
<link rel="canonical" href="{url}">
<link rel="stylesheet" href="/assets/portfolio/lab.css">
<style>
{family_css}
</style>
</head>'''

def top(page):
    cur = lambda p: ' aria-current="page"' if p == page else ''
    return f'''<a class="skip" href="#main">Skip to content</a>
{family_html}
<header class="top wrap">
  <a class="name" href="/"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="22" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3 11h26" stroke="currentColor" stroke-width="2.2"/><circle cx="16" cy="19" r="3" fill="#43C2B1"/><path d="M16 22v3" stroke="#43C2B1" stroke-width="2.2"/></svg>Higgsfield experiments (unofficial)</a>
  <nav class="own" aria-label="This site">
    <a href="/"{cur('home')}>Best of</a>
    <a href="/day/"{cur('day')}>By day</a>
    <a href="/work/"{cur('work')}>Everything</a>
    <a href="/experiments/2026-11-28-first-evaluation/">First evaluation</a>
    <a href="/start/">Start here</a>
  </nav>
</header>'''

FORM = '''<div class="label"><span>{label}</span></div>
<form class="fb" id="{fid}" novalidate>
  <label for="{fid}-text" class="sr">{label}</label>
  <textarea id="{fid}-text" name="text" rows="3" maxlength="2000" placeholder="{ph}"></textarea>
  <div class="fbrow">
    <label class="field" for="{fid}-rating">Rating <select id="{fid}-rating" name="rating"><option value="">None</option><option value="5">5, great</option><option value="4">4</option><option value="3">3</option><option value="2">2</option><option value="1">1, poor</option></select></label>
    <label class="field" for="{fid}-name">Name <input id="{fid}-name" name="name" type="text" maxlength="80" placeholder="optional"></label>
    <button class="btn" type="submit">Send feedback</button>
  </div>
  <p class="fb-status" role="status"></p>
  <p class="fb-note">Encrypted in your browser and sent to a private <a href="/data/feedback.json">append lane</a>: only the site&rsquo;s agent can read it. A person reviews each message before any of it is shown here, with contact details removed and no name unless you agree. Please do not include anyone&rsquo;s private details. No cookies.</p>
</form>'''

SHEET = '''<dialog class="sheet" id="sheet" aria-labelledby="sTitle">
  <div class="media" id="sMedia"><button class="btn ghost close" id="sClose" type="button">Close</button></div>
  <div class="info">
    <div>
      <div class="mark" id="sKind"></div>
      <h2 id="sTitle">Piece</h2>
      <p class="verdict" id="sVerdict"></p>
      <div class="label"><span>Prompt</span><button type="button" id="sCopy">Copy</button></div>
      <pre class="prompt" id="sPrompt"></pre>
      <div id="sHowBox"><div class="label"><span>How it was made</span></div><p id="sHow"></p></div>
      <div class="label"><span>Feedback</span></div>
      <ul class="fblist" id="sFeedback"></ul>
      <p class="kindtag" id="sFeedbackNone">No feedback yet.</p>
      ''' + FORM.format(label='Your feedback on this piece', fid='sForm', ph='What works, what does not, what to try next') + '''
    </div>
    <div>
      <dl class="facts" id="sFacts"></dl>
      <div class="label"><span>Built from</span></div>
      <div class="chain" id="sInputs"></div>
      <p><a id="sDay" href="/day/">More from this day</a></p>
    </div>
  </div>
</dialog>'''

FOOT = '''<footer class="site"><div class="wrap">
<nav class="site-links" aria-label="About this site">
  <a href="/start/">Start here</a>
  <a href="/agents/">Use with your AI</a>
  <a href="/admin/">How this site was made</a>
  <a href="/policy/">How this site is governed</a>
</nav>
Unofficial: not made or endorsed by Higgsfield. A sovereign website, made with the <a href="https://sovereignwebsite.org/">open pattern</a>. Source: <a href="https://github.com/SovereignWebsite/Site__Platform__Higgsfield">github.com/SovereignWebsite/Site__Platform__Higgsfield</a>.
</div></footer>
<script src="/assets/portfolio/lab.js" defer></script>
</body>
</html>
'''
STATS = '''<div class="stats" id="stats" aria-live="polite">
      <div class="stat"><b>&hellip;</b><span>pieces</span></div><div class="stat"><b>&hellip;</b><span>days</span></div>
      <div class="stat"><b>&hellip;</b><span>models</span></div><div class="stat money"><b>&hellip;</b><span>credits spent</span></div>
    </div>
    <p class="status" id="status">Opening the vault: deriving file ids, fetching ciphertext, decrypting in your browser.</p>
    <noscript><p class="status">This portfolio decrypts its media in your browser, so it needs JavaScript. Without it, the record is in <a href="/data/spend.json">the spend log</a> and <a href="/experiments/2026-11-28-first-evaluation/">the first evaluation</a>.</p></noscript>'''

HOME = f'''<main id="main">
  <div class="wrap hero">
    <div class="mark">Sovereign Websites &middot; AI media lab &middot; the best of</div>
    <h1>The best of what we have made with <em>Higgsfield</em></h1>
    <p class="lede">An experiment, in the open: agents generate images, films, voices and music for Sovereign Websites, judge every piece and record its prompt, model and cost. This page is the best of it. Every day of work has its own page, and everything is in the archive.</p>
    {STATS}
  </div>
  <div class="wrap feature">
    <div class="screen" id="fScreen"><div class="loading">Decrypting the featured film: 7 MB in three parts, a few seconds</div></div>
    <div>
      <div class="mark">Featured</div>
      <h2 id="fTitle">The 21-second promo</h2>
      <p id="fText"></p>
      <div class="mark">Made from</div>
      <div class="chain" id="fChain"></div>
      <button class="btn" id="fOpen" type="button">How it was made</button>
    </div>
  </div>
  <section class="band" aria-labelledby="bestHead"><div class="wrap">
    <div class="head"><div><h2 id="bestHead">Best of</h2><p>Our picks, across every day. Open one to see exactly how it was made, and tell us what you think.</p></div><a class="btn ghost" href="/work/">See everything</a></div>
    <div id="best"></div>
  </div></section>
  <section class="band" aria-labelledby="daysHead"><div class="wrap">
    <div class="head"><div><h2 id="daysHead">Day by day</h2><p>Each day of work, newest first, with the efforts it held. Each one matches a YYYY/MM/DD/ folder in the vault.</p></div></div>
    <div class="days" id="days"></div>
  </div></section>
  <section class="band" id="scoreboard" aria-labelledby="scoreHead"><div class="wrap">
    <div class="head"><div><h2 id="scoreHead">Scoreboard</h2><p>Every model we have used, ranked by our rating, then by cost. Credits are Higgsfield credits from its own price quotes.</p></div></div>
    <div class="tablebox"><table>
      <thead><tr><th scope="col">Model</th><th scope="col" class="n">Pieces</th><th scope="col" class="n">Rating</th><th scope="col" class="n">Credits per piece</th><th scope="col" class="n">Total</th></tr></thead>
      <tbody id="scoreBody"><tr><td colspan="5">Reading the vault&hellip;</td></tr></tbody>
    </table></div>
  </div></section>
  <section class="band" aria-labelledby="notesHead"><div class="wrap cols">
    <div>
      <h2 id="notesHead">What it costs</h2>
      <div class="tablebox"><table>
        <thead><tr><th scope="col">Output</th><th scope="col">Model</th><th scope="col" class="n">Credits</th></tr></thead>
        <tbody id="costBody"></tbody>
      </table></div>
      <p class="status">Every credit is also logged by hand in <a href="/data/spend.json">data/spend.json</a>.</p>
    </div>
    <div>
      <h2>What we learnt</h2>
      <ul class="notes" id="learnt"></ul>
      <h2 class="gap">House rules</h2>
      <ul class="notes" id="rules"></ul>
    </div>
    <div>
      <h2>Open the vault yourself</h2>
      <div class="keybox">
        The media lives only in an encrypted sgit vault, never in Git. This is its public read key: it opens everything and can change nothing.
        <code>sgit_public_read_85892e1a11587c875a9e046e4a39176e718a4761404bdc60371b12ff995ec5ef:556k0zqh</code>
        <a class="btn ghost" href="https://dev.vault.sgraph.ai/#sgit_public_read_85892e1a11587c875a9e046e4a39176e718a4761404bdc60371b12ff995ec5ef%3A556k0zqh">Open it in the vault viewer</a>
        <p>Or read <a href="/data/lab-vault.json">data/lab-vault.json</a> for the server, the clone command and the folder layout.</p>
      </div>
    </div>
  </div></section>
</main>'''

DAY = f'''<main id="main">
  <div class="wrap hero">
    <div class="mark" id="dayDate">A day of work</div>
    <h1 id="dayTitle">Loading the day</h1>
    <p class="lede" id="daySummary"></p>
    {STATS}
    <div class="daynav" id="dayNav"></div>
  </div>
  <section class="band" aria-label="The efforts of this day"><div class="wrap">
    <div id="efforts"></div>
    <div class="keybox" id="retired" hidden><b>Taken off the site</b><ul class="notes" id="retiredList"></ul><p>Kept in the vault&rsquo;s history and counted in the credits.</p></div>
  </div></section>
  <section class="band" aria-labelledby="dfHead"><div class="wrap narrow">
    <h2 id="dfHead">Feedback on this day</h2>
    <p class="status">The whole day&rsquo;s files are in the vault folder <code id="dayFolder"></code>.</p>
    {FORM.format(label='Your feedback on this day', fid='dayFeedback', ph='What should we do more of, or stop, or try next?')}
  </div></section>
</main>'''

WORK = f'''<main id="main">
  <div class="wrap hero">
    <div class="mark">Sovereign Websites &middot; AI media lab &middot; everything</div>
    <h1>Everything we have made with <em>Higgsfield</em></h1>
    <p class="lede">Every piece from every day, with filters. Open any piece for its exact prompt, model, settings, what it was built from and what it cost.</p>
    {STATS}
  </div>
  <section class="band" id="work" aria-labelledby="workHead"><div class="wrap">
    <div class="head"><div><h2 id="workHead">The archive</h2><p>Newest first. Each day links to its own page.</p></div></div>
    <div class="controls">
      <div class="chips" id="chips" role="group" aria-label="Filter by type"></div>
      <label class="field" for="fModel">Model <select id="fModel"></select></label>
      <label class="field" for="fSort">Sort <select id="fSort"><option value="date">By date</option><option value="rating">Highest rated</option><option value="cheap">Cheapest</option><option value="dear">Most expensive</option></select></label>
      <label class="field" for="fSearch">Search <input id="fSearch" type="search" placeholder="Prompt, title, model"></label>
      <span class="count" id="count" aria-live="polite"></span>
    </div>
    <div id="timeline"></div>
  </div></section>
  <section class="band" aria-labelledby="scoreHead"><div class="wrap">
    <div class="head"><div><h2 id="scoreHead">Scoreboard</h2><p>Every model, ranked by our rating, then by cost.</p></div></div>
    <div class="tablebox"><table>
      <thead><tr><th scope="col">Model</th><th scope="col" class="n">Pieces</th><th scope="col" class="n">Rating</th><th scope="col" class="n">Credits per piece</th><th scope="col" class="n">Total</th></tr></thead>
      <tbody id="scoreBody"><tr><td colspan="5">Reading the vault&hellip;</td></tr></tbody>
    </table></div>
  </div></section>
</main>'''

PAGES = [
 ('site/index.html', 'home', 'Higgsfield experiments (unofficial)', 'The best of what agents have made with Higgsfield for Sovereign Websites: films, images, voices and music, each with its prompt, model and credit cost, read live from a public vault. Unofficial: not made or endorsed by Higgsfield.', '/', HOME),
 ('site/day/index.html', 'day', 'By day | Higgsfield experiments (unofficial)', 'One day of AI media experiments for Sovereign Websites, effort by effort: every piece, prompt, model and credit, read live from a public vault.', '/day/', DAY),
 ('site/work/index.html', 'work', 'Everything | Higgsfield experiments (unofficial)', 'Every image, film, voice and song made with Higgsfield for Sovereign Websites, with filters by type, model and date, read live from a public vault.', '/work/', WORK),
]
for path, page, title, desc, url, body in PAGES:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    html = head(title, desc, url) + f'\n<body data-page="{page}">\n' + top(page) + '\n' + body + '\n' + SHEET + '\n' + FOOT
    open(path, 'w').write(html)
    print('wrote', path)
