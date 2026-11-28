// Reads this site's media from its public sgit vault, in the browser, with the read key the site publishes in
// /data/vault.json. The vault server only ever sees ciphertext; this script decrypts with WebCrypto (AES-256-GCM)
// and shows each file through a blob: URL. A port of the read path of sgit-ai 0.27.0 (Vault__Crypto, the branch
// index, refs, commits and trees). No third-party code. Written by higgsfield.b, 28 Nov 2026.
// Markup: <figure data-vault="images/web/x.webp" data-kind="img|video|audio" data-alt="..."> ... </figure>
(() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const MAGIC = [0, 0x73, 0x67, 0x7a, 0x31]; // "\0sgz1": a deflated blob

  async function inflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function decrypt(key, data) {
    const gcm = (iv, ct) => crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct).then((b) => new Uint8Array(b));
    if (data.length > 17 && MAGIC.every((v, i) => data[i] === v)) {
      try { return await inflate(await gcm(data.subarray(5, 17), data.subarray(17))); } catch { /* a v1 blob: read below */ }
    }
    return gcm(data.subarray(0, 12), data.subarray(12));
  }

  async function open(cfg) {
    const k = cfg.read_key.replace(/^sgit_public_read_/, '');
    const [h, vid] = k.split(':');
    const raw = hex(h);
    const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const mac = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const fileId = async (domain) => [...new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(domain)))]
      .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
    const get = async (path) => {
      const r = await fetch(`${cfg.server}/api/vault/read/${vid}/${encodeURIComponent(path)}`);
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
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
      for (const e of (await json(`bare/data/${treeId}`)).entries) {
        const name = prefix + await meta(e.name_enc);
        if (e.tree_id) await walk(e.tree_id, name + '/');
        else files.set(name, { blob: e.blob_id, type: e.content_type_enc ? await meta(e.content_type_enc) : 'application/octet-stream' });
      }
    };
    await walk(commit.tree_id, '');
    return async (path) => {
      const f = files.get(path);
      if (!f) throw new Error(`${path} is not in the vault`);
      return new Blob([await get(`bare/data/${f.blob}`)], { type: f.type });
    };
  }

  async function main() {
    const figs = [...document.querySelectorAll('[data-vault]')];
    if (!figs.length) return;
    const status = (fig, text) => { const s = fig.querySelector('.vault-status'); if (s) s.textContent = text; };
    let read;
    try {
      const cfg = await (await fetch('/data/vault.json')).json();
      read = await open(cfg);
    } catch (e) { figs.forEach((f) => status(f, `Could not open the vault (${e.message}).`)); return; }
    for (const fig of figs) {
      try {
        const url = URL.createObjectURL(await read(fig.dataset.vault));
        const kind = fig.dataset.kind || 'img';
        const el = document.createElement(kind);
        el.src = url;
        if (kind === 'img') { el.alt = fig.dataset.alt || ''; el.loading = 'lazy'; }
        else { el.controls = true; el.preload = 'metadata'; if (fig.dataset.alt) el.setAttribute('aria-label', fig.dataset.alt); }
        const slot = fig.querySelector('.vault-media');
        slot.replaceChildren(el);
      } catch (e) { status(fig, `Could not load this file (${e.message}).`); }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', main); else main();
})();
