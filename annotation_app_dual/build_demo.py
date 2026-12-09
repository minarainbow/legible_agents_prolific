#!/usr/bin/env python3
"""Build a dev-mode demo copy of the deployed study under demo/.

Leaves the live study untouched: it reads the committed (deployed) index.html,
study_b*.json and backend.js from git HEAD and writes new files only in demo/.
The demo reuses the live app.js and stimuli via ../ paths, turns on dev_mode
(quick start + free navigation), and never writes to Firebase.

Run from the repo root:  python3 annotation_app_dual/build_demo.py
URL: https://minahuh.com/legible_agents_prolific/demo/?bundle=4&condition=both  (showcase)
     https://minahuh.com/legible_agents_prolific/demo/?bundle=1&condition=both  (study bundle 1)
"""
import json, os, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "demo")
os.makedirs(OUT, exist_ok=True)

def head(path):
    return subprocess.check_output(["git", "show", f"HEAD:{path}"], cwd=ROOT).decode("utf-8")

# 1. study json: dev mode on, stimulus paths relative to /demo/, no Prolific redirect
for b in (1, 2, 3):
    for ev in ("screen", "log", "both"):
        name = f"study_b{b}_{ev}.json"
        d = json.loads(head(name))
        d["config"]["dev_mode"] = True
        d["completion_url"] = None
        for t in d.get("tasks", []) + d.get("practice_tasks", []):
            if t.get("video_url") and not t["video_url"].startswith(("http", "../")):
                t["video_url"] = "../" + t["video_url"]
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=2); f.write("\n")

# 1b. showcase set (?bundle=4): same task done with hidden code / terminal vs. GUI.
#     The label replaces the domain so the recording menu is easy to pick from.
SHOWCASE = [
    ("gpt55__77b8ab4d",   "GIMP · GPT-5.5 · hidden Python rename (step 3)"),
    ("fable__77b8ab4d",   "GIMP · Fable · same task, all GUI"),
    ("gpt55__04d9aeaf",   "Calc · GPT-5.5 · clipboard + Python scripts"),
    ("fable__04d9aeaf",   "Calc · Fable · same task, typed in GUI"),
    ("minimax__9195653c", "VLC · MiniMax · edits config in Terminal (sed)"),
    ("fable__9195653c",   "VLC · Fable · same task, GUI preferences"),
    ("gpt55__37887e8c",   "OS · GPT-5.5 · hidden Python subprocess"),
    ("minimax__37887e8c", "OS · MiniMax · same task, typed in Terminal"),
    ("fable__37887e8c",   "OS · Fable · Terminal, then hidden subprocess"),
]
for ev in ("screen", "log", "both"):
    pool, base = {}, None
    for b in (1, 2, 3):
        d = json.load(open(os.path.join(OUT, f"study_b{b}_{ev}.json"), encoding="utf-8"))
        base = base or d
        for t in d["tasks"]:
            pool[t["id"]] = t
    sc = json.loads(json.dumps(base))
    sc["tasks"] = []
    for i, (eid, label) in enumerate(SHOWCASE):
        t = json.loads(json.dumps(pool[eid]))
        t["domain_original"] = t.get("domain")
        t["domain"] = label
        t["bundle_id"] = 4
        t["order_index"] = i
        sc["tasks"].append(t)
    sc["bundle_id"] = 4
    sc["config"]["bundle_id"] = 4
    sc["config"]["expected_tasks"] = len(SHOWCASE)
    with open(os.path.join(OUT, f"study_b4_{ev}.json"), "w", encoding="utf-8") as f:
        json.dump(sc, f, ensure_ascii=False, indent=2); f.write("\n")

# 2. backend: same code, Firebase disabled (localStorage only)
be = head("annotation_app_dual/static/backend.js")
live = 'const DB_URL = "https://legible-agents-pro-default-rtdb.firebaseio.com";'
assert live in be
be = be.replace(live, 'const DB_URL = ""; // DEMO: never writes to Firebase')
shuf = 'if (!prolificPid || bundleId == null || bundleId === "") return base;'
assert shuf in be
be = be.replace(shuf, 'if (String(bundleId) === "4" || !prolificPid || bundleId == null || bundleId === "") return base; // DEMO: showcase keeps its order')
open(os.path.join(OUT, "backend_demo.js"), "w", encoding="utf-8").write(be)

# 3. index.html: shared CSS/app.js from the live build, demo backend, demo banner
html = head("index.html")
for a, b in [
    ('href="annotation_app_dual/static/style.css"', 'href="../annotation_app_dual/static/style.css"'),
    ('src="annotation_app_dual/static/backend.js"', 'src="backend_demo.js"'),
    ('src="annotation_app_dual/static/app.js"', 'src="../annotation_app_dual/static/app.js"'),
]:
    assert a in html, a
    html = html.replace(a, b)
banner = ('<div style="background:#fff3cd;border-bottom:1px solid #e0c36a;padding:6px 12px;'
          'font:13px system-ui;text-align:center">Demo (dev mode): use "Dev: quick start" to skip the intro, '
          'and the recording menu to jump to any recording. Nothing is saved to our database.<br>'
          '<b>Showcase</b> (hidden code / terminal vs. GUI on the same task): '
          '<a href="?bundle=4&condition=screen">Screen</a> · <a href="?bundle=4&condition=log">Log</a> · '
          '<a href="?bundle=4&condition=both">Screen+Log</a> &nbsp;|&nbsp; Full study bundles: '
          '<a href="?bundle=1&condition=both">1</a> · <a href="?bundle=2&condition=both">2</a> · '
          '<a href="?bundle=3&condition=both">3</a></div>')
html = html.replace("<body>", "<body>\n" + banner, 1)
html = html.replace("<!-- AUTO-GENERATED", "<!-- DEMO COPY generated by annotation_app_dual/build_demo.py. AUTO-GENERATED", 1)
open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(html)
print("wrote", sorted(os.listdir(OUT)))
