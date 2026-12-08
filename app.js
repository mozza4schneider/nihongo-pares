{
const VERSION = "20261207-1733";
const $ = id => document.getElementById(id);
const MODES = [
  { id: "hiragana", name: "Hiragana", set: "kana", group: "kana", cl: "big", cr: "big" },
  { id: "katakana", name: "Katakana", set: "kana", group: "kana", cl: "big", cr: "big" },
  { id: "kanji", name: "Kanji", set: "kanji", group: "kanji", cl: "", cr: "big" },
  { id: "words", name: "Palavras", set: "words", group: "words", cl: "", cr: "jp" },
  { id: "nums", name: "Números", set: "nums", group: "nums", cl: "mid", cr: "mid" },
];
const PAIRS = 5, MARGIN = 0.15, DECAY = 0.6;

// ---------- estado salvo ----------
const KEY = "nihongo-pares-v1";
let S = { mode: "hiragana", prefs: { voice: true, slow: false, sfx: true, vib: true }, rounds: 0, kanji: 10, stats: {} };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) S = { ...S, ...s, prefs: { ...S.prefs, ...s.prefs } }; } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

// ---------- áudio ----------
const cache = {};
function say(text) {
  if (!S.prefs.voice) return;
  const f = DATA.audio[text]; if (!f) return;
  let a = cache[f];
  if (!a) {
    if (!window.AUD || !AUD[f]) return;
    const bin = atob(AUD[f]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    a = cache[f] = new Audio(URL.createObjectURL(new Blob([u], { type: "audio/mpeg" })));
  }
  try { a.pause(); a.currentTime = 0; a.preservesPitch = true; a.playbackRate = S.prefs.slow ? 0.75 : 1; } catch (e) {}
  a.play().catch(() => {});
}
let ac;
function tone(ok) {
  if (!S.prefs.sfx) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const notes = ok ? [[880, 0], [1320, 0.09]] : [[180, 0], [140, 0.1]];
    for (const [f, t] of notes) {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + t + 0.12;
      o.type = ok ? "sine" : "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(ok ? 0.18 : 0.07, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.18);
    }
  } catch (e) {}
}
const vib = ms => { if (S.prefs.vib && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} };

// ---------- estatística de erros ----------
const mode = () => MODES.find(m => m.id === S.mode) || MODES[0];
const st = g => (S.stats[g] = S.stats[g] || {});
function pool() {
  const m = mode(), all = DATA[m.set];
  return m.set === "kanji" ? all.slice(0, S.kanji) : all;
}
function weakList() {
  const g = st(mode().group), items = pool();
  const seen = items.filter(i => g[i.id] && g[i.id].n > 0);
  const weak = [];
  for (const i of seen) {
    const others = seen.filter(o => o !== i);
    const base = others.length ? others.reduce((s, o) => s + g[o.id].x, 0) / others.length : 0;
    if (g[i.id].x > base + MARGIN) weak.push(i);
  }
  return weak.sort((a, b) => g[b.id].x - g[a.id].x);
}

// ---------- rodada ----------
let round = null, last = [];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

function newRound() {
  const items = pool(), weak = weakList().slice(0, PAIRS);
  const rest = shuffle(items.filter(i => !weak.includes(i)));
  const fresh = rest.filter(i => !last.includes(i)), old = rest.filter(i => last.includes(i));
  const pick = weak.concat(fresh, old).slice(0, PAIRS);
  last = pick;
  round = { items: pick, err: {}, done: 0, t0: Date.now(), sel: null, lock: false, weak: weak.length };
  render();
}

function cardHTML(side, it, cls) {
  const txt = side === "L" ? it.l : it.r;
  const e = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return `<button class="c ${cls}" data-s="${side}" data-id="${e(it.id)}" lang="${side === "L" && !cls ? "pt" : "ja"}">${e(txt)}</button>`;
}
function render() {
  const m = mode();
  $("modes").innerHTML = MODES.map(x => `<button data-m="${x.id}" aria-pressed="${x.id === m.id}">${x.name}</button>`).join("");
  const L = shuffle(round.items.slice()), R = shuffle(round.items.slice());
  $("L").innerHTML = L.map(i => cardHTML("L", i, m.cl)).join("");
  $("R").innerHTML = R.map(i => cardHTML("R", i, m.cr)).join("");
  let sub = "";
  if (m.set === "kanji") sub += `<span>${S.kanji} de 100 kanji</span><button id="more" ${S.kanji >= 100 ? "disabled" : ""}>+ 10 kanji</button>`;
  if (m.set === "kana") sub += `<span>Katakana ↔ hiragana</span>`;
  if (round.weak) sub += `<span class="rf">Reforço: ${round.weak} símbolo${round.weak > 1 ? "s" : ""}</span>`;
  $("sub").innerHTML = sub;
  $("kx").className = "kx"; $("kx").innerHTML = "";
  progress();
}
function progress() {
  $("prog").style.width = (round.done / PAIRS * 100) + "%";
  $("streak").textContent = S.streak || 0;
}

