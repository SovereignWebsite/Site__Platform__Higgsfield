// The portfolio: everything made with Higgsfield for Sovereign Websites, read live from a public sgit vault.
// One script for three pages, picked by <body data-page>: "home" (best of, and the days), "day" (one day's
// efforts in full, /day/#YYYY-MM-DD) and "work" (the whole archive with filters).
// Media: the vault's read key is in /data/lab-vault.json. The server only sees ciphertext; this script decrypts
// in the browser with WebCrypto (AES-256-GCM), the read path of sgit-ai 0.27.0 (branch index, ref, commit,
// trees), ported from /assets/vault/reader.js. Media over 4 MB is stored as numbered parts and joined here.
// Feedback: /data/feedback.json holds a write-only append token and a public key. A message is encrypted here
// (RSA-OAEP SHA-256 wrapping AES-256-GCM, the v2 envelope sgit pki decrypt reads) and posted to the lane.
// No third-party code, no cookies. Written by higgsfield-portfolio.b, 28 Nov 2026.
(() => {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64e = (u8) => { let s = ''; const b = new Uint8Array(u8); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const MAGIC = [0, 0x73, 0x67, 0x7a, 0x31];
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
  const PAGE = document.body.dataset.page || 'home';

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
    const meta = async (s) => dec.decode(await decrypt(aes, b64d(s)));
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
    return { commit: ref.commit_id, bytes, json: async (p) => JSON.parse(dec.decode(await bytes(p))) };
  }

  // ---- feedback lane ------------------------------------------------------------------------------------------
  let fbCfg = null, fbKey = null;
  const SESSION = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function feedbackKey() {
    if (fbKey) return fbKey;
    fbCfg = fbCfg || await (await fetch('/data/feedback.json')).json();
    const der = b64d(fbCfg.public_key_pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
    fbKey = await crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    return fbKey;
  }
  function underLimit() {
    try {
      const now = Date.now(), hour = 3600e3, list = JSON.parse(localStorage.getItem('fb-sent') || '[]').filter((t) => now - t < hour);
      if (list.length >= ((fbCfg && fbCfg.limits && fbCfg.limits.per_hour) || 10)) return false;
      list.push(now); localStorage.setItem('fb-sent', JSON.stringify(list)); return true;
    } catch { return true; }
  }
  async function sendFeedback(message) {
    const pub = await feedbackKey();
    const aesKey = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await crypto.subtle.importKey('raw', aesKey, 'AES-GCM', false, ['encrypt']);
    const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(message)));
    const w = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pub, aesKey);
    const envelope = btoa(JSON.stringify({ v: 2, w: b64e(w), i: b64e(iv), c: b64e(c) }));
    const r = await fetch(fbCfg.server + fbCfg.write_route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ append_token: fbCfg.append_token, payload: btoa(envelope) }) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  }
  // A form with: textarea[name=text], select[name=rating], input[name=name], a .fb-status line. ctx() says what it is about.
  function wireFeedback(form, ctx) {
    if (!form || form._wired) return; form._wired = true;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = form.querySelector('.fb-status'), btn = form.querySelector('button[type=submit]');
      const text = form.elements.text.value.trim();
      if (!text) { status.textContent = 'Write something first.'; form.elements.text.focus(); return; }
      if (!underLimit()) { status.textContent = 'That is the limit for this hour from this browser. Please try again later.'; return; }
      btn.disabled = true; status.textContent = 'Encrypting and sending…';
      const max = (fbCfg && fbCfg.limits && fbCfg.limits.max_chars) || 2000;
      const msg = Object.assign({ v: 1, kind: 'feedback', text: text.slice(0, max), rating: form.elements.rating ? Number(form.elements.rating.value) || null : null,
        name: (form.elements.name && form.elements.name.value.trim().slice(0, 80)) || null, page: location.pathname + location.hash, sent_at: new Date().toISOString(), session: SESSION }, ctx());
      try { await sendFeedback(msg); form.reset(); status.textContent = 'Sent, thank you. It is encrypted, and only the site’s agent can read it. A person reviews it before anything is shown here.'; }
      catch (err) { status.textContent = `Could not send it (${err.message}). Please try again.`; }
      finally { btn.disabled = false; }
    });
  }

  // ---- helpers ------------------------------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs, text) => { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  const cr = (n) => `${(Math.round(n * 100) / 100).toLocaleString('en-GB')} cr`;
  const stars = (n) => '●'.repeat(n) + '○'.repeat(5 - n);
  const longDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const urls = new Map();
  let vault, data, byId = new Map();
  function mediaUrl(path, parts) {
    if (urls.has(path)) return urls.get(path);
    const ext = (path.split('.').pop() || '').toLowerCase();
    const list = parts && parts.length ? parts : [path];
    const p = Promise.all(list.map((x) => vault.bytes(x))).then((chunks) => URL.createObjectURL(new Blob(chunks, { type: MIME[ext] || 'application/octet-stream' })));
    p.catch(() => urls.delete(path)); urls.set(path, p); return p;
  }
  const queue = []; let active = 0;
  const pump = () => { while (active < 4 && queue.length) { const job = queue.shift(); active++; job().finally(() => { active--; pump(); }); } };
  const seen = new IntersectionObserver((xs) => xs.forEach((x) => { if (x.isIntersecting) { seen.unobserve(x.target); x.target._load(); } }), { rootMargin: '400px' });
  function lazyImg(img, path) { img._load = () => { queue.push(() => mediaUrl(path).then((u) => { img.src = u; }).catch(() => { img.alt += ' (could not load)'; })); pump(); }; seen.observe(img); }
  function wave() {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 100 40'); s.setAttribute('class', 'wave'); s.setAttribute('aria-hidden', 'true');
    let d = ''; for (let i = 0; i < 50; i++) { const h = 4 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 30; d += `M${i * 2 + 1} ${20 - h / 2}v${h}`; }
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.2'); p.setAttribute('fill', 'none'); s.appendChild(p); return s;
  }
  const visible = () => data.items.filter((i) => !i.hidden);
  const counted = (list) => (list || visible()).filter((i) => !i.derived);
  const modelName = (i) => (i.model_label || i.model || '').split(' · ')[0];
  const sumCr = (list) => counted(list).reduce((s, i) => s + (i.credits || 0), 0);
  const retiredOn = (d) => (data.retired || []).filter((r) => !d || r.date === d).reduce((s, r) => s + (r.credits || 0), 0);
  const days = () => [...new Set(visible().map((i) => i.date))].sort().reverse();
  const dayLink = (d) => `/day/#${d}`;

  function statBox(box, vals) {
    if (!box) return; box.replaceChildren();
    vals.forEach(([v, l, money]) => { const d = el('div', { class: 'stat' + (money ? ' money' : '') }); d.appendChild(el('b', null, String(v))); d.appendChild(el('span', null, l)); box.appendChild(d); });
  }
  function setStatus() { const s = $('status'); if (s) s.textContent = `Read live from vault ${data._vault} (commit ${vault.commit.replace('obj-cas-imm-', '')}), decrypted in your browser.`; }

  // Only one tile plays at a time.
  function pauseOthers(except) { document.querySelectorAll('.thumb video, .thumb audio').forEach((m) => { if (m !== except) m.pause(); }); }
  // A video or audio tile plays in place: the poster is swapped for a player decrypted from the vault.
  function playInTile(i, t, btn) {
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    const note = el('span', { class: 'tilenote' }, i.parts && i.parts.length ? `Decrypting ${i.parts.length} parts…` : 'Decrypting…'); t.appendChild(note);
    mediaUrl(i.file, i.parts).then((u) => {
      const audio = i.media_kind === 'audio';
      const m = el(audio ? 'audio' : 'video', { controls: '', playsinline: '', preload: 'auto', 'aria-label': i.title });
      m.src = u; m.addEventListener('play', () => pauseOthers(m));
      if (audio) { t.classList.add('audioplay'); t.appendChild(m); } else t.replaceChildren(m);
      t.classList.add('playing'); note.remove(); btn.remove();
      const p = m.play(); if (p && p.catch) p.catch(() => {});
    }).catch((e) => { note.textContent = `Could not load (${e.message})`; btn.disabled = false; btn.removeAttribute('aria-busy'); });
  }
  function card(i, big) {
    const b = el('div', { class: 'card' + (big ? ' big' : '') });
    const t = el('div', { class: 'thumb' }); t.appendChild(el('span', { class: 'badge' }, i.kind_label || i.kind));
    if (i.poster) { const img = el('img', { alt: '' }); lazyImg(img, i.poster); t.insertBefore(img, t.firstChild); } else t.insertBefore(wave(), t.firstChild);
    const playable = i.media_kind === 'video' || i.media_kind === 'audio';
    const tb = el('button', { type: 'button', class: 'thumbbtn', 'aria-label': playable ? `Play ${i.title} here` : `Open ${i.title}` });
    if (playable) { tb.appendChild(el('span', { class: 'play', 'aria-hidden': 'true' })); tb.addEventListener('click', () => playInTile(i, t, tb)); }
    else tb.addEventListener('click', () => openSheet(i.id));
    t.appendChild(tb); b.appendChild(t);
    const body = el('button', { type: 'button', class: 'body', 'aria-label': `${i.title}: how it was made, ${cr(i.credits)}` }); body.appendChild(el('h4', null, i.title)); body.appendChild(el('div', { class: 'model' }, `${i.model_label || i.model} · ${shortDate(i.date)}`));
    const row = el('div', { class: 'row' }); row.appendChild(el('span', { class: 'cost' }, i.derived ? `${cr(i.credits)} of inputs` : cr(i.credits)));
    const right = el('span', { class: 'right' }); if ((i.feedback || []).length) right.appendChild(el('span', { class: 'fbcount', title: 'Feedback' }, `${i.feedback.length} note${i.feedback.length > 1 ? 's' : ''}`));
    right.appendChild(el('span', { class: 'stars', 'aria-hidden': 'true' }, stars(i.rating || 0))); row.appendChild(right);
    body.appendChild(row); b.appendChild(body);
    body.addEventListener('click', () => { pauseOthers(null); openSheet(i.id); }); return b;
  }
  const grid = (list, big) => { const g = el('div', { class: 'grid' + (big ? ' best' : '') }); list.forEach((i) => g.appendChild(card(i, big))); return g; };

  function renderFeature() {
    const f = byId.get(data.featured); const screen = $('fScreen'); if (!f || !screen) return;
    $('fTitle').textContent = f.title; $('fText').textContent = f.verdict;
    const chain = $('fChain'); chain.replaceChildren();
    (f.inputs || []).forEach((id) => {
      const it = byId.get(id); if (!it) return;
      const b = el('button', { type: 'button' }); const img = el('img', { alt: '' });
      if (it.poster) lazyImg(img, it.poster); b.appendChild(img); b.appendChild(document.createTextNode(it.title));
      b.addEventListener('click', () => openSheet(id)); chain.appendChild(b);
    });
    $('fOpen').addEventListener('click', () => openSheet(f.id));
    mediaUrl(f.file, f.parts).then((u) => {
      const v = el('video', { controls: '', playsinline: '', preload: 'metadata', 'aria-label': f.title });
      if (f.poster) mediaUrl(f.poster).then((p) => { v.poster = p; });
      v.src = u; screen.replaceChildren(v);
    }).catch((e) => { screen.querySelector('.loading').textContent = `Could not load the film (${e.message}).`; });
  }

  function renderScoreboard() {
    const tb = $('scoreBody'); if (!tb) return;
    const rows = new Map();
    counted().forEach((i) => {
      const m = modelName(i); const r = rows.get(m) || { model: m, n: 0, credits: 0, rating: 0, kinds: new Set() };
      r.n++; r.credits += i.credits || 0; r.rating += i.rating || 0; r.kinds.add(i.kind); rows.set(m, r);
    });
    const list = [...rows.values()].sort((a, b) => b.rating / b.n - a.rating / a.n || a.credits / a.n - b.credits / b.n);
    const max = Math.max(...list.map((r) => r.credits / r.n));
    tb.replaceChildren();
    list.forEach((r) => {
      const tr = el('tr'); const avg = r.credits / r.n;
      const name = el('td'); name.appendChild(el('div', null, r.model)); name.appendChild(el('span', { class: 'kindtag' }, [...r.kinds].join(', ')));
      tr.appendChild(name); tr.appendChild(el('td', { class: 'n' }, String(r.n)));
      const rt = el('td', { class: 'n' }); rt.appendChild(el('span', { class: 'stars', title: `${(r.rating / r.n).toFixed(1)} of 5` }, stars(Math.round(r.rating / r.n)))); tr.appendChild(rt);
      const c = el('td', { class: 'n' }); const bar = el('span', { class: 'bar' }); bar.style.width = `${Math.max(4, 60 * avg / max)}px`; c.appendChild(bar); c.appendChild(document.createTextNode(cr(avg))); tr.appendChild(c);
      tr.appendChild(el('td', { class: 'n' }, cr(r.credits))); tb.appendChild(tr);
    });
  }

  function renderNotes() {
    const fill = (id, arr) => { const ul = $(id); if (!ul) return; ul.replaceChildren(); arr.forEach((t) => ul.appendChild(el('li', null, t))); };
    fill('learnt', data.learnt || []); fill('rules', data.rules || []);
    const tb = $('costBody'); if (!tb) return; tb.replaceChildren();
    (data.cost_guide || []).forEach(([what, model, c]) => { const tr = el('tr'); tr.appendChild(el('td', null, what)); tr.appendChild(el('td', null, model)); tr.appendChild(el('td', { class: 'n' }, c)); tb.appendChild(tr); });
  }

  // ---- home: best of, and the days -----------------------------------------------------------------------------
  function renderHome() {
    const all = visible();
    statBox($('stats'), [[all.length, 'pieces made'], [days().length, days().length === 1 ? 'day of work' : 'days of work'], [new Set(counted().map(modelName)).size, 'models tried'], [cr(sumCr() + retiredOn()), 'credits spent', true]]);
    const best = (data.best_of || []).map((id) => byId.get(id)).filter(Boolean);
    const bb = $('best'); if (bb) bb.replaceChildren(grid(best.length ? best : all.slice(0, 8), true));
    const list = $('days'); if (!list) return; list.replaceChildren();
    days().forEach((d) => {
      const items = all.filter((i) => i.date === d), info = (data.days || {})[d] || {}, efforts = (data.efforts || []).filter((e) => e.date === d);
      const a = el('a', { class: 'daycard', href: dayLink(d) });
      const strip = el('div', { class: 'strip' });
      items.filter((i) => i.poster).sort((x, y) => (y.rating || 0) - (x.rating || 0)).slice(0, 4).forEach((i) => { const img = el('img', { alt: '' }); lazyImg(img, i.poster); strip.appendChild(img); });
      a.appendChild(strip);
      const body = el('div', { class: 'body' });
      body.appendChild(el('div', { class: 'mark' }, longDate(d)));
      body.appendChild(el('h3', null, info.title || `${items.length} pieces`));
      if (info.summary) body.appendChild(el('p', null, info.summary));
      if (efforts.length) { const ul = el('ul', { class: 'efforts' }); efforts.forEach((e) => ul.appendChild(el('li', null, e.title))); body.appendChild(ul); }
      body.appendChild(el('div', { class: 'meta' }, `${items.length} pieces · ${efforts.length || 1} effort${efforts.length === 1 ? '' : 's'} · ${cr(sumCr(items) + retiredOn(d))}`));
      body.appendChild(el('span', { class: 'go' }, 'Open the day →'));
      a.appendChild(body); list.appendChild(a);
    });
  }

  // ---- day: one day's efforts in full ---------------------------------------------------------------------------
  function renderDay() {
    const ds = days(); let d = decodeURIComponent(location.hash.replace(/^#/, '').replace(/^p-.*$/, ''));
    if (!ds.includes(d)) d = ds[0];
    const items = visible().filter((i) => i.date === d), info = (data.days || {})[d] || {};
    document.title = `${shortDate(d)}: ${info.title || 'a day of work'} | Higgsfield experiments (unofficial)`;
    $('dayDate').textContent = longDate(d);
    $('dayTitle').textContent = info.title || `${items.length} pieces`;
    $('daySummary').textContent = info.summary || '';
    statBox($('stats'), [[items.length, 'pieces'], [(data.efforts || []).filter((e) => e.date === d).length || 1, 'efforts'], [new Set(counted(items).map(modelName)).size, 'models'], [cr(sumCr(items) + retiredOn(d)), 'credits spent', true]]);
    const [y, m, dd] = d.split('-'); $('dayFolder').textContent = `${y}/${m}/${dd}/`;
    const nav = $('dayNav'); nav.replaceChildren(); const n = ds.indexOf(d);
    if (n < ds.length - 1) nav.appendChild(el('a', { href: dayLink(ds[n + 1]) }, `← ${shortDate(ds[n + 1])}`));
    if (n > 0) nav.appendChild(el('a', { href: dayLink(ds[n - 1]) }, `${shortDate(ds[n - 1])} →`));
    const box = $('efforts'); box.replaceChildren();
    const efforts = (data.efforts || []).filter((e) => e.date === d);
    const groups = efforts.length ? efforts.map((e) => [e, items.filter((i) => i.round === e.round)]) : [[{ title: 'The work' }, items]];
    const placed = new Set(groups.flatMap(([, l]) => l.map((i) => i.id)));
    const rest = items.filter((i) => !placed.has(i.id)); if (rest.length) groups.push([{ title: 'More from this day' }, rest]);
    groups.forEach(([e, list], k) => {
      if (!list.length) return;
      const sec = el('section', { class: 'effort', 'aria-labelledby': `eff-${k}` });
      const h = el('div', { class: 'effhead' });
      h.appendChild(el('span', { class: 'mark' }, `Effort ${k + 1}${e.round ? ' · ' + e.round : ''}`));
      h.appendChild(el('h2', { id: `eff-${k}` }, e.title));
      if (e.summary) h.appendChild(el('p', null, e.summary));
      h.appendChild(el('div', { class: 'meta' }, `${list.length} pieces · ${cr(sumCr(list))}`));
      sec.appendChild(h); sec.appendChild(grid(list)); box.appendChild(sec);
    });
    const ret = (data.retired || []).filter((r) => r.date === d);
    const rb = $('retired'); if (rb) { rb.hidden = !ret.length; const ul = $('retiredList'); ul.replaceChildren(); ret.forEach((r) => ul.appendChild(el('li', null, `${r.what} ${cr(r.credits)}.`))); }
    wireFeedback($('dayFeedback'), () => ({ about: 'day', date: d }));
  }

  // ---- work: the whole archive -----------------------------------------------------------------------------------
  const state = { group: 'all', model: '', sort: 'date', q: '' };
  function renderControls() {
    const chips = $('chips'); if (!chips) return; chips.replaceChildren();
    data.groups.forEach((g) => {
      const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.group === g.id) }, g.label);
      b.addEventListener('click', () => { state.group = g.id; renderControls(); renderTimeline(); }); chips.appendChild(b);
    });
    const sel = $('fModel'); if (!sel.options.length) {
      sel.appendChild(el('option', { value: '' }, 'All models'));
      [...new Set(visible().map(modelName))].sort().forEach((m) => sel.appendChild(el('option', { value: m }, m)));
    }
  }
  function renderTimeline() {
    const box = $('timeline'); if (!box) return;
    const q = state.q.trim().toLowerCase();
    const items = visible().filter((i) => (state.group === 'all' || i.group === state.group) && (!state.model || modelName(i) === state.model)
      && (!q || [i.title, i.prompt, i.model, i.verdict].join(' ').toLowerCase().includes(q)));
    const sorters = { date: (a, b) => b.date.localeCompare(a.date) || data._order.get(a.id) - data._order.get(b.id), rating: (a, b) => (b.rating || 0) - (a.rating || 0), cheap: (a, b) => (a.credits || 0) - (b.credits || 0), dear: (a, b) => (b.credits || 0) - (a.credits || 0) };
    items.sort(sorters[state.sort]);
    $('count').textContent = `${items.length} of ${visible().length} pieces`;
    box.replaceChildren();
    if (!items.length) { box.appendChild(el('p', { class: 'empty' }, 'Nothing matches. Clear the search or pick another filter.')); return; }
    const groups = state.sort === 'date' ? [...new Set(items.map((i) => i.date))].map((d) => [d, items.filter((i) => i.date === d)]) : [[null, items]];
    groups.forEach(([d, list]) => {
      const sec = el('section', { class: 'day', 'aria-label': d ? longDate(d) : 'Results' });
      if (d) {
        const h = el('div', { class: 'dayhead' }); h.appendChild(el('h3', null, longDate(d)));
        h.appendChild(el('span', null, `${list.length} pieces · ${cr(sumCr(list))}`));
        h.appendChild(el('a', { href: dayLink(d) }, 'Open the day'));
        sec.appendChild(h);
      }
      sec.appendChild(grid(list)); box.appendChild(sec);
    });
  }
  function renderWork() {
    statBox($('stats'), [[visible().length, 'pieces made'], [days().length, days().length === 1 ? 'day of work' : 'days of work'], [new Set(counted().map(modelName)).size, 'models tried'], [cr(sumCr() + retiredOn()), 'credits spent', true]]);
    renderControls(); renderTimeline();
    $('fModel').addEventListener('change', (e) => { state.model = e.target.value; renderTimeline(); });
    $('fSort').addEventListener('change', (e) => { state.sort = e.target.value; renderTimeline(); });
    $('fSearch').addEventListener('input', (e) => { state.q = e.target.value; renderTimeline(); });
  }

  // ---- the sheet ------------------------------------------------------------------------------------------------
  const sheet = $('sheet'); let current = null;
  function facts(dl, rows) { dl.replaceChildren(); rows.forEach(([k, v]) => { if (v == null || v === '') return; dl.appendChild(el('dt', null, k)); dl.appendChild(el('dd', null, String(v))); }); }
  function openSheet(id, fromHash) {
    const it = byId.get(id); if (!it) return; current = it;
    $('sKind').textContent = `${it.kind_label || it.kind} · ${longDate(it.date)}`;
    $('sTitle').textContent = it.title; $('sVerdict').textContent = it.verdict || '';
    $('sPrompt').textContent = it.prompt || '(no prompt)';
    $('sHow').textContent = it.how || ''; $('sHowBox').hidden = !it.how;
    facts($('sFacts'), [['Credits', it.derived ? `${cr(it.credits)} (sum of its inputs)` : cr(it.credits)], ['Our rating', `${it.rating || 0} of 5`], ['Model', it.model], ['Settings', it.settings], ['Output', it.output], ['Render time', it.render_time], ['Made', longDate(it.date)], ['Job id', it.job_id], ['In the vault', it.folder]]);
    const dl = $('sDay'); if (dl) { dl.href = dayLink(it.date); dl.textContent = `More from ${shortDate(it.date)}`; }
    const rel = $('sInputs'); rel.replaceChildren();
    (it.inputs || []).forEach((rid) => { const r = byId.get(rid); if (!r) return; const b = el('button', { type: 'button', class: 'chip' }, r.title); b.addEventListener('click', () => openSheet(rid)); rel.appendChild(b); });
    if (!rel.children.length) rel.appendChild(el('span', { class: 'kindtag' }, 'A text prompt only'));
    const fl = $('sFeedback'); fl.replaceChildren();
    (it.feedback || []).forEach((f) => { const li = el('li'); li.appendChild(el('p', null, f.text)); li.appendChild(el('span', { class: 'kindtag' }, [f.name || 'Anonymous', f.rating ? `${f.rating} of 5` : null, f.sent_at ? shortDate(f.sent_at.slice(0, 10)) : null].filter(Boolean).join(' · '))); fl.appendChild(li); });
    $('sFeedbackNone').hidden = !!(it.feedback || []).length;
    const form = $('sForm'); form.reset(); form.querySelector('.fb-status').textContent = '';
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
    if (!fromHash && PAGE !== 'day' && location.hash !== `#p-${id}`) history.replaceState(null, '', `#p-${id}`);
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
  wireFeedback($('sForm'), () => ({ about: 'piece', piece: current && current.id, title: current && current.title, date: current && current.date, job_id: current && current.job_id }));
  const fromHash = () => { const m = location.hash.match(/^#p-(.+)$/); if (m && byId.has(m[1])) openSheet(m[1], true); };
  window.addEventListener('hashchange', () => { if (PAGE === 'day' && !location.hash.startsWith('#p-')) { renderDay(); window.scrollTo(0, 0); } else fromHash(); });

  // ---- boot ---------------------------------------------------------------------------------------------------
  (async () => {
    try {
      const cfg = await (await fetch('/data/lab-vault.json')).json();
      vault = await openVault(cfg);
      data = await vault.json('content.json');
      data._vault = cfg.vault_id;
      data._order = new Map(data.items.map((i, n) => [i.id, n]));
      data.items.forEach((i) => byId.set(i.id, i));
      setStatus(); renderFeature(); renderScoreboard(); renderNotes();
      if (PAGE === 'home') renderHome(); else if (PAGE === 'day') renderDay(); else renderWork();
      fromHash();
      document.documentElement.dataset.ready = 'true';
    } catch (e) {
      const s = $('status'); if (s) s.textContent = `Could not open the vault (${e.message}). Reload to try again.`;
      document.documentElement.dataset.ready = 'error';
    }
  })();
})();
