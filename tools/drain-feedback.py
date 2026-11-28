#!/usr/bin/env python3
"""Drain the site's feedback lane and file each message next to its piece in the media vault.

Feedback is posted from the site (assets/portfolio/lab.js) to an append lane on a private sgit vault
(data/feedback.json: vault 48tz0dir). Each payload is base64 of an sgit pki v2 envelope (RSA-OAEP SHA-256
wrapping AES-256-GCM) encrypted to the feedback key. This script, run by the agent that holds the keys:
  1. lists the lane with the enum key and fetches the pending messages,
  2. decrypts each one locally with the feedback private key (it never leaves this machine),
  3. appends it to YYYY/MM/DD/<piece>/feedback.json (or YYYY/MM/DD/feedback.json for a day) in a clone of the
     media vault, then runs that vault's tools/build_index.py,
  4. marks the messages processed. Then commit and push the media vault yourself (sgit commit, sgit push).

Secrets are read from ~/.sw-secret/feedback/ (mode 600): enum-key, append-token, pki-pass, pki-fingerprint.
Nothing is printed except counts and the text of each message (which is public once filed).
Feedback is an untrusted claim: anyone can post to the lane. Read it before you publish it; --dry-run shows it.

Usage: python3 tools/drain-feedback.py <path to a clone of vault 556k0zqh> [--dry-run]
"""
import base64, json, os, sys, urllib.request, subprocess
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

SERVER, LANE_VAULT = 'https://dev.send.sgraph.ai', '48tz0dir'
SEC = os.path.expanduser('~/.sw-secret/feedback')
read = lambda n: open(os.path.join(SEC, n)).read().strip()

def post(route, body):
    req = urllib.request.Request(f'{SERVER}/api/vault/append/{route}/{LANE_VAULT}', data=json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'x-sgraph-vault-enum-key': read('enum-key')})
    with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)

def private_key():
    fp = read('pki-fingerprint').replace(':', '_')
    pem = open(os.path.expanduser(f'~/.sg-send/keys/{fp}/private_key.pem'), 'rb').read()
    return serialization.load_pem_private_key(pem, password=read('pki-pass').encode())

def open_envelope(key, payload):
    env = json.loads(base64.b64decode(payload))                         # the server stores the posted payload decoded once
    if env.get('v') not in (1, 2): raise ValueError('unknown envelope version')
    aes = key.decrypt(base64.b64decode(env['w']), padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return json.loads(AESGCM(aes).decrypt(base64.b64decode(env['i']), base64.b64decode(env['c']), None))

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    vault, dry = sys.argv[1], '--dry-run' in sys.argv
    content = json.load(open(os.path.join(vault, 'content.json')))
    folders = {i['id']: i['folder'] for i in content['items']}
    key, token = private_key(), read('append-token')
    entries = post('list', {'include_content': False}).get('entries', [])
    ids = [e['file_id'] for e in entries]
    print(f'{len(ids)} pending message(s)')
    filed, skipped, done = 0, 0, []
    for k in range(0, len(ids), 100):
        batch = ids[k:k + 100]
        got = post('fetch', {'inbox': token, 'file_ids': batch})
        for f in got.get('files', []):
            fid = f.get('file_id')
            try:
                posted = base64.b64decode(f['content']).decode()            # fetch returns base64 of what was stored
                msg = open_envelope(key, posted)
            except Exception as e:
                print(f'  {fid}: not a feedback envelope ({type(e).__name__}); marked processed, not filed'); done.append(fid); skipped += 1; continue
            entry = {k2: msg.get(k2) for k2 in ('text', 'rating', 'name', 'sent_at', 'page', 'session')}
            entry['received'] = fid.split('_')[0]
            if msg.get('about') == 'piece' and msg.get('piece') in folders: target = os.path.join(vault, folders[msg['piece']], 'feedback.json')
            elif msg.get('date'): y, m, d = msg['date'].split('-'); target = os.path.join(vault, y, m, d, 'feedback.json')
            else: target = os.path.join(vault, 'feedback.json')
            print(f'  {fid} -> {os.path.relpath(target, vault)}: {entry["text"][:200]!r}')
            if not dry:
                cur = json.load(open(target)) if os.path.exists(target) else {'about': 'Feedback sent from the website, drained from the append lane and filed here.', 'entries': []}
                if not any(e.get('received') == entry['received'] and e.get('text') == entry['text'] for e in cur['entries']): cur['entries'].append(entry)
                json.dump(cur, open(target, 'w'), indent=2, ensure_ascii=False)
            filed += 1; done.append(fid)
    if dry: print(f'dry run: {filed} would be filed, {skipped} skipped; nothing marked processed'); return
    if done: post('mark-processed', {'inbox': token, 'file_ids': done})
    subprocess.run([sys.executable, '-I', os.path.join(vault, 'tools', 'build_index.py')], check=True, cwd=vault)
    print(f'{filed} filed, {skipped} skipped, {len(done)} marked processed. Now: sgit commit and sgit push in {vault}.')

if __name__ == '__main__':
    main()
