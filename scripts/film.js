#!/usr/bin/env node
// film.js: the mechanical half of an 8-bit explainer. The agent writes plan.json and scenes/<name>.js; this file voices,
// checks and renders them. Plain Node 18+, no npm packages; ffmpeg on PATH for rendering.
// Ported from the web pipeline: lib/fast.ts, lib/timing.ts, app/api/generate/route.ts, lib/check.ts, components/Player.tsx.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), zlib = require("zlib"), os = require("os"), { spawn, spawnSync } = require("child_process");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");

const HELP = `film.js: look, voice, check and render an 8-bit explainer film from a folder.

  node film.js look   <dir>                       draw this film's look from source.txt: mood, lead, places (look.json)
  node film.js voice  <dir> [--no-voice]          narrate plan.json lines -> voice.mp3 + timing.json, print word frames
  node film.js check  <dir> [scene]               run every scene (or one), write film.code.js and sheet.png (sheet-<scene>.png)
  node film.js render <dir> [--plain] [--out f] [--jobs N]
                                                  check, then render <dir>/film.mp4 (1080x1920, 30 fps) and poster.png

The folder holds plan.json and scenes/<name>.js (one function per scene).
Voice key: ELEVENLABS_API_KEY from the environment, else <dir>/.env, else ./.env. Without one the timing is estimated.
--plain renders hard pixels only, without the bloom and vignette finish. --jobs N draws and encodes the film in N parallel segments (default: half the cores).
VOICE_MODEL overrides the voice model (eleven_v4).`;

const ROOT = path.join(__dirname, "..");
const KIT = path.join(ROOT, "kit"), SFX = path.join(ROOT, "sfx");
const W = 360, H = 640, FPS = 30;

