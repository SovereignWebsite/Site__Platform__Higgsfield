#!/usr/bin/env python3
"""Feedback from the website: drain it privately, review it, publish only what a person approves.

The site (assets/portfolio/lab.js) encrypts each message to the feedback key and posts it to an append lane on the
PRIVATE vault 48tz0dir (data/feedback.json). Nothing a visitor types is published on its own:
  drain                      fetch and decrypt every pending message into the private feedback vault's inbox/
                             (~/.sw-secret/feedback/higgsfield-feedback/inbox/), mark them processed. Publishes nothing.
  list                       show the inbox with each message's status (unreviewed or published).
  publish <media vault> <file_id> ...   after a person has read and approved them: copy those messages into the
                             public media vault (YYYY/MM/DD/<piece>/feedback.json), with email addresses and phone
                             numbers removed and the name dropped unless --keep-name (only with that person's consent),
                             then rebuild its content.json. Then commit and push both vaults.
Secrets are read from ~/.sw-secret/feedback/ (mode 600). Feedback is an untrusted claim: anyone can post to the lane.
The lane's payload is base64 of an sgit pki v2 envelope (RSA-OAEP SHA-256 wrapping AES-256-GCM).
"""
import base64, json, os, re, sys, subprocess, urllib.request
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

SERVER, LANE_VAULT = 'https://dev.send.sgraph.ai', '48tz0dir'
SEC = os.path.expanduser('~/.sw-secret/feedback')
EMAIL = re.compile(r'[\w.+-]+@[\w-]+(\.[\w-]+)+')
PHONE = re.compile(r'(?<!\w)(\+?\d[\d ()-]{7,}\d)')
read = lambda n: open(os.path.join(SEC, n)).read().strip()

def redact(text):
    return PHONE.sub('[number removed]', EMAIL.sub('[email removed]', text or ''))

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

def inbox_dir():
    d = os.path.join(SEC, 'higgsfield-feedback', 'inbox'); os.makedirs(d, exist_ok=True); return d

def drain():
    """Fetch, decrypt and keep every pending message in the private feedback vault's inbox/; publish nothing."""
    key, token = private_key(), read('append-token')
    ids = [e['file_id'] for e in post('list', {'include_content': False}).get('entries', [])]
    print(f'{len(ids)} pending message(s)')
    kept, done = 0, []
    for k in range(0, len(ids), 100):
        for f in post('fetch', {'inbox': token, 'file_ids': ids[k:k + 100]}).get('files', []):
            fid = f.get('file_id'); done.append(fid)
            try: msg = open_envelope(key, base64.b64decode(f['content']).decode())
            except Exception as e: print(f'  {fid}: not a feedback envelope ({type(e).__name__}), dropped'); continue
            msg['received'] = fid.split('_')[0]; msg['file_id'] = fid; msg['status'] = 'unreviewed'
            json.dump(msg, open(os.path.join(inbox_dir(), fid.replace('.enc', '.json')), 'w'), indent=2, ensure_ascii=False)
            print(f"  {fid}: {msg.get('about')} {msg.get('piece') or msg.get('date')}: {msg.get('text', '')[:160]!r}"); kept += 1
    if done: post('mark-processed', {'inbox': token, 'file_ids': done})
    print(f'{kept} kept in the private inbox ({inbox_dir()}). Commit and push the feedback vault; publish nothing until a person approves.')

def publish(vault, file_ids, keep_name=False):
    """Copy approved messages to the public media vault, emails and phone numbers removed, no name unless approved."""
    content = json.load(open(os.path.join(vault, 'content.json')))
    folders = {i['id']: i['folder'] for i in content['items']}
    for fid in file_ids:
        p = os.path.join(inbox_dir(), fid.replace('.enc', '.json')); msg = json.load(open(p))
        entry = {'text': redact(msg.get('text')), 'rating': msg.get('rating'), 'sent_at': msg.get('sent_at'), 'received': msg.get('received'),
                 'name': redact(msg.get('name')) if keep_name else None}
        if msg.get('about') == 'piece' and msg.get('piece') in folders: target = os.path.join(vault, folders[msg['piece']], 'feedback.json')
        else: y, m, d = (msg.get('date') or '0000-00-00').split('-'); target = os.path.join(vault, y, m, d, 'feedback.json')
        cur = json.load(open(target)) if os.path.exists(target) else {'about': 'Feedback sent from the website, reviewed by a person before it was published here.', 'entries': []}
        if not any(e.get('received') == entry['received'] for e in cur['entries']): cur['entries'].append(entry)
        json.dump(cur, open(target, 'w'), indent=2, ensure_ascii=False)
        msg['status'] = 'published'; json.dump(msg, open(p, 'w'), indent=2, ensure_ascii=False)
        print(f'  published {fid} -> {os.path.relpath(target, vault)}')
    subprocess.run([sys.executable, '-I', os.path.join(vault, 'tools', 'build_index.py')], check=True, cwd=vault)
    print(f'Now: sgit commit and sgit push in {vault}, and in the feedback vault.')

def main():
    a = sys.argv[1:]
    if a[:1] == ['drain']: drain()
    elif a[:1] == ['list']:
        for f in sorted(os.listdir(inbox_dir())):
            m = json.load(open(os.path.join(inbox_dir(), f)))
            print(f"{m['file_id']}  {m['status']:<10} {m.get('about')} {m.get('piece') or m.get('date')}: {m.get('text', '')[:120]!r}")
    elif a[:1] == ['publish'] and len(a) >= 3: publish(a[1], [x for x in a[2:] if not x.startswith('--')], keep_name='--keep-name' in a)
    else: sys.exit(__doc__)

if __name__ == '__main__':
    main()
