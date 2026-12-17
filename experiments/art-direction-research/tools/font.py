#!/usr/bin/env python3
"""把本目录用到的字取出来，从 Google Fonts 取 Noto Sans SC 可变字重（100–900）子集，存到 kit/fonts/。
Noto Sans SC 使用 SIL Open Font License 1.1。运行：python3 tools/font.py"""
import os, re, urllib.parse, urllib.request, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "kit" / "fonts"
OUT.mkdir(parents=True, exist_ok=True)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
chars = set(chr(c) for c in range(0x20, 0x7F))
chars |= set("　·—–…“”‘’「」『』《》、，。：；！？（）⟋←→↑↓×／％")
for p in ROOT.rglob("*"):
    if p.suffix in (".html", ".js", ".md", ".css") and "fonts" not in p.parts:
        chars |= set(p.read_text(encoding="utf-8", errors="ignore"))
chars = sorted(c for c in chars if c.isprintable() and c not in "\n\t")
print("chars", len(chars))
for f in OUT.glob("*.woff2"):
    f.unlink()
faces = []
CH = 500
for i in range(0, len(chars), CH):
    part = "".join(chars[i:i + CH])
    url = "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@100..900&display=block&text=" + urllib.parse.quote(part)
    css = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA})).read().decode()
    srcs = re.findall(r"url\((https://[^)]+)\)", css)
    for j, s in enumerate(srcs):
        name = f"noto-sc-{i // CH:02d}-{j}.woff2"
        data = urllib.request.urlopen(urllib.request.Request(s, headers={"User-Agent": UA})).read()
        (OUT / name).write_bytes(data)
        ur = ",".join(f"U+{ord(c):X}" for c in part)
        faces.append(f'@font-face{{font-family:"HAIZ Sans";src:url("./{name}") format("woff2");font-weight:100 900;font-display:block;unicode-range:{ur};}}')
        print(name, len(data))
(OUT / "fonts.css").write_text("/* Noto Sans SC 子集（SIL OFL 1.1），由 tools/font.py 生成 */\n" + "\n".join(faces) + "\n", encoding="utf-8")
print("ok")