function tap(btn) {
  if (round.lock || btn.classList.contains("done")) return;
  const it = round.items.find(i => i.id === btn.dataset.id);
  say(it.say);
  const s = round.sel;
  if (!s) { round.sel = btn; btn.classList.add("sel"); return; }
  if (s === btn) { btn.classList.remove("sel"); round.sel = null; return; }
  if (s.dataset.s === btn.dataset.s) { s.classList.remove("sel"); round.sel = btn; btn.classList.add("sel"); return; }
  round.sel = null; round.lock = true;
  btn.classList.add("sel");
  const a = s.dataset.id, b = btn.dataset.id;
  if (a === b) {
    s.classList.add("ok"); btn.classList.add("ok");
    tone(true); vib(20);
    S.streak = (S.streak || 0) + 1; round.done++;
    if (mode().set === "kanji") explain(it);
    setTimeout(() => {
      for (const x of [s, btn]) { x.classList.remove("sel", "ok"); x.classList.add("done"); }
      round.lock = false; progress();
      if (round.done === PAIRS) finish();
    }, 420);
  } else {
    s.classList.add("bad"); btn.classList.add("bad");
    tone(false); vib(90);
    S.streak = 0;
    for (const id of [a, b]) round.err[id] = (round.err[id] || 0) + 1;
    progress(); save();
    setTimeout(() => { for (const x of [s, btn]) x.classList.remove("sel", "bad"); round.lock = false; }, 550);
  }
}

function finish() {
  const g = st(mode().group);
  for (const it of round.items) {
    const r = g[it.id] = g[it.id] || { e: 0, n: 0, x: 0 };
    const k = round.err[it.id] || 0;
    r.e += k; r.n += 1;
    r.x = Math.round((r.x * DECAY + Math.min(k, 3) * (1 - DECAY)) * 1000) / 1000;
  }
  S.rounds++; save();
  const sec = Math.round((Date.now() - round.t0) / 1000);
  $("finT").textContent = `${fmt(sec)} · ${Object.values(round.err).reduce((a, b) => a + b, 0) / 2} erro(s)`;
  $("fin").classList.add("on");
  setTimeout(() => { $("fin").classList.remove("on"); newRound(); }, 1000);
}

function explain(it) {
  const e = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const chip = (r, c, lab) => `<button class="${c}" data-say="${e(r.replace(/[()]/g, ""))}"><small>${lab}</small>${e(r)}</button>`;
  $("kx").innerHTML =
    `<button class="k" lang="ja" data-say="${e(it.say)}" aria-label="Ouvir ${e(it.r)}">${e(it.r)}</button>` +
    `<div class="m">${e(it.l)}</div>` +
    `<div class="rd" lang="ja">${it.on.map(r => chip(r, "o", "on’yomi")).join("")}${it.kun.map(r => chip(r, "u", "kun’yomi")).join("")}</div>` +
    `<div></div><div class="t">${e(it.tip)}</div>`;
  $("kx").className = "kx on";
}

// ---------- configurações ----------
function openSet() {
  for (const b of document.querySelectorAll(".sw")) b.setAttribute("aria-checked", !!S.prefs[b.dataset.k]);
  const m = mode(), g = st(m.group), weak = weakList();
  $("stMode").textContent = m.set === "kana" ? "Hiragana/Katakana" : m.name;
  const rows = pool().filter(i => g[i.id] && g[i.id].e > 0).sort((a, b) => g[b.id].e - g[a.id].e || g[b.id].x - g[a.id].x);
  const e = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lab = i => m.set === "kana" ? `${i.l} ${i.r}` : m.set === "kanji" ? `${i.r} <span class="mut">${e(i.l)}</span>` : `${e(i.r)} <span class="mut">${e(i.l)}</span>`;
  $("stats").innerHTML = rows.length
    ? `<table><thead><tr><th>Símbolo</th><th>Erros</th><th>Rodadas</th><th>Índice</th></tr></thead><tbody>${rows.map(i =>
        `<tr><td class="${m.set === "kana" || m.set === "kanji" ? "s" : ""}" lang="ja">${lab(i)}${weak.includes(i) ? '<span class="tag">reforço</span>' : ""}</td><td>${g[i.id].e}</td><td>${g[i.id].n}</td><td>${g[i.id].x.toFixed(2)}</td></tr>`).join("")}</tbody></table>`
    : `<p class="mut">Nenhum erro registrado neste modo.</p>`;
  $("resetSt").textContent = "Zerar erros deste modo"; $("resetSt").dataset.c = "";
  $("info").textContent = `${S.rounds} rodadas concluídas · ${S.kanji} kanji liberados · versão ${VERSION}`;
  $("sheet").classList.add("on");
}

// ---------- eventos ----------
document.addEventListener("click", ev => {
  const t = ev.target.closest("button"); if (!t) { if (ev.target === $("sheet")) $("sheet").classList.remove("on"); return; }
  if (t.classList.contains("c")) return tap(t);
  if (t.dataset.say) return say(t.dataset.say);
  if (t.dataset.m) { if (t.dataset.m !== S.mode) { S.mode = t.dataset.m; last = []; save(); newRound(); } return; }
  if (t.id === "more") { S.kanji = Math.min(100, S.kanji + 10); save(); newRound(); return; }
  if (t.id === "openSet") return openSet();
  if (t.id === "closeSet") return $("sheet").classList.remove("on");
  if (t.classList.contains("sw")) { S.prefs[t.dataset.k] = !S.prefs[t.dataset.k]; t.setAttribute("aria-checked", S.prefs[t.dataset.k]); save(); return; }
  if (t.id === "resetSt") {
    if (t.dataset.c) { S.stats[mode().group] = {}; save(); openSet(); newRound(); }
    else { t.dataset.c = "1"; t.textContent = "Toque de novo para confirmar"; }
  }
});

const fmt = s => `${s / 60 | 0}:${String(s % 60).padStart(2, "0")}`;
setInterval(() => { if (round) $("timer").textContent = fmt(Math.floor((Date.now() - round.t0) / 1000)); }, 500);

newRound();

if ("serviceWorker" in navigator) {
  try { navigator.serviceWorker.register("sw.js").catch(() => {}); } catch (e) {}
}
}
