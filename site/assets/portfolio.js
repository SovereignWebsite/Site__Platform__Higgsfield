// The home page portfolio. The pieces and their words come live from content.json in the public sgit vault named
// in /data/portfolio.json, with that file's site overrides on top; every image, video and sound comes from the same
// vault, decrypted in the browser by /assets/vault/reader.js.
// Adapted from the trial session's vault app (vault 556k0zqh, index.html) by higgsfield.b, 28 Nov 2026.
(function () {
  'use strict';
  var urlCache = {}, data = null, byId = {}, filter = 'all', vaultP = null, lastFocus = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, text) { var e = document.createElement(tag); if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
  function vault() { return vaultP || (vaultP = window.SgitVault.named(data.vault || 'portfolio')); }
  function mediaUrl(file, parts) {
    if (urlCache[file]) return urlCache[file];
    urlCache[file] = vault().then(function (v) { return v.blob(file, parts); }).then(function (b) { return URL.createObjectURL(b); });
    urlCache[file].catch(function () { delete urlCache[file]; });
    return urlCache[file];
  }
  function credits(n) { return (Math.round(n * 100) / 100).toLocaleString('en-GB') + ' cr'; }
  function stars(n) { var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '●' : '○'; return s; }
  function rating(n) { var w = el('span', { 'class': 'stars' }); w.appendChild(el('span', { 'aria-hidden': 'true' }, stars(n))); w.appendChild(el('span', { 'class': 'sr' }, 'Our rating: ' + n + ' of 5')); return w; }
  function factRows(dl, rows) { dl.innerHTML = ''; rows.forEach(function (r) { if (r[1] == null || r[1] === '') return; dl.appendChild(el('dt', null, r[0])); var dd = el('dd'); if (r[1] instanceof Node) dd.appendChild(r[1]); else dd.textContent = r[1]; dl.appendChild(dd); }); }
  function wave() { var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 100 40'); s.setAttribute('class', 'wave'); s.setAttribute('aria-hidden', 'true'); var d = ''; for (var i = 0; i < 50; i++) { var h = 4 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23)) * 30; d += 'M' + (i * 2 + 1) + ' ' + (20 - h / 2) + 'v' + h; } var p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.2'); p.setAttribute('fill', 'none'); s.appendChild(p); return s; }

  function card(item) {
    var b = el('button', { 'class': 'card', type: 'button', 'data-kind': item.kind });
    var t = el('span', { 'class': 'thumb' }); t.appendChild(el('span', { 'class': 'kind' }, item.kind_label || item.kind));
    if (item.poster) { var img = el('img', { alt: '', loading: 'lazy' }); t.appendChild(img); mediaUrl(item.poster).then(function (u) { img.src = u; }).catch(function () {}); }
    else t.appendChild(wave());
    b.appendChild(t);
    var body = el('span', { 'class': 'body' }); body.appendChild(el('span', { 'class': 'title' }, item.title)); body.appendChild(el('span', { 'class': 'model' }, item.model_label || item.model));
    var row = el('span', { 'class': 'row' }); row.appendChild(el('span', { 'class': 'cost' }, credits(item.credits))); row.appendChild(rating(item.rating));
    body.appendChild(row); b.appendChild(body);
    b.addEventListener('click', function () { open(item.id); });
    return b;
  }
  function renderGrid() { var g = $('grid'); g.innerHTML = ''; data.items.filter(function (i) { return !i.hidden && (filter === 'all' || i.group === filter); }).forEach(function (i) { g.appendChild(card(i)); }); }
  function renderChips() { var c = $('chips'); c.innerHTML = ''; data.groups.forEach(function (g) { var b = el('button', { 'class': 'chip', type: 'button', 'aria-pressed': String(g.id === filter) }, g.label); b.addEventListener('click', function () { filter = g.id; renderChips(); renderGrid(); }); c.appendChild(b); }); }

  function mount(container, item) {
    var kind = item.media_kind;
    var holder = container.querySelector('.loading') || el('div', { 'class': 'loading' }, 'Decrypting from the vault');
    if (!holder.parentNode) container.appendChild(holder);
    return mediaUrl(item.file, item.parts).then(function (u) {
      var m;
      if (kind === 'video') { m = el('video', { controls: '', playsinline: '', preload: 'metadata', 'aria-label': item.title }); if (item.poster) mediaUrl(item.poster).then(function (p) { m.poster = p; }); }
      else if (kind === 'audio') { m = el('audio', { controls: '', preload: 'metadata', 'aria-label': item.title }); }
      else m = el('img', { alt: item.title });
      m.src = u; holder.remove(); container.appendChild(m); return m;
    }).catch(function () { holder.textContent = 'Could not read ' + item.file + ' from the vault.'; });
  }
  function open(id) {
    var it = byId[id]; if (!it) return;
    if (!lastFocus) lastFocus = document.activeElement;
    $('dKind').textContent = (it.kind_label || it.kind) + ' · ' + it.round;
    $('dTitle').textContent = it.title; $('dVerdict').textContent = it.verdict; $('dPrompt').textContent = it.prompt || '(no prompt)';
    $('dHow').textContent = it.how || ''; $('dHowBox').hidden = !it.how;
    factRows($('dFacts'), [['Credits', credits(it.credits)], ['Rating', rating(it.rating)], ['Model', it.model], ['Settings', it.settings], ['Time to render', it.render_time], ['Output', it.output], ['Job id', it.job_id], ['File in vault', it.file]]);
    var rel = $('dRelated'); rel.innerHTML = ''; (it.inputs || []).forEach(function (rid) { var r = byId[rid]; if (!r) return; var b = el('button', { 'class': 'chip', type: 'button' }, r.title); b.addEventListener('click', function () { open(rid); }); rel.appendChild(b); });
    if (!rel.children.length) rel.appendChild(el('span', { style: 'color:var(--muted);font-size:14px' }, 'Text prompt only'));
    var media = $('dMedia'); Array.prototype.slice.call(media.children).forEach(function (c) { if (c.id !== 'dClose') c.remove(); });
    Array.prototype.slice.call(document.querySelectorAll('#featureScreen video')).forEach(function (m) { m.pause(); });
    media.appendChild(el('div', { 'class': 'loading' }, 'Decrypting from the vault'));
    mount(media, it);
    $('sheet').hidden = false; $('dClose').focus();
  }
  function close() { var s = $('sheet'); s.hidden = true; Array.prototype.slice.call(s.querySelectorAll('video,audio')).forEach(function (m) { m.pause(); }); if (lastFocus && lastFocus.focus) lastFocus.focus(); lastFocus = null; }
  $('dClose').addEventListener('click', close);
  $('sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('sheet').hidden) close(); });

  var over = null;
  fetch('/data/portfolio.json').then(function (r) { if (!r.ok) throw new Error('portfolio.json'); return r.json(); }).then(function (o) {
    over = o; data = { vault: o.vault };
    return vault().then(function (v) { return v.blob(o.content || 'content.json'); }).then(function (b) { return b.text(); });
  }).then(function (txt) {
    var d = JSON.parse(txt); d.vault = over.vault;
    Object.keys(over.set || {}).forEach(function (k) { d[k] = over.set[k]; });
    d.items.forEach(function (i) { if (over.append_verdict && over.append_verdict[i.id]) i.verdict += over.append_verdict[i.id]; });
    data = d; data.items.forEach(function (i) { byId[i.id] = i; });
    var s = data.summary, meter = $('meter'); meter.innerHTML = '';
    [['Spent', credits(s.spent)], ['Pieces', String(data.items.filter(function (i) { return !i.hidden; }).length)], ['Balance', credits(s.balance)]].forEach(function (p) { var span = el('span', null, p[0] + ' '); span.appendChild(el('b', null, p[1])); meter.appendChild(span); });
    $('eyebrow').textContent = data.eyebrow; $('headline').textContent = data.headline; $('lede').textContent = data.lede;
    var f = byId[data.featured];
    $('featureTitle').textContent = f.title; $('featureText').textContent = f.verdict;
    factRows($('featureFacts'), [['Length', f.output], ['Credits', credits(f.credits)], ['Made from', (f.inputs || []).length + ' generated pieces']]);
    $('featureOpen').addEventListener('click', function () { open(f.id); });
    mount($('featureScreen'), f);
    renderChips(); renderGrid();
    var tb = $('costTable').querySelector('tbody'); data.cost_guide.forEach(function (r) { var tr = el('tr'); tr.appendChild(el('td', null, r[0])); tr.appendChild(el('td', null, r[1])); tr.appendChild(el('td', { 'class': 'n' }, r[2])); tb.appendChild(tr); });
    data.learnt.forEach(function (t) { $('learnt').appendChild(el('li', null, t)); });
    data.rules.forEach(function (t) { $('rules').appendChild(el('li', null, t)); });
    $('foot').textContent = data.footer;
  }).catch(function () { $('meter').textContent = 'Could not load the portfolio.'; });
})();
