# Carimba a versão em app.js e gera sw.js com a lista de arquivos.
# Uso: python3 build.py   (rodar na raiz do repositório antes de cada commit)
import json, os, re, time
root = os.path.dirname(os.path.abspath(__file__))
ver = time.strftime("%Y%m%d-%H%M")
shell = ["./", "./index.html", "./app.js", "./data.js", "./manifest.webmanifest",
         "./icon-192.png", "./icon-512.png", "./icon-maskable.png", "./audio.js"]
import base64
ad = os.path.join(root, "audio")
pack = {f[:-4]: base64.b64encode(open(os.path.join(ad, f), "rb").read()).decode() for f in sorted(os.listdir(ad)) if f.endswith(".mp3")}
open(os.path.join(root, "audio.js"), "w").write("window.AUD=" + json.dumps(pack, separators=(",", ":")) + ";\n")
p = os.path.join(root, "app.js")
s = open(p, encoding="utf-8").read()
s = re.sub(r'const VERSION = "[^"]*";', f'const VERSION = "{ver}";', s, count=1)
open(p, "w", encoding="utf-8").write(s)
t = open(os.path.join(root, "sw.template.js"), encoding="utf-8").read()
t = t.replace("__VERSION__", ver).replace("__SHELL__", json.dumps(shell))
open(os.path.join(root, "sw.js"), "w", encoding="utf-8").write(t)
print("versão", ver, "·", len(pack), "áudios")