// ---------- constants from lib/fast.ts and the route ----------
const FAMOUS = ["altman", "amodei", "musk", "trump", "zuckerberg", "bezos", "jobs", "gates", "huang", "nadella", "pichai", "cook", "biden", "obama", "swift"];
const RAMPS = ["orange", "red", "blue", "green", "purple", "navy", "pink", "yellow", "teal", "white", "grey", "brown", "dark"];
const HAIR = ["hairDark", "hairBrown", "hairBlond", "hairRed", "hairGrey"], SKIN = ["skin", "skinDeep", "skinPale"];
const STYLES = ["short", "long", "bun", "curly", "bald", "cap", "afro", "swoop", "crop", "slick", "messy", "balding"], FITS = ["shirt", "suit", "tee", "hoodie", "jacket"];
const PLACES = ["blueprint", "whitehouse", "oval", "keynote", "launchpad", "lab", "trading", "office", "street", "stadium", "warehouse", "mars", "campus", "stage", "classroom"];
const TOPICS = ["AI", "Science", "History", "Business", "Design", "Code", "Health", "Culture"];
const LIBRARY = ["pop", "whoosh", "bigwhoosh", "chime", "rise", "fall", "tick", "thud", "coin", "sparkle", "error", "click", "type", "blip", "powerup", "win", "boing", "zap", "swish", "ding", "drum", "boom", "page", "alarm"];
const SOUNDS = ["pop", "whoosh", "bigwhoosh", "tick", "thud", "click", "type", "swish", "page"];
const FX_UNDER_VOICE = 0.19, FX_ALONE = 0.32, MUSIC_UNDER_VOICE = 0.07, MUSIC_ALONE = 0.3, MAX_CUES = 7, MIN_GAP = 40;
const MASTER = 1.7;                        // the player's gain on effects and music, not on the voice
const VOICE = "ExKxkRpZWnl4ImIPkTZL", RATE = 1.14;
const BANNED = /\b(?:fetch|XMLHttpRequest|WebSocket|eval|require|setTimeout|setInterval|Function)\s*\(|\b(?:document|window|globalThis|localStorage|process|constructor)\s*[.\[]|\bimport\s*[({"']|\bnew\s+Function\b/;
const SLOW_MS = 220;

class Fail extends Error {}               // an expected failure: printed as one sentence, no stack
const fail = (msg) => { throw new Fail(msg); };

// ---------- names, from lib/fast.ts ----------
const ident = (s) => { const v = String(s).toLowerCase().replace(/[^a-z]/g, "") || "lead"; return ["f", "t", "p", "s", "r", "l", "at", "cl", "scene", "function", "const", "let", "var", "new", "case", "in", "do", "if"].includes(v) ? v + "x" : v; };
const oneOf = (v, list, d) => (list.includes(v ?? "") ? v : d);
const norm = (w) => String(w).toLowerCase().replace(/[^a-z0-9]/g, "");
const sceneOf = (plan, n) => plan.scenes.findIndex((s) => n >= s.first && n <= s.last);

// ---------- the look card ----------
// Two films must not look alike, even when they are made weeks apart by different people. So the look is not left to taste:
// it is drawn from the source itself. The same source always gets the same card; two sources almost never share one.
const LOOKS = {
  mood: [
    ["golden afternoon", "amber walls, honey light, long shadows", "warm"], ["neon night", "deep violet and magenta with cyan signs", "chip"],
    ["cool early morning", "pale blue and mint, soft white light", "warm"], ["sunset", "coral, peach and plum sky", "warm"],
    ["rainy evening", "slate blue and teal, wet reflections, yellow windows", "tense"], ["arcade", "black with hot pink, lime and electric blue", "chip"],
    ["pastel day", "lilac, butter yellow and baby blue", "chip"], ["newsroom", "charcoal, cream paper and red accents", "tense"],
    ["desert noon", "sand, terracotta and turquoise", "warm"], ["winter night", "navy, ice white and warm orange lamps", "tense"],
    ["forest morning", "moss green, bark brown and pale gold light", "warm"], ["seaside", "aqua, sand and white with red stripes", "chip"],
    ["candy shop", "bubblegum pink, mint and cream", "chip"], ["old library", "oak brown, bottle green and brass", "warm"],
  ],
  hair: ["hairDark", "hairBrown", "hairBlond", "hairRed", "hairGrey"],
  hairStyle: ["short", "long", "bun", "curly", "cap", "afro", "swoop", "crop", "slick", "messy"],
  skin: ["skin", "skinDeep", "skinPale"],
  outfit: ["shirt", "tee", "hoodie", "jacket", "suit"],
  color: ["orange", "red", "blue", "green", "purple", "pink", "yellow", "teal", "white", "brown"],
  hook: ["a counter that runs on a big board", "a tower of blocks that grows past the top of the frame", "a crowd of small people pouring in from both sides",
    "a shelf that fills with boxes", "a map whose lights switch on one by one", "a scoreboard whose digits flip", "a jar that fills with stars", "a gauge whose needle climbs into the red"],
  open: ["a garage workshop", "a rooftop at dusk", "a library reading room", "a server room", "a corner cafe", "a train carriage", "an attic studio",
    "a harbour dock", "a greenhouse", "a night market stall", "the ready-made set classroom", "the ready-made set office", "the ready-made set lab"],
  surface: ["a chalkboard: dark green, chalk-white lines and smudges", "graph paper: cream with pale blue squares", "a corkboard: tan cork, pins and string",
    "a whiteboard: white, with marker colours", "a cutting mat: teal with white ruler marks", "a terminal screen: black with green phosphor scanlines",
    "an old plan on paper: sepia with brown ink", "a neon grid: black with magenta lines running to a horizon", "a subway map: white with thick coloured lines",
    "a town seen from above: blocks, roads and parks", "a workshop pegboard: pale wood with rows of holes", "the ready-made set blueprint (navy grid)"],
  flow: ["a glowing packet with a trail", "a paper plane", "a ball rolling through a pipe", "a parcel on a conveyor belt", "a little train car on a track", "a baton passed from hand to hand", "a drop of water moving through glass tubes"],
};
function lookCard(text) {
  let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const pick = (list, salt) => { let x = (h ^ Math.imul(salt + 1, 2654435761)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return list[(x >>> 0) % list.length]; };
  const m = pick(LOOKS.mood, 1);
  return {
    mood: m[0], colours: m[1], music: m[2],
    lead: { hair: pick(LOOKS.hair, 2), hairStyle: pick(LOOKS.hairStyle, 3), skin: pick(LOOKS.skin, 4), outfit: pick(LOOKS.outfit, 5), color: pick(LOOKS.color, 6), glasses: pick([false, false, true], 7), beard: pick([false, false, false, true], 8) },
    hook: pick(LOOKS.hook, 9), open: pick(LOOKS.open, 10), surface: pick(LOOKS.surface, 11), flow: pick(LOOKS.flow, 12),
  };
}
function cmdLook(dir) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; } };
  const text = (read("source.txt") || read("plan.json")).slice(0, 20000).trim();
  if (!text) fail(`Save what you read to ${path.join(dir, "source.txt")} first; the look is drawn from it.`);
  const c = lookCard(text);
  fs.writeFileSync(path.join(dir, "look.json"), JSON.stringify(c, null, 2));
  console.log(`The look of this film (saved to look.json). Use it as given unless the source itself says otherwise.`);
  console.log(`  mood      ${c.mood}: ${c.colours}. Paint every custom place in these colours.`);
  console.log(`  music     ${c.music}`);
  console.log(`  lead      a person the source does not describe looks like this: ${JSON.stringify(c.lead)}`);
  console.log(`  hook      the opening number or claim is shown as ${c.hook}`);
  console.log(`  opening   the first and last scenes are set in ${c.open}`);
  console.log(`  surface   (a codebase) the parts stand on ${c.surface}`);
  console.log(`  flow      (a codebase) the data that travels is ${c.flow}`);
}

// ---------- plan ----------
function loadPlan(dir) {
  const file = path.join(dir, "plan.json");
  if (!fs.existsSync(file)) fail(`There is no plan.json in ${dir}.`);
  let p; try { p = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { fail(`plan.json is not valid JSON (${e.message}).`); }
  const bad = (m) => fail(`plan.json: ${m}`);
  if (!p || typeof p !== "object") bad("it must be one JSON object.");
  if (typeof p.title !== "string" || !p.title.trim()) bad(`"title" must be a non-empty string.`);
  if (!TOPICS.includes(p.topic)) bad(`"topic" must be one of ${TOPICS.join(", ")}.`);
  if (!Array.isArray(p.lines) || p.lines.some((l) => typeof l !== "string")) bad(`"lines" must be an array of strings.`);
  // as the route does: dashes become commas, spaces collapse
  p.lines = p.lines.map((l) => l.replace(/\s*[–—]\s*/g, ", ").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (p.lines.length < 6 || p.lines.length > 14) bad(`it has ${p.lines.length} lines; write 6 to 14.`);
  p.hi = Array.isArray(p.hi) ? p.hi.map(String) : [];
  p.music = p.music ?? "chip";
  if (!["chip", "warm", "tense"].includes(p.music)) bad(`"music" must be chip, warm or tense.`);
  if (!Array.isArray(p.cast) || p.cast.length < 1 || p.cast.length > 6) bad(`"cast" must have 1 to 6 members.`);
  p.cast.forEach((m, i) => {
    if (!m || typeof m.id !== "string" || !m.id) bad(`cast member ${i + 1} needs a string "id".`);
    if (!["famous", "person", "thing"].includes(m.type)) bad(`cast member "${m.id}" must have type famous, person or thing.`);
  });
  if (!Array.isArray(p.scenes) || p.scenes.length < 2 || p.scenes.length > 10) bad(`"scenes" must have 2 to 10 scenes.`);
  const seen = new Set();
  p.scenes.forEach((s, i) => {
    if (!s || typeof s.name !== "string" || !s.name) bad(`scene ${i + 1} needs a string "name".`);
    if (!Number.isInteger(s.first) || !Number.isInteger(s.last) || s.first < 1 || s.last > p.lines.length || s.first > s.last) bad(`scene "${s.name}" must have whole-number first and last between 1 and ${p.lines.length}, first <= last.`);
    const id = ident(s.name); if (seen.has(id)) bad(`two scenes are both called "${id}" once reduced to letters; rename one.`); seen.add(id);
    s.set = s.set ?? "custom"; s.place = s.place ?? ""; s.action = s.action ?? "";
  });
  // a scene function with a cast member's name would hide that member's helper
  const clash = p.scenes.map((sc) => ident(sc.name)).find((n) => p.cast.some((m) => ident(m.id) === n));
  if (clash) bad(`a scene and a cast member are both called "${clash}"; rename the scene.`);
  const words = p.lines.join(" ").split(/\s+/).length;
  if (words > 125) bad(`the script is ${words} words; cut it to 95 to 115 so the film stays near 40 seconds.`);
  const loose = p.lines.map((_, k) => k + 1).filter((n) => sceneOf(p, n) < 0);
  if (loose.length) bad(`no scene covers line${loose.length > 1 ? "s" : ""} ${loose.join(", ")}.`);
  p.cues = (Array.isArray(p.cues) ? p.cues : []).map((c) => ({ line: Number(c && c.line), word: c && c.word ? String(c.word) : undefined, sound: String(c && c.sound), gain: Math.min(1, Math.max(0.2, Number(c && c.gain) || 0.6)) }));
  return p;
}

// ---------- timing, from lib/timing.ts ----------
function caps(words, end) {
  const groups = []; let cur = [];
  for (const w of words) {
    cur.push(w);
    const joined = cur.map((x) => x[2]).join(" ");
    if (cur.length === 3 || /[.,?!]$/.test(w[2]) || (cur.length === 2 && joined.length > 14)) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  return groups.map((g, i) => ({
    f0: Math.round(Math.max(0, g[0][0] - 0.03) * FPS),
    f1: Math.round((i + 1 < groups.length ? groups[i + 1][0][0] - 0.035 : end) * FPS),
    text: g.map((x) => x[2]).join(" ").replace(/,$/, ""),
  }));
}
function build(perLine, lines, ends) {
  const out = perLine.map((ws, i) => {
    const start = i === 0 ? 0 : ends[i - 1];
    return { n: i + 1, text: lines[i], f0: Math.round(start * FPS), f1: Math.round(ends[i] * FPS), words: ws.map((w) => ({ f: Math.round(w[0] * FPS), w: w[2] })), caps: caps(ws, ends[i]) };
  });
  return { fps: FPS, frames: Math.round(ends[ends.length - 1] * FPS), lines: out };
}
function estimate(lines) {
  let t = 0.15; const per = [], ends = [];
  for (const line of lines) {
    const ws = [];
    for (const w of line.split(/\s+/).filter(Boolean)) { const d = 0.2 + Math.min(w.length, 10) * 0.028 + (/[.,?!]$/.test(w) ? 0.16 : 0); ws.push([t, t + d, w]); t += d; }
    t += 0.22; per.push(ws); ends.push(t);
  }
  ends[ends.length - 1] += 0.6;
  return build(per, lines, ends);
}
function fromAlignment(a, lines, rate) {
  const s = a.characters.join(""), st = a.character_start_times_seconds, en = a.character_end_times_seconds;
  let pos = 0; const per = [], ends = [], starts = [];
  for (const line of lines) {
    const i = s.indexOf(line, pos); if (i < 0) throw new Error("voice alignment does not match the script");
    const j = i + line.length - 1; pos = j; const ws = []; let k = i;
    while (k <= j) {
      if (s[k] === " ") { k++; continue; }
      let m = k; while (m <= j && s[m] !== " ") m++;
      ws.push([st[k] / rate, en[m - 1] / rate, s.slice(k, m)]); k = m;
    }
    per.push(ws); starts.push(st[i] / rate); ends.push(en[j] / rate);
  }
  const cut = ends.map((e, i) => (i + 1 < starts.length ? Math.max(e, starts[i + 1] - 0.03) : e + 0.7));
  return build(per, lines, cut);
}

// timing.json for the plan's current lines; a stale estimate is rebuilt, a stale voice is an error
function loadTiming(dir, plan) {
  const file = path.join(dir, "timing.json");
  let T = null; try { T = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* missing: estimate below */ }
  const same = T && Array.isArray(T.lines) && T.lines.length === plan.lines.length && T.lines.every((l, i) => l.text === plan.lines[i]);
  if (T && !same && T.voice) fail(`timing.json was voiced for different lines than plan.json has now; run "node film.js voice ${dir}" again.`);
  if (!same) { T = Object.assign(estimate(plan.lines), { voice: false, rate: 1 }); fs.writeFileSync(file, JSON.stringify(T)); }
  if (T.voice && !fs.existsSync(path.join(dir, "voice.mp3"))) fail(`timing.json says there is a voice but voice.mp3 is missing; run "node film.js voice ${dir}" again.`);
  return T;
}

// ---------- voice ----------
function findKey(dir) {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  for (const f of [path.join(dir, ".env"), path.join(process.cwd(), ".env")]) {
    try { const m = fs.readFileSync(f, "utf8").match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.*)$/m); if (m && m[1].trim()) return m[1].trim().replace(/^["']|["']$/g, ""); } catch { /* no file */ }
  }
  return "";
}
async function elevenlabs(key, lines) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" }, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ text: lines.join(" "), model_id: process.env.VOICE_MODEL ?? "eleven_v4", voice_settings: { stability: 0.5, similarity_boost: 0.9, style: 0 } }),
  });
  if (!r.ok) throw new Error(`the voice service answered ${r.status}`);
  const j = await r.json();
  return { timing: fromAlignment(j.alignment, lines, RATE), audio: Buffer.from(j.audio_base64, "base64") };
}

async function cmdVoice(dir, flags) {
  const plan = loadPlan(dir), key = flags["no-voice"] ? "" : findKey(dir);
  let T = null;
  if (key) {
    try {
      const v = await elevenlabs(key, plan.lines);
      fs.writeFileSync(path.join(dir, "voice.mp3"), v.audio);
      T = Object.assign(v.timing, { voice: true, rate: RATE });
    } catch (e) { console.log(`ElevenLabs failed (${e && e.message || e}); trying the free local voice.`); }
  }
  // no key, or the service failed: the free narrator that runs on this machine (voice-local.js), if it is installed
  if (!T && !flags["no-voice"]) {
    try {
      const local = require("./voice-local.js");
      if (local.kokoroReady()) console.log("Narrating with the free local voice. This can take a minute or two.");
      const r = await local.speakLocal(plan.lines, { out: path.join(dir, "voice.mp3") });
      if (r) { T = Object.assign(build(r.words, plan.lines, r.lineEnds), { voice: true, rate: r.rate }); console.log(`Narrated with the free local voice (${r.engine}, ${r.voice}).`); }
      else console.log(`${key ? "The ElevenLabs key did not work" : "No ELEVENLABS_API_KEY"} and no local voice installed; using the estimated timing (captions only).`);
    } catch (e) { console.log(`The local voice failed (${e && e.message || e}); using the estimated timing (captions only).`); }
  }
  if (!T) { T = Object.assign(estimate(plan.lines), { voice: false, rate: 1 }); try { fs.unlinkSync(path.join(dir, "voice.mp3")); } catch { /* none */ } }
  fs.writeFileSync(path.join(dir, "timing.json"), JSON.stringify(T));
  console.log(`total ${(T.frames / FPS).toFixed(2)} s, ${T.frames} frames, voice ${T.voice ? "yes" : "no"}`);
  for (const l of T.lines) {
    console.log(`${String(l.n).padStart(2)} | ${l.f0}-${l.f1} | ${l.text}`);
    console.log(`   ${l.words.map((w) => `${w.w.replace(/^[^\w]+|[^\w]+$/g, "")}@${w.f}`).join(" ")}`);
  }
}

// ---------- assembly, from lib/fast.ts ----------
function prelude(plan) {
  const out = [`const S = P.S, R = P.RAMP, at = P.at, L = P.L, cl = P.cl;`];
  const seen = new Set();
  for (const m of plan.cast) {
    const id = ident(m.id); if (seen.has(id)) continue; seen.add(id);
    if (m.type === "famous" && FAMOUS.includes(m.who ?? "")) out.push(`const ${id} = (x, y, s, o) => P.celeb("${m.who}", x, y, s, Object.assign({ f }, o || {}));`);
    else if (m.type === "thing") {
      const ramp = oneOf(m.color, RAMPS, "yellow"), sh = oneOf(m.shape, ["square", "tall", "wide", "round"], "square");
      const sdf = sh === "round" ? `S.circle(x, y - 50 * s - h, 48 * s)` : `S.box(x, y - ${sh === "tall" ? 62 : sh === "wide" ? 42 : 48} * s - h, ${sh === "tall" ? 36 : sh === "wide" ? 66 : 48} * s, ${sh === "tall" ? 60 : sh === "wide" ? 40 : 46} * s, 12 * s)`;
      out.push(`const ${id} = (x, y, s, o) => { o = o || {}; const h = (o.hop || 0) - Math.sin((f + x) * 0.12) * 2 * s; P.spot(x, y + 3, 44 * s, 6 * s, "#000000", 0.4); P.thing(${sdf}, { ramp: R.${ramp}, round: 26 * s }, Object.assign({ f: f + x }, o));${m.label ? ` P.wl(x, y + 12 * s, ${JSON.stringify(String(m.label).slice(0, 16))}, { size: s > 0.75 ? 2 : 1, color: "#ffffff" });` : ""} };`);
    } else {
      const col = oneOf(m.color, RAMPS, "blue");
      out.push(`const ${id} = (x, y, s, o) => P.person(x, y, s, Object.assign({ f, hair: R.${oneOf(m.hair, HAIR, "hairDark")}, hairStyle: "${oneOf(m.hairStyle, STYLES, "short")}", skin: R.${oneOf(m.skin, SKIN, "skin")}, outfit: "${oneOf(m.outfit, FITS, "shirt")}", shirt: R.${col}${m.glasses ? ", glasses: true" : ""}${m.beard ? `, beard: R.${oneOf(m.hair, HAIR, "hairDark")}` : ""} }, o || {}));`);
    }
  }
  return out.join("\n  ");
}
function assemble(plan, fns) {
  const names = plan.scenes.map((s) => ident(s.name));
  const order = []; plan.lines.forEach((_, k) => { const i = sceneOf(plan, k + 1); order.push(names[i < 0 ? Math.min(names.length - 1, order.length ? names.indexOf(order[order.length - 1]) : 0) : i]); });
  return `function scene(f, T, P) {
  ${prelude(plan)}
  const safe = (name, fn) => (lt, n) => { try { fn(lt, n); } catch (e) { if (typeof __bad === "function") __bad(name, String(e && e.message || e)); P.camera(180, 320, 1); P.backdrop("fallback", (u, v) => P.tone(R.navy, 0.2 + v / 900)); ${ident(plan.cast[0].id)}(180, 540, 1.1, { eyes: "wide" }); } };
${names.map((n) => "  " + (fns[n] ?? `function ${n}(lt, n) { throw new Error("not written"); }`).split("\n").join("\n  ")).join("\n")}
  const SCENES = { ${names.map((n) => `${n}: safe("${n}", ${n})`).join(", ")} };
  P.play(f, T, SCENES, ${JSON.stringify(order)}, ${JSON.stringify(plan.hi.slice(0, 24))});
}`;
}

// the first function in a scene file, renamed to the scene's ident (as parseScene does)
function firstFunction(js, name) {
  const at = js.search(/function\s+[A-Za-z_$][\w$]*\s*\(/);
  if (at < 0) return { err: "has no function in it" };
  let depth = 0, end = -1, started = false;
  for (let i = js.indexOf("{", at); i < js.length && i >= 0; i++) { const c = js[i]; if (c === "{") { depth++; started = true; } else if (c === "}") { depth--; if (started && depth === 0) { end = i + 1; break; } } }
  if (end < 0) return { err: "has a function whose braces never close" };
  return { fn: js.slice(at, end).replace(/function\s+[A-Za-z_$][\w$]*\s*\(/, `function ${name}(`) };
}

// read every scene file; problems that keep a scene out of the film are returned per scene
function loadScenes(dir, plan) {
  const fns = {}, src = {}, out = {};
  for (const s of plan.scenes) {
    const id = ident(s.name), rel = `scenes/${s.name}.js`, file = [path.join(dir, rel), path.join(dir, `scenes/${id}.js`)].find((f) => fs.existsSync(f));
    if (!file) { out[id] = `missing: write ${rel}`; continue; }
    const js = fs.readFileSync(file, "utf8"); src[id] = { js, rel: path.relative(dir, file) };
    const bare = js.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (q) => q[0] + q[0]);   // text inside quotes is words, not calls
    const hit = bare.match(BANNED); if (hit) { out[id] = `${src[id].rel} uses "${hit[0].replace(/[\s"'(.[{]+$/, "")}", which is not available; remove it`; continue; }
    const r = firstFunction(js, id); if (r.err) { out[id] = `${src[id].rel} ${r.err}`; continue; }
    fns[id] = r.fn;
  }
  return { fns, src, out };
}

// ---------- running the film in a vm ----------
function makeFilm(code, T, nameAt) {
  const bad = {}, stuck = new Set(), read = (f) => fs.readFileSync(path.join(KIT, f), "utf8");
  const ctx = vm.createContext({ T: JSON.parse(JSON.stringify(T)), Uint8ClampedArray, Uint8Array, Uint32Array, Float32Array, Int32Array, PIXEL_W: W, PIXEL_H: H, __bad: (n, e) => { if (!(n in bad)) bad[n] = e; } });
  // builtins bound once as script constants: a bare Math inside a vm context is looked up through the sandbox on every
  // call, which made drawing several times slower; the objects are the same, so the pixels are too
  vm.runInContext(`const { Math, Object, Array, Number, String, JSON, Map, Set } = globalThis;\n${read("pixel.js")}\n${read("pixel-shapes.js")}\n${read("pixel-places.js")}\nP.bind(T);\n${code}\nvar __draw = function (f) { P.begin(); scene(f, T, P); };`, ctx, { timeout: 10000 });
  const buf = vm.runInContext("P.buf", ctx), draw = vm.runInContext("__draw", ctx);
  return {
    bad,
    // what the kit had to do to the words of the frame drawn last: labels left out, cut by the edge, too small to read
    faults: () => JSON.parse(vm.runInContext("JSON.stringify(P.labelFaults())", ctx)),
    // guarded: a scene stuck in a loop is stopped. A first frame can be slow on a busy machine (it paints the backdrop),
    // so a frame that runs out of time gets one longer try before its scene is reported, by name, as stuck.
    safeFrame: (f) => {
      if (nameAt && stuck.has(nameAt(f))) return Buffer.from(buf.buffer.slice(0));   // already reported: do not wait on it again
      for (const ms of [5000, 20000]) {
        try { vm.runInContext(`__draw(${f})`, ctx, { timeout: ms }); return Buffer.from(buf.buffer.slice(0)); }
        catch (e) { if (!/timed out/i.test(String(e && e.message))) throw e; }
      }
      const n = nameAt ? nameAt(f) : null;
      if (n) stuck.add(n);
      if (n && !(n in bad)) bad[n] = `frame ${f} takes more than 20 seconds to draw; the scene is stuck in a loop or does far too much work per frame`;
      else if (!n) throw new Error(`frame ${f} takes more than 20 seconds to draw`);
      return Buffer.from(buf.buffer.slice(0));
    },
    frame: (f) => { draw(f); return Buffer.from(buf.buffer.slice(0)); },
  };
}

// ---------- png, from lib/check.ts ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function png(rgba, w, h) {
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- contact sheets ----------
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];
function sheet(tiles, tw, th, cols) {
  const gap = 4, rows = Math.ceil(tiles.length / cols), sw = cols * tw + (cols + 1) * gap, sh = rows * th + (rows + 1) * gap, out = Buffer.alloc(sw * sh * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = 16; out[i + 1] = 14; out[i + 2] = 22; out[i + 3] = 255; }
  const put = (x, y, r, g, b) => { const o = (y * sw + x) * 4; out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255; };
  tiles.forEach((t, i) => {
    const ox = gap + (i % cols) * (tw + gap), oy = gap + Math.floor(i / cols) * (th + gap), step = W / tw;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const s = ((y * step) * W + x * step) * 4; put(ox + x, oy + y, t.buf[s], t.buf[s + 1], t.buf[s + 2]); }
    // the line number, 3x5 digits drawn x3 on a dark box in the top-left corner
    const txt = String(t.n), bw = txt.length * 12 + 6;
    for (let y = 0; y < 21; y++) for (let x = 0; x < bw; x++) put(ox + x, oy + y, 0, 0, 0);
    [...txt].forEach((d, k) => { for (let p = 0; p < 15; p++) if (DIGITS[+d][p] === "1") for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) put(ox + 3 + k * 12 + (p % 3) * 3 + b, oy + 3 + Math.floor(p / 3) * 3 + a, 255, 210, 58); });
  });
  return png(out, sw, sh);
}

// ---------- sound, from librarySound in lib/fast.ts, with the reason each dropped cue was dropped ----------
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } }
function librarySound(cues, T, music, hasVoice) {
  const lib = readJson(path.join(SFX, "lib", "manifest.json")); if (!lib) return { sound: null, dropped: [] };
  const byName = {}; lib.cues.forEach((c, i) => { byName[c.name ?? LIBRARY[i]] = c; });
  const out = [], dropped = [];
  const asked = cues.filter((c) => SOUNDS.includes(c.sound)).map((c) => { const l = T.lines[c.line - 1]; return l ? { ...c, f: (c.word ? (l.words.find((w) => norm(w.w) === norm(c.word)) || {}).f : undefined) ?? l.f0 } : null; }).filter(Boolean).sort((a, b) => a.f - b.f);
  let lastF = -1e9;
  for (const c of asked) {
    const s = byName[c.sound];
    if (!s) { dropped.push([c, "not in the library"]); continue; }
    if (c.f - lastF < MIN_GAP) { dropped.push([c, `within ${MIN_GAP} frames of the cue before`]); continue; }
    if (c.f / T.fps < s.peak) { dropped.push([c, "too early to reach its peak"]); continue; }
    lastF = c.f;
    out.push({ ...c, file: path.join(SFX, "lib", s.file), peak: s.peak, gain: Math.round(s.gain * Math.min(0.7, c.gain) * (hasVoice ? FX_UNDER_VOICE : FX_ALONE) * 1000) / 1000 });
  }
  while (out.length > MAX_CUES) { const i = out.reduce((m, c, k) => (c.gain < out[m].gain ? k : m), 0); dropped.push([out[i], `over the limit of ${MAX_CUES} effects`]); out.splice(i, 1); }
  const mdir = music === "warm" ? "libm0" : music === "tense" ? "libm1" : "lib", m = (readJson(path.join(SFX, mdir, "manifest.json")) || {}).music;
  return { sound: { cues: out, music: m ? { file: path.join(SFX, mdir, m.file), name: `${music} (${mdir}/${m.file}, ${m.design || "loop"})`, gain: hasVoice ? MUSIC_UNDER_VOICE : MUSIC_ALONE } : null }, dropped };
}

