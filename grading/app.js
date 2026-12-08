"use strict";
/* Grader-validation scoring app.
 * Writes ONLY to /responses/gradeval__<rater> in the existing Firebase RTDB
 * (allowed by the current rules; needs a participant_id child).
 * Uses PATCH so each save touches only this rater's own record and only the
 * changed item. It never writes to any other key, and refuses to run if the
 * target key already holds a record that is not a grader-validation record.
 */
(function () {
  const DB_URL = "https://legible-agents-pro-default-rtdb.firebaseio.com";
  const KIND = "grade_validation_v1";
  const $ = (id) => document.getElementById(id);
  const nowIso = () => new Date().toISOString();

  const params = new URLSearchParams(location.search);
  const rater = (params.get("rater") || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  const set = params.get("set") === "subset" ? "subset" : "full";
  const sample = window.GV_SAMPLE;

  if (!rater || !sample) { $("start").classList.remove("hidden"); return; }

  const KEY = "gradeval__" + rater + (set === "subset" ? "__subset" : "");
  if (!KEY.startsWith("gradeval__")) throw new Error("bad key");
  const LS = "gv:" + sample.version + ":" + KEY;
  const items = sample.items.filter((it) => set === "full" || it.subset);

  let state = { scores: {}, created_at: nowIso() };
  try { const s = JSON.parse(localStorage.getItem(LS) || "null"); if (s) state = s; } catch (e) {}
  let idx = 0, shownAt = Date.now(), blocked = false;

  $("who").textContent = "· " + rater + (set === "subset" ? " (subset)" : "");

  function setSync(text, cls) { const el = $("sync"); el.textContent = text; el.className = "sync " + (cls || ""); }
  function saveLocal() { try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) {} }

  async function pull() {
    try {
      const res = await fetch(`${DB_URL}/responses/${KEY}.json`);
      if (!res.ok) throw new Error(res.status);
      const remote = await res.json();
      if (remote && remote.kind !== KIND) {
        blocked = true;
        setSync("key in use by another record; not writing", "err");
        alert("The Firebase key " + KEY + " already holds a different record. Nothing will be written. Use another rater name.");
        return;
      }
      if (remote && remote.scores) {
        for (const [k, v] of Object.entries(remote.scores)) {
          const loc = state.scores[k];
          if (!loc || (v.at || "") > (loc.at || "")) state.scores[k] = v;
        }
        if (remote.created_at) state.created_at = remote.created_at;
      }
      saveLocal();
      setSync("synced", "ok");
    } catch (e) { setSync("offline, saving locally", "err"); }
  }

  async function push(itemId) {
    if (blocked) return;
    const body = {
      participant_id: KEY, kind: KIND, rater, set,
      sample_version: sample.version, created_at: state.created_at, updated_at: nowIso(),
      n_items: items.length,
      ["scores/" + itemId]: state.scores[itemId],
    };
    try {
      const res = await fetch(`${DB_URL}/responses/${KEY}.json`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), keepalive: true,
      });
      if (!res.ok) throw new Error(res.status);
      setSync("saved " + new Date().toLocaleTimeString(), "ok");
    } catch (e) { setSync("save failed, kept locally", "err"); }
  }

  async function pushAll() {
    for (const id of Object.keys(state.scores)) await push(id);
  }

  function scoredCount() { return items.filter((it) => state.scores[it.id] && state.scores[it.id].score !== undefined).length; }

  function render() {
    const it = items[idx];
    $("itemno").textContent = `Item ${idx + 1} of ${items.length}`;
    $("domain").textContent = it.domain.replace(/_/g, " ");
    $("step").textContent = `${it.step} of ${it.n_steps}`;
    $("instruction").textContent = it.instruction;
    $("qlabel").textContent = it.question === "action"
      ? "Action: How did the agent interact with the computer in this step?"
      : "Outcome: What changed as a result of this step?";
    $("prev").textContent = it.prev_reference || "(none: first step)";
    $("ref").textContent = it.reference;
    $("next").textContent = it.next_reference || "(none: last step)";
    $("answer").textContent = it.answer;
    $("prevBox").open = false; $("nextBox").open = false;
    const s = state.scores[it.id] || {};
    document.querySelectorAll(".scores button").forEach((b) => b.classList.toggle("sel", String(s.score) === b.dataset.s));
    $("unsure").checked = !!s.unsure;
    $("note").value = s.note || "";
    $("progress").textContent = `${scoredCount()} / ${items.length} scored`;
    shownAt = Date.now();
  }

  function record(patch) {
    const it = items[idx];
    const prev = state.scores[it.id] || {};
    state.scores[it.id] = Object.assign({}, prev, patch, {
      item_id: it.id, at: nowIso(),
      time_ms: (prev.time_ms || 0) + (Date.now() - shownAt),
    });
    shownAt = Date.now();
    saveLocal();
    push(it.id);
  }

  function go(i) {
    idx = Math.max(0, Math.min(items.length - 1, i));
    $("done").classList.add("hidden"); $("app").classList.remove("hidden");
    render();
  }

  function nextUnscored() {
    for (let k = 1; k <= items.length; k++) {
      const j = (idx + k) % items.length;
      if (!state.scores[items[j].id] || state.scores[items[j].id].score === undefined) return go(j);
    }
    $("app").classList.add("hidden"); $("done").classList.remove("hidden");
    $("progress").textContent = `${scoredCount()} / ${items.length} scored`;
  }

  function score(s) {
    record({ score: s, unsure: $("unsure").checked, note: $("note").value });
    render();
    setTimeout(() => (scoredCount() === items.length && idx === items.length - 1) ? nextUnscored() : go(idx + 1), 150);
  }

  document.querySelectorAll(".scores button").forEach((b) => b.addEventListener("click", () => score(Number(b.dataset.s))));
  $("unsure").addEventListener("change", () => { if (state.scores[items[idx].id]) record({ unsure: $("unsure").checked }); });
  $("note").addEventListener("change", () => { if (state.scores[items[idx].id]) record({ note: $("note").value }); });
  $("prevBtn").addEventListener("click", () => go(idx - 1));
  $("nextBtn").addEventListener("click", () => go(idx + 1));
  $("nextUnscored").addEventListener("click", nextUnscored);
  $("review").addEventListener("click", () => go(0));
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "TEXTAREA") return;
    if (["0", "1", "2"].includes(e.key)) score(Number(e.key));
    else if (e.key === "ArrowLeft") go(idx - 1);
    else if (e.key === "ArrowRight") go(idx + 1);
  });

  $("app").classList.remove("hidden");
  pull().then(() => {
    if (!blocked) pushAll();
    const first = items.findIndex((it) => !state.scores[it.id] || state.scores[it.id].score === undefined);
    first === -1 ? nextUnscored() : go(first);
  });
  render();
})();
