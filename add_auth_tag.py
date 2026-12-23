# 使い方: このファイルを壁画アプリのフォルダ(index.html などがある場所)に置いて、
#   python add_auth_tag.py
# と実行します。各HTMLの </head> の直前に auth.js を読み込む1行を足します。
# (login.html は対象外。2回実行しても、重複して足されません)
import glob, os

TAG = '  <script src="auth.js"></script>'
changed = []
for path in sorted(glob.glob('*.html')):
    if path == 'login.html':
        continue
    with open(path, encoding='utf-8', newline='') as f:
        text = f.read()
    if 'src="auth.js"' in text or '</head>' not in text:
        continue
    nl = '\r\n' if '\r\n' in text else '\n'
    text = text.replace('</head>', TAG + nl + '  </head>', 1)
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text)
    changed.append(path)

print('auth.js を追加したファイル:', ', '.join(changed) if changed else '(なし。すでに追加済みです)')