// ---------- check ----------
const frameIn = (l, t, T) => Math.min(T.frames - 1, Math.round(l.f0 + (l.f1 - l.f0) * t));
// the action band only: the caption above y = 110 changes on its own
const sameAction = (a, b) => a.compare(b, 110 * W * 4, H * W * 4, 110 * W * 4, H * W * 4) === 0;

function runCheck(dir, only, { sheets = true, quiet = false } = {}) {
  const plan = loadPlan(dir), T = loadTiming(dir, plan), names = plan.scenes.map((s) => ident(s.name));
  if (only && !names.includes(ident(only))) fail(`There is no scene called "${only}"; the scenes are ${names.join(", ")}.`);
  const target = only ? ident(only) : null;
  const { fns, src, out: kept } = loadScenes(dir, plan);
  const code = assemble(plan, fns);
  fs.writeFileSync(path.join(dir, "film.code.js"), code);
  const sceneAt = (f) => { const l = T.lines.find((x) => f >= x.f0 && f < x.f1) || T.lines[T.lines.length - 1]; const i = plan.scenes.findIndex((x) => l.n >= x.first && l.n <= x.last); return i < 0 ? null : names[i]; };
  let film; try { film = makeFilm(code, T, sceneAt); } catch (e) { fail(`The assembled film does not run (${e.message}); a scene file has a syntax error, run "node --check" on each scenes/*.js.`); }

  const report = {}, warn = {}, ms = {};
  names.forEach((n) => { report[n] = kept[n] ? [kept[n]] : []; warn[n] = []; });
  for (const [i, s] of plan.scenes.entries()) {
    const n = names[i]; if (target && n !== target) continue;
    const lines = T.lines.filter((l) => l.n >= s.first && l.n <= s.last), moves = [];
    let slow = 0, total = 0, count = 0;
    const words = { dropped: 0, cut: 0, tiny: 0 };
    for (const l of lines) {
      const a = film.safeFrame(frameIn(l, 0.3, T)); let q = film.faults(); for (const k in words) words[k] += q[k];
      const b = film.safeFrame(frameIn(l, 0.85, T)); q = film.faults(); for (const k in words) words[k] += q[k];
      moves.push(!sameAction(a, b));
    }
    // timed on a second pass, once every backdrop is cached
    // A frame that looks slow is drawn twice more and its best time kept: a busy machine must not fail a scene that is fine.
    const clock = (fr) => { const t0 = process.hrtime.bigint(); film.safeFrame(fr); return Number(process.hrtime.bigint() - t0) / 1e6; };
    for (const l of lines) for (const t of [0.3, 0.85]) { const fr = Math.min(T.frames - 1, frameIn(l, t, T) + 1); let d = clock(fr); for (let k = 0; k < 2 && d > SLOW_MS; k++) d = Math.min(d, clock(fr)); slow = Math.max(slow, d); total += d; count++; }
    ms[n] = total / count;
    if (film.bad[n] && !kept[n]) report[n].push(`throws: ${film.bad[n]}`);
    if (slow > SLOW_MS && !film.bad[n]) report[n].push(`it takes ${Math.round(slow)} ms to draw a frame here, far too slow: paint fixed things inside P.backdrop and use fewer P.shape calls`);
    const mess = [words.dropped && "labels are written on top of each other", words.cut && "a label runs off the edge of the 360 wide frame", words.tiny && "long text at size 1 is too small to read"].filter(Boolean);
    if (mess.length && !film.bad[n]) report[n].push(`the words in the picture are a mess: ${mess.join("; ")}. Write fewer, shorter labels at size 2 or more, at least 30 apart vertically, and keep each inside x 10 to 350`);
    if (!kept[n] && !film.bad[n] && !moves.some(Boolean)) warn[n].push("nothing moves: frames at 0.3 and 0.85 of every line are identical below y = 110");
    // at(n, "word") calls whose word is not in line n, or whose line belongs to another scene
    if (src[n]) for (const m of src[n].js.matchAll(/\bat\(\s*(\d+)\s*,\s*(["'`])(.*?)\2/g)) {
      const ln = +m[1], w = m[3], line = T.lines[ln - 1];
      if (ln < s.first || ln > s.last) warn[n].push(`${src[n].rel}: at(${ln}, "${w}") uses line ${ln}, but this scene has lines ${s.first}-${s.last}`);
      else if (!line.words.some((x) => norm(x.w) === norm(w))) warn[n].push(`${src[n].rel}: at(${ln}, "${w}"): "${w}" is not a word of line ${ln}, so it falls back to the line's start`);
    }
  }

  // cues
  const cueWarn = [];
  plan.cues.forEach((c, i) => {
    const l = T.lines[c.line - 1], tag = `cue ${i + 1} (${c.sound} on line ${c.line}${c.word ? ` "${c.word}"` : ""})`;
    if (!SOUNDS.includes(c.sound)) cueWarn.push(`${tag}: unknown sound; use one of ${SOUNDS.join(", ")}`);
    else if (!l) cueWarn.push(`${tag}: there is no line ${c.line}`);
    else if (c.word && !l.words.some((x) => norm(x.w) === norm(c.word))) cueWarn.push(`${tag}: "${c.word}" is not a word of line ${c.line}, so it plays at the line's start`);
  });
  const { sound, dropped } = librarySound(plan.cues, T, plan.music, !!T.voice);
  dropped.forEach(([c, why]) => cueWarn.push(`dropped: ${c.sound} on line ${c.line}${c.word ? ` "${c.word}"` : ""} (${why})`));

  // contact sheets
  let sheetPath = null;
  if (sheets) {
    if (target) {
      const s = plan.scenes[names.indexOf(target)], f0 = T.lines[s.first - 1].f0, f1 = Math.min(T.frames, T.lines[s.last - 1].f1) - 1;
      const tiles = Array.from({ length: 6 }, (_, k) => { const f = Math.round(f0 + ((f1 - f0) * k) / 5); return { buf: film.safeFrame(f), n: (T.lines.find((l) => f >= l.f0 && f < l.f1) || T.lines[s.last - 1]).n }; });
      sheetPath = path.join(dir, `sheet-${target}.png`); fs.writeFileSync(sheetPath, sheet(tiles, W, H, 3));
    } else {
      const tiles = T.lines.map((l) => ({ buf: film.safeFrame(frameIn(l, 0.7, T)), n: l.n }));
      sheetPath = path.join(dir, "sheet.png"); fs.writeFileSync(sheetPath, sheet(tiles, W / 2, H / 2, 6));
    }
  }

  const failed = names.filter((n) => (!target || n === target) && report[n].some((p) => !p.startsWith("it takes")));
  if (!quiet) {
    console.log(`${T.frames} frames (${(T.frames / FPS).toFixed(1)} s), voice ${T.voice ? "yes" : "no"}, code in ${path.join(dir, "film.code.js")}`);
    for (const [i, s] of plan.scenes.entries()) {
      const n = names[i]; if (target && n !== target) continue;
      const probs = [...report[n], ...warn[n]];
      console.log(`${probs.length ? (report[n].length ? "FAIL" : "WARN") : "OK  "} ${n} (lines ${s.first}-${s.last})${ms[n] != null ? `, ${ms[n].toFixed(1)} ms/frame` : ""}`);
      probs.forEach((p) => console.log(`     - ${p}`));
    }
    // ready-made places are painted once and look the same in every film, so a film built mostly from them looks like the last one
    if (!target) {
      const ready = plan.scenes.filter((x) => x.set !== "custom"), grid = ready.filter((x) => x.set === "blueprint").length;
      if (ready.length > Math.max(2, Math.floor(plan.scenes.length / 2))) console.log(`WARN look: ${ready.length} of ${plan.scenes.length} scenes use a ready-made set. Those look the same in every film; paint more places yourself in this film's colours (node film.js look).`);
      if (grid > 1) console.log(`WARN look: ${grid} scenes use the blueprint grid. Keep it to one, or use the surface on this film's look card.`);
      if (!fs.existsSync(path.join(dir, "look.json"))) console.log("WARN look: no look.json. Run node film.js look <dir> and follow it, so this film does not look like the last one.");
    }
    if (plan.cues.length || cueWarn.length) console.log(`sound: ${sound ? `${sound.cues.length} of ${plan.cues.length} cues kept` : "no sound library"}`);
    cueWarn.forEach((p) => console.log(`     - ${p}`));
    if (sheetPath) console.log(`sheet: ${sheetPath}`);
  }
  return { plan, T, code, film, failed, report, sound, names };
}

// ---------- render ----------
function hasFfmpeg() { const r = spawnSync("ffmpeg", ["-hide_banner", "-version"], { stdio: "ignore" }); return !r.error && r.status === 0; }

// the finish, after runner.html: hard pixels, one blurred copy added back as light, a soft vignette. The glow is worked out on
// the 360x640 frame (a blur of sigma 7 there is sigma 21 at 1080x1920), then the frame is scaled up with hard pixels and the
// vignette goes on at full size: the same picture as finishing at 1080x1920, for a fraction of the work.
const FINISH = "[0:v]format=gbrp,split[a][b];[b]gblur=sigma=7[bl];[a][bl]blend=all_mode=addition:all_opacity=0.22,scale=1080:1920:flags=neighbor,format=gbrp,vignette=angle=PI/6,format=yuv420p[v]";
const PLAIN = "[0:v]scale=1080:1920:flags=neighbor,format=yuv420p[v]";

// x264 at "veryfast", crf 16: on this flat, upscaled pixel art it is within about 1.5 dB of "medium" at crf 18, for far
// less work. (The Mac's hardware encoder was tried: at twice the size it still looked clearly worse on the glow.)
const CODEC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16"];

// one segment: raw frames on stdin, the finish, encoded video only
function segmentArgs(plain, threads, file) {
  return ["-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "pipe:0",
    "-filter_complex_threads", String(threads), "-filter_complex", plain ? PLAIN : FINISH, "-map", "[v]", ...CODEC, "-threads", String(threads), "-pix_fmt", "yuv420p", "-r", String(FPS), file];
}

// gainDb null = the measuring pass: audio only, no video input, loudness printed by ebur128.
// Otherwise the segments listed in `list` are joined as they are and the sound is mixed under them.
function ffmpegArgs(dir, T, sound, list, out, gainDb) {
  const measure = gainDb === null, D = T.frames / FPS;
  const args = measure ? ["-hide_banner", "-nostats"] : ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list];
  const graph = [], mix = []; let k = measure ? 0 : 1;
  if (T.voice) { args.push("-i", path.join(dir, "voice.mp3")); graph.push(`[${k}:a]atempo=${RATE}[a${k}]`); mix.push(`[a${k}]`); k++; }
  for (const c of sound ? sound.cues : []) {
    args.push("-i", c.file);
    graph.push(`[${k}:a]volume=${(c.gain * MASTER).toFixed(4)},adelay=${Math.round(Math.max(0, c.f / FPS - c.peak) * 1000)}:all=1[a${k}]`); mix.push(`[a${k}]`); k++;
  }
  if (sound && sound.music) {
    args.push("-stream_loop", "-1", "-i", sound.music.file);
    graph.push(`[${k}:a]volume=${(sound.music.gain * MASTER).toFixed(4)},atrim=end=${D.toFixed(3)},afade=t=out:st=${Math.max(0, D - 0.6).toFixed(3)}:d=0.6[a${k}]`); mix.push(`[a${k}]`); k++;
  }
  if (mix.length) graph.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=longest,alimiter=limit=0.89:level=0,${measure ? "ebur128" : `volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.84:level=0`},apad=whole_dur=${D.toFixed(3)},atrim=end=${D.toFixed(3)}[aout]`);
  if (measure) { if (mix.length) args.push("-filter_complex", graph.join(";"), "-map", "[aout]", "-f", "null", "-"); return { args, audio: mix.length > 0 }; }
  if (mix.length) args.push("-filter_complex", graph.join(";"));
  args.push("-map", "0:v", "-c:v", "copy");
  if (mix.length) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "160k");
  args.push("-t", D.toFixed(3), "-movflags", "+faststart", out);
  return { args, audio: mix.length > 0 };
}

// run ffmpeg to the end; resolves with its exit code and stderr
const ffmpegRun = (args) => new Promise((res) => { const p = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] }); let err = ""; p.stderr.on("data", (d) => { err += d; }); p.on("close", (code) => res({ code, err })); p.on("error", (e) => res({ code: -1, err: e.message })); });
const ffmpegFail = (r) => fail(`ffmpeg failed: ${r.err.trim().split("\n").slice(-3).join(" | ") || `exit code ${r.code}`}`);

// ---------- drawing on several threads ----------
// A scene is pure in its frame number, so the film is cut into one run of frames per thread. Each thread builds its own vm,
// paints only the backdrops its run needs, and pipes its frames into its own ffmpeg, which applies the finish and encodes one
// segment. The segments are then joined without re-encoding, with the sound mixed in.
function segmentWorker() {
  const { code, T, from, to, args } = workerData, film = makeFilm(code, T);
  const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let err = ""; ff.stderr.on("data", (d) => { err += d; });
  const closed = new Promise((res) => ff.on("close", res));
  ff.stdin.on("error", () => { /* ffmpeg exited early; its stderr says why */ });
  (async () => {
    for (let f = from; f < to && ff.exitCode === null; f++) {
      if (!ff.stdin.write(film.frame(f))) await new Promise((r) => { const go = () => { ff.stdin.off("drain", go); ff.off("close", go); r(); }; ff.stdin.on("drain", go); ff.on("close", go); });
    }
    ff.stdin.end();
    parentPort.postMessage({ code: await closed, err, bad: film.bad });
  })();
}

function startSegments(code, T, plain, jobs, tmp) {
  const n = Math.max(1, Math.min(jobs, T.frames)), threads = Math.max(1, Math.round(os.cpus().length / n));
  return Array.from({ length: n }, (_, i) => {
    const from = Math.round((T.frames * i) / n), to = Math.round((T.frames * (i + 1)) / n), file = path.join(tmp, `seg${i}.mp4`);
    const w = new Worker(__filename, { workerData: { code, T, from, to, args: segmentArgs(plain, threads, file) } });
    const done = new Promise((res) => { w.once("message", res); w.once("error", (e) => res({ code: -1, err: String(e && e.message || e), bad: {} })); });
    return { file, done, stop: () => w.terminate() };
  });
}

async function cmdRender(dir, flags) {
  if (!hasFfmpeg()) fail("ffmpeg is not on PATH; install it (brew install ffmpeg) and run render again.");
  const out = path.resolve(flags.out || path.join(dir, "film.mp4"));
  const jobs = flags.jobs ? Math.floor(Number(flags.jobs)) : Math.ceil(os.cpus().length / 2);   // each segment's ffmpeg uses the rest
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bitsplain-"));
  let segs = [];
  try {
    const { T, code, film, failed, report, sound } = runCheck(dir, null, { sheets: false });
    // a scene that never finishes a frame would hang the render, so it stops here
    const hung = Object.keys(film.bad).filter((n) => /more than 20 seconds/.test(film.bad[n]));
    if (hung.length) fail(`Not rendering: ${hung.join(", ")} never finishes drawing a frame (stuck in a loop). Fix ${hung.length > 1 ? "them" : "it"} and render again.`);
    const t0 = Date.now();
    segs = startSegments(code, T, !!flags.plain, jobs, tmp);
    // the mix is measured once, then lifted to -14 LUFS as a whole, so the voice-to-sound balance is untouched
    let gainDb = 0;
    const probe = ffmpegArgs(dir, T, sound, null, out, null);
    if (probe.audio) { const m = (await ffmpegRun(probe.args)).err.match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/); if (m && Number(m[1]) > -60) gainDb = Math.max(-12, Math.min(20, -14 - Number(m[1]))); }
    for (const r of await Promise.all(segs.map((s) => s.done))) {
      if (r.code !== 0) ffmpegFail(r);
      for (const n in r.bad) if (!(n in film.bad)) film.bad[n] = r.bad[n];
    }
    const list = path.join(tmp, "list.txt");
    fs.writeFileSync(list, segs.map((s) => `file '${s.file.replace(/'/g, "'\\''")}'\n`).join(""));
    const { args, audio } = ffmpegArgs(dir, T, sound, list, out, gainDb);
    const r = await ffmpegRun(args);
    if (r.code !== 0) ffmpegFail(r);
    fs.writeFileSync(path.join(dir, "poster.png"), png(film.frame(Math.round(T.frames * 0.3)), W, H));
    const fell = Object.keys(film.bad).concat(failed.filter((n) => !(n in film.bad)));
    console.log(`rendered ${out}`);
    console.log(`${(T.frames / FPS).toFixed(2)} s, ${(fs.statSync(out).size / 1048576).toFixed(1)} MB, in ${((Date.now() - t0) / 1000).toFixed(1)} s (${((Date.now() - t0) / T.frames).toFixed(1)} ms a frame)`);
    console.log(`voice ${T.voice ? "yes" : "no"}, ${sound ? sound.cues.length : 0} effects, music ${sound && sound.music ? sound.music.name : "none"}${audio ? "" : ", silent"}${flags.plain ? ", plain finish" : ""}`);
    console.log(`poster ${path.join(dir, "poster.png")}`);
    if (fell.length) console.log(`fell back to the plain scene: ${[...new Set(fell)].map((n) => `${n} (${film.bad[n] || report[n][0]})`).join("; ")}`);
  } finally {
    await Promise.all(segs.map((s) => s.stop()));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- cli ----------
async function main() {
  const argv = process.argv.slice(2), flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") flags.out = argv[++i];
    else if (a === "--jobs") { flags.jobs = argv[++i]; if (!(Number(flags.jobs) >= 1)) fail("--jobs needs a whole number of 1 or more."); }
    else if (a === "--plain" || a === "--no-voice") flags[a.slice(2)] = true;
    else if (a === "-h" || a === "--help") flags.help = true;
    else if (a.startsWith("--")) fail(`Unknown option ${a}; see node film.js --help.`);
    else pos.push(a);
  }
  const [cmd, dirArg, sceneArg] = pos;
  if (flags.help || !cmd) { console.log(HELP); return; }
  if (!["look", "voice", "check", "render"].includes(cmd)) fail(`Unknown command "${cmd}"; use look, voice, check or render.`);
  if (!dirArg) fail(`Give the film folder: node film.js ${cmd} <dir>.`);
  const dir = path.resolve(dirArg);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) fail(`${dir} is not a folder.`);
  if (flags.out && cmd !== "render") fail("--out only works with render.");
  if (flags.jobs && cmd !== "render") fail("--jobs only works with render.");
  if (cmd === "look") return cmdLook(dir);
  if (cmd === "voice") return cmdVoice(dir, flags);
  if (cmd === "check") { const r = runCheck(dir, sceneArg); if (r.failed.length) process.exitCode = 1; return; }
  return cmdRender(dir, flags);
}

if (!isMainThread) segmentWorker();
else main().catch((e) => { console.error(e instanceof Fail ? e.message : e && e.stack || e); process.exitCode = 1; });
