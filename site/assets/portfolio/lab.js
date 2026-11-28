// The portfolio: everything made with Higgsfield for Sovereign Websites, read live from a public sgit vault.
// The vault's read key is published in /data/lab-vault.json. The server only sees ciphertext; this script
// decrypts in the browser with WebCrypto (AES-256-GCM), the read path of sgit-ai 0.27.0 (branch index, ref,
// commit, trees), ported from /assets/vault/reader.js. Media over 4 MB is stored as numbered parts and joined here.
// Vault layout: YYYY/MM/DD/<piece>/{item.json, media, poster.jpg, index.json}; content.json is the flat list.
// No third-party code. Written by higgsfield-portfolio.b, 28 Nov 2026.
(() => {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const MAGIC = [0, 0x73, 0x67, 0x7a, 0x31];
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };

  // ---- vault reader -------------------------------------------------------------------------------------------
  async function inflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function decrypt(key, data) {
    const gcm = (iv, ct) => crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct).then((b) => new Uint8Array(b));
    if (data.length > 17 && MAGIC.every((v, i) => data[i] === v)) {
      try { return await inflate(await gcm(data.subarray(5, 17), data.subarray(17))); } catch { /* a v1 blob */ }
    }
    return gcm(data.subarray(0, 12), data.subarray(12));
  }
  async function openVault(cfg) {
    const [h, vid] = cfg.read_key.replace(/^sgit_public_read_/, '').split(':');
    const raw = hex(h);
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const mac = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const fileId = async (domain) => [...new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(domain)))]
      .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
    const get = async (path) => {
      const r = await fetch(`${cfg.server}/api/vault/read/${vid}/${encodeURIComponent(path)}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return decrypt(aes, new Uint8Array(await r.arrayBuffer()));
    };
    const json = async (path) => JSON.parse(dec.decode(await get(path)));
    const meta = async (s) => dec.decode(await decrypt(aes, b64(s)));
    const index = await json(`bare/indexes/idx-pid-muw-${await fileId(`sg-vault-v1:file-id:branch-index:${vid}`)}`);
    const named = index.branches.find((b) => b.branch_type === 'named');
    const ref = await json(`bare/refs/${named.head_ref_id}`);
    const commit = await json(`bare/data/${ref.commit_id}`);
    const files = new Map();
    const walk = async (treeId, prefix) => {
      const entries = (await json(`bare/data/${treeId}`)).entries;
      await Promise.all(entries.map(async (e) => {
        const name = prefix + await meta(e.name_enc);
        if (e.tree_id) await walk(e.tree_id, name + '/'); else files.set(name, e.blob_id);
      }));
    };
    await walk(commit.tree_id, '');
    const bytes = (path) => { const b = files.get(path); if (!b) throw new Error(`${path} is not in the vault`); return get(`bare/data/${b}`); };
    return { commit: ref.commit_id, files, bytes, text: async (p) => dec.decode(await bytes(p)), json: async (p) => JSON.parse(dec.decode(await bytes(p))) };
  }

  // ---- helpers ------------------------------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs, text) => { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  const cr = (n) => `${(Math.round(n * 100) / 100).toLocaleString('en-GB')} cr`;
  const stars = (n) => '●'.repeat(n) + '○'.repeat(5 - n);
  const longDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const urls = new Map();
  let vault, data, byId = new Map();
  function mediaUrl(path, parts) {
    if (urls.has(path)) return urls.get(path);
    const ext = (path.split('.').pop() || '').toLowerCase();
    const list = parts && parts.length ? parts : [path];
    const p = Promise.all(list.map((x) => vault.bytes(x))).then((chunks) => URL.createObjectURL(new Blob(chunks, { type: MIME[ext] || 'application/octet-stream' })));
    p.catch(() => urls.delete(path)); urls.set(path, p); return p;
  }
  // Posters load as tiles come into view, a few at a time.
  const queue = []; let active = 0;
  const pump = () => { while (active < 4 && queue.length) { const job = queue.shift(); active++; job().finally(() => { active--; pump(); }); } };
  const seen = new IntersectionObserver((xs) => xs.forEach((x) => { if (x.isIntersecting) { seen.unobserve(x.target); x.target._load(); } }), { rootMargin: '400px' });
  function lazyImg(img, path) { img._load = () => { queue.push(() => mediaUrl(path).then((u) => { img.src = u; }).catch(() => { img.alt += ' (could not load)'; })); pump(); }; seen.observe(img); }
  function wave() {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 100 40'); s.setAttribute('class', 'wave'); s.setAttribute('aria-hidden', 'true');
    let d = ''; for (let i = 0; i < 50; i++) { const h = 4 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 30; d += `M${i * 2 + 1} ${20 - h / 2}v${h}`; }
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.2'); p.setAttribute('fill', 'none'); s.appendChild(p); return s;
  }

  // ---- views --------------------------------------------------------------------------------------------------
  const state = { group: 'all', model: '', sort: 'date', q: '' };
  const visible = () => data.items.filter((i) => !i.hidden);
  const counted = () => visible().filter((i) => !i.derived);
  const modelName = (i) => (i.model_label || i.model || '').split(' · ')[0];

  function renderStats() {
    const items = visible(), days = new Set(items.map((i) => i.date)), models = new Set(counted().map(modelName));
    const spent = counted().reduce((s, i) => s + (i.credits || 0), 0) + (data.retired || []).reduce((s, r) => s + (r.credits || 0), 0);
    const vals = [[items.length, 'pieces made'], [days.size, days.size === 1 ? 'day of work' : 'days of work'], [models.size, 'models tried'], [cr(spent), 'credits spent']];
    const box = $('stats'); box.replaceChildren();
    vals.forEach(([v, l], n) => { const d = el('div', { class: 'stat' + (n === 3 ? ' money' : '') }); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, l)); box.appendChild(d); });
    $('status').textContent = `Read live from vault ${data._vault} (commit ${vault.commit.replace("obj-cas-imm-", "")}), decrypted in your browser.`;
  }

  function renderFeature() {
    const f = byId.get(data.featured); if (!f) return;
    $('fTitle').textContent = f.title; $('fText').textContent = f.verdict;
    const chain = $('fChain'); chain.replaceChildren();
    (f.inputs || []).forEach((id) => {
      const it = byId.get(id); if (!it) return;
      const b = el('button', { type: 'button' }); const img = el('img', { alt: '' });
      if (it.poster) lazyImg(img, it.poster); b.appendChild(img); b.appendChild(document.createTextNode(it.title));
      b.addEventListener('click', () => openSheet(id)); chain.appendChild(b);
    });
    $('fOpen').addEventListener('click', () => openSheet(f.id));
    const screen = $('fScreen');
    mediaUrl(f.file, f.parts).then((u) => {
      const v = el('video', { controls: '', playsinline: '', preload: 'metadata', 'aria-label': f.title });
      if (f.poster) mediaUrl(f.poster).then((p) => { v.poster = p; });
      v.src = u; screen.replaceChildren(v);
    }).catch((e) => { screen.querySelector('.loading').textContent = `Could not load the film (${e.message}).`; });
  }

  function renderScoreboard() {
    const rows = new Map();
    counted().forEach((i) => {
      const m = modelName(i); const r = rows.get(m) || { model: m, n: 0, credits: 0, rating: 0, kinds: new Set() };
      r.n++; r.credits += i.credits || 0; r.rating += i.rating || 0; r.kinds.add(i.kind); rows.set(m, r);
    });
    const list = [...rows.values()].sort((a, b) => b.rating / b.n - a.rating / a.n || a.credits / a.n - b.credits / b.n);
    const max = Math.max(...list.map((r) => r.credits / r.n));
    const tb = $('scoreBody'); tb.replaceChildren();
    list.forEach((r) => {
      const tr = el('tr'); const avg = r.credits / r.n;
      const name = el('td'); name.appendChild(el('div', null, r.model)); name.appendChild(el('span', { class: 'kindtag' }, [...r.kinds].join(', ')));
      tr.appendChild(name); tr.appendChild(el('td', { class: 'n' }, String(r.n)));
      const rt = el('td', { class: 'n' }); rt.appendChild(el('span', { class: 'stars', title: `${(r.rating / r.n).toFixed(1)} of 5` }, stars(Math.round(r.rating / r.n)))); tr.appendChild(rt);
      const c = el('td', { class: 'n' }); const bar = el('span', { class: 'bar' }); bar.style.width = `${Math.max(4, 60 * avg / max)}px`; c.appendChild(bar); c.appendChild(document.createTextNode(cr(avg))); tr.appendChild(c);
      tr.appendChild(el('td', { class: 'n' }, cr(r.credits))); tb.appendChild(tr);
    });
  }

  function renderControls() {
    const chips = $('chips'); chips.replaceChildren();
    data.groups.forEach((g) => {
      const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.group === g.id) }, g.label);
      b.addEventListener('click', () => { state.group = g.id; renderControls(); renderTimeline(); }); chips.appendChild(b);
    });
    const sel = $('fModel'); if (!sel.options.length) {
      sel.appendChild(el('option', { value: '' }, 'All models'));
      [...new Set(visible().map(modelName))].sort().forEach((m) => sel.appendChild(el('option', { value: m }, m)));
    }
  }

  function card(i) {
    const b = el('button', { type: 'button', class: 'card', 'aria-label': `${i.title}, ${i.kind_label || i.kind}, ${cr(i.credits)}` });
    const t = el('div', { class: 'thumb' }); t.appendChild(el('span', { class: 'badge' }, i.kind_label || i.kind));
    if (i.poster) { const img = el('img', { alt: '' }); lazyImg(img, i.poster); t.insertBefore(img, t.firstChild); } else t.insertBefore(wave(), t.firstChild);
    if (i.media_kind === 'video' || i.media_kind === 'audio') t.appendChild(el('span', { class: 'play', 'aria-hidden': 'true' }));
    b.appendChild(t);
    const body = el('div', { class: 'body' }); body.appendChild(el('h4', null, i.title)); body.appendChild(el('div', { class: 'model' }, i.model_label || i.model));
    const row = el('div', { class: 'row' }); row.appendChild(el('span', { class: 'cost' }, i.derived ? `${cr(i.credits)} of inputs` : cr(i.credits))); row.appendChild(el('span', { class: 'stars', 'aria-hidden': 'true' }, stars(i.rating || 0)));
    body.appendChild(row); b.appendChild(body);
    b.addEventListener('click', () => openSheet(i.id)); return b;
  }

  function renderTimeline() {
    const q = state.q.trim().toLowerCase();
    let items = visible().filter((i) => (state.group === 'all' || i.group === state.group) && (!state.model || modelName(i) === state.model)
      && (!q || [i.title, i.prompt, i.model, i.verdict].join(' ').toLowerCase().includes(q)));
    const sorters = { date: (a, b) => b.date.localeCompare(a.date) || data._order.get(a.id) - data._order.get(b.id), rating: (a, b) => (b.rating || 0) - (a.rating || 0), cheap: (a, b) => (a.credits || 0) - (b.credits || 0), dear: (a, b) => (b.credits || 0) - (a.credits || 0) };
    items.sort(sorters[state.sort]);
    $('count').textContent = `${items.length} of ${visible().length} pieces`;
    const box = $('timeline'); box.replaceChildren();
    if (!items.length) { box.appendChild(el('p', { class: 'empty' }, 'Nothing matches. Clear the search or pick another filter.')); return; }
    const groups = state.sort === 'date' ? [...new Set(items.map((i) => i.date))].map((d) => [d, items.filter((i) => i.date === d)]) : [[null, items]];
    groups.forEach(([d, list]) => {
      const sec = el('section', { class: 'day', 'aria-label': d ? longDate(d) : 'Results' });
      if (d) {
        sec.id = `d-${d}`;
        const h = el('div', { class: 'dayhead' }); h.appendChild(el('h3', null, longDate(d)));
        const spent = list.filter((i) => !i.derived).reduce((s, i) => s + (i.credits || 0), 0);
        h.appendChild(el('span', null, `${list.length} pieces · ${cr(spent)}`));
        const [y, m, dd] = d.split('-'); h.appendChild(el('a', { href: `${data._viewer}` }, `Folder ${y}/${m}/${dd}/ in the vault`));
        sec.appendChild(h);
      }
      const g = el('div', { class: 'grid' }); list.forEach((i) => g.appendChild(card(i))); sec.appendChild(g); box.appendChild(sec);
    });
  }

  function renderNotes() {
    const fill = (id, arr) => { const ul = $(id); ul.replaceChildren(); arr.forEach((t) => ul.appendChild(el('li', null, t))); };
    fill('learnt', data.learnt || []); fill('rules', data.rules || []);
    const tb = $('costBody'); tb.replaceChildren();
    (data.cost_guide || []).forEach(([what, model, c]) => { const tr = el('tr'); tr.appendChild(el('td', null, what)); tr.appendChild(el('td', null, model)); tr.appendChild(el('td', { class: 'n' }, c)); tb.appendChild(tr); });
  }

  // ---- the sheet ----------------------------------------------------------------------------------------------
  const sheet = $('sheet');
  function facts(dl, rows) { dl.replaceChildren(); rows.forEach(([k, v]) => { if (v == null || v === '') return; dl.appendChild(el('dt', null, k)); dl.appendChild(el('dd', null, String(v))); }); }
  function openSheet(id, fromHash) {
    const it = byId.get(id); if (!it) return;
    $('sKind').textContent = `${it.kind_label || it.kind} · ${longDate(it.date)}`;
    $('sTitle').textContent = it.title; $('sVerdict').textContent = it.verdict || '';
    $('sPrompt').textContent = it.prompt || '(no prompt)';
    $('sHow').textContent = it.how || ''; $('sHowBox').hidden = !it.how;
    facts($('sFacts'), [['Credits', it.derived ? `${cr(it.credits)} (sum of its inputs)` : cr(it.credits)], ['Our rating', `${it.rating || 0} of 5`], ['Model', it.model], ['Settings', it.settings], ['Output', it.output], ['Render time', it.render_time], ['Made', longDate(it.date)], ['Job id', it.job_id], ['In the vault', it.folder]]);
    const rel = $('sInputs'); rel.replaceChildren();
    (it.inputs || []).forEach((rid) => { const r = byId.get(rid); if (!r) return; const b = el('button', { type: 'button', class: 'chip' }, r.title); b.addEventListener('click', () => openSheet(rid)); rel.appendChild(b); });
    if (!rel.children.length) rel.appendChild(el('span', { class: 'kindtag' }, 'A text prompt only'));
    const media = $('sMedia'); [...media.children].forEach((c) => { if (c.id !== 'sClose') c.remove(); });
    const loading = el('div', { class: 'loading' }, 'Decrypting from the vault'); media.appendChild(loading);
    mediaUrl(it.file, it.parts).then((u) => {
      let m;
      if (it.media_kind === 'video') { m = el('video', { controls: '', playsinline: '', preload: 'metadata', 'aria-label': it.title }); if (it.poster) mediaUrl(it.poster).then((p) => { m.poster = p; }); }
      else if (it.media_kind === 'audio') m = el('audio', { controls: '', preload: 'metadata', 'aria-label': it.title });
      else m = el('img', { alt: it.title });
      m.src = u; loading.remove(); media.appendChild(m);
    }).catch((e) => { loading.textContent = `Could not load this file (${e.message}).`; });
    if (!sheet.open) sheet.showModal();
    if (!fromHash && location.hash !== `#p-${id}`) history.replaceState(null, '', `#p-${id}`);
  }
  function closeSheet() { sheet.querySelectorAll('video,audio').forEach((m) => m.pause()); if (sheet.open) sheet.close(); }
  sheet.addEventListener('close', () => { sheet.querySelectorAll('video,audio').forEach((m) => m.pause()); if (location.hash.startsWith('#p-')) history.replaceState(null, '', location.pathname); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
  $('sClose').addEventListener('click', closeSheet);
  $('sCopy').addEventListener('click', async () => {
    const t = $('sPrompt').textContent; const b = $('sCopy');
    try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch { const r = document.createRange(); r.selectNodeContents($('sPrompt')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1600);
  });
  const fromHash = () => { const m = location.hash.match(/^#p-(.+)$/); if (m && byId.has(m[1])) openSheet(m[1], true); };
  window.addEventListener('hashchange', fromHash);

  $('fModel').addEventListener('change', (e) => { state.model = e.target.value; renderTimeline(); });
  $('fSort').addEventListener('change', (e) => { state.sort = e.target.value; renderTimeline(); });
  $('fSearch').addEventListener('input', (e) => { state.q = e.target.value; renderTimeline(); });

  // ---- boot ---------------------------------------------------------------------------------------------------
  (async () => {
    try {
      const cfg = await (await fetch('/data/lab-vault.json')).json();
      vault = await openVault(cfg);
      data = await vault.json('content.json');
      data._vault = cfg.vault_id; data._viewer = cfg.open_in_vault_viewer;
      data._order = new Map(data.items.map((i, n) => [i.id, n]));
      data.items.forEach((i) => byId.set(i.id, i));
      renderStats(); renderFeature(); renderScoreboard(); renderControls(); renderTimeline(); renderNotes(); fromHash();
      document.documentElement.dataset.ready = 'true';
    } catch (e) {
      $('status').textContent = `Could not open the vault (${e.message}). Reload to try again.`;
      document.documentElement.dataset.ready = 'error';
    }
  })();
})();
