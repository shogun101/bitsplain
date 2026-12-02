#!/usr/bin/env node
// voice-local.js: a narrator that runs on this machine, no API key. An alternative to ElevenLabs for film.js.
// Plain Node 18+, no npm packages. Engines, best first:
//   kokoro  Kokoro-82M (Apache-2.0 weights) through kokoro-onnx (MIT), word times from the model's own phoneme
//           durations. Installed on demand under ~/.cache/bitsplain/kokoro (about 470 MB, one command).
//   say     macOS built-in, zero install. Word times derived per line. Apple's licence limits system-voice
//           recordings to personal, non-commercial use, so it is off unless asked for (engine "say" or --say).
// No engine: speakLocal returns null and the caller uses captions only.
//
//   node voice-local.js <dir> [--voice am_fenrir:0.6,am_liam:0.4] [--speed 0.9] [--brighten 6] [--engine kokoro|say] [--say]   plan.json -> voice.mp3, JSON summary
//   node voice-local.js --install                                                              download and set up Kokoro
//   node voice-local.js --status                                                               what is installed
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), { spawn, spawnSync } = require("child_process");

const CACHE = process.env.BITSPLAIN_CACHE || path.join(os.homedir(), ".cache", "bitsplain");
const KDIR = path.join(CACHE, "kokoro"), VENV = path.join(KDIR, "venv");
const VPY = path.join(VENV, "bin", "python");
const PKG = "kokoro-onnx==0.6.1";
const REL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/";
// fp16: half the size of fp32 and scores the same (predicted MOS 4.43 both); int8 is smaller but audibly rougher (MOS 3.19)
const FILES = [["kokoro-v1.0.fp16.onnx", 163527961], ["voices-v1.0.bin", 28214398]];
const VENV_MB = 160;                         // onnxruntime, numpy, phonemizer, espeak-ng library
const RATE = 1.14;                           // film.js plays the voice at this tempo
// Default narrator: the measured closest match to the ElevenLabs narrator (pitch 128 vs 131 Hz, range 12.3 vs 12.9 st,
// highest speaker similarity of 20 tried): a 60/40 mix of two stock Kokoro voices, Apache-2.0, no cloning.
// Speed 0.9 lands at the reference's 3.2 words/s after film.js's 1.14x playback.
const VOICE = "am_fenrir:0.6,am_liam:0.4", SPEED = 0.9;
const BRIGHTEN = 6;                          // dB high shelf at 3 kHz: Kokoro is darker than the ElevenLabs narrator
const LINE_GAP = 0.32, LEAD = 0.08;          // seconds of silence between lines and before the first, as ElevenLabs paused
const TARGET_LUFS = -24;
const KOKORO_LAG = 0.1;                      // seconds (file time) Kokoro's phoneme durations trail the audio
const SAY_VOICE = "Eddy (English (US))", SAY_WPM = 185;

const log = (quiet, ...a) => { if (!quiet) console.error(...a); };
const mb = (b) => `${Math.round(b / 1e6)} MB`;

// ---------- install ----------
function findPython() {
  for (const p of ["python3.13", "python3.12", "python3.11", "python3.10", "python3"]) {
    const r = spawnSync(p, ["-c", "import sys; print('%d.%d' % sys.version_info[:2])"], { encoding: "utf8" });
    if (r.status === 0) { const [a, b] = r.stdout.trim().split(".").map(Number); if (a === 3 && b >= 10 && b <= 13) return p; }
  }
  return null;
}
const installCommand = () => `node ${JSON.stringify(path.join(__dirname, "voice-local.js"))} --install`;
function kokoroReady() { return fs.existsSync(VPY) && FILES.every(([f, n]) => { try { return fs.statSync(path.join(KDIR, f)).size === n; } catch { return false; } }); }
function installHint() {
  const total = FILES.reduce((s, f) => s + f[1], 0) / 1e6 + VENV_MB;
  return `Local voice (Kokoro, free, no key): about ${Math.round(total)} MB into ${KDIR}. Run once:\n  ${installCommand()}`;
}
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} failed`);
}
async function install() {
  const py = findPython();
  if (!py) throw new Error("Kokoro needs Python 3.10 to 3.13 (python.org or `brew install python@3.13`); none was found.");
  const need = FILES.filter(([f, n]) => { try { return fs.statSync(path.join(KDIR, f)).size !== n; } catch { return true; } });
  const dl = need.reduce((s, f) => s + f[1], 0);
  console.log(`Installing the local narrator into ${KDIR}`);
  console.log(`  model and voices: ${mb(dl)} from github.com/thewh1teagle/kokoro-onnx (Kokoro-82M, Apache-2.0)`);
  console.log(`  Python packages:  about ${VENV_MB} MB (${PKG}, onnxruntime, numpy, phonemizer, espeak-ng) in a private venv`);
  fs.mkdirSync(KDIR, { recursive: true });
  if (!fs.existsSync(VPY)) run(py, ["-m", "venv", VENV]);
  run(VPY, ["-m", "pip", "install", "-q", "--disable-pip-version-check", PKG]);
  for (const [f, n] of need) {
    console.log(`  downloading ${f} (${mb(n)})`);
    const tmp = path.join(KDIR, f + ".part");
    run("curl", ["-fL", "--retry", "3", "-o", tmp, REL + f]);
    if (fs.statSync(tmp).size !== n) throw new Error(`${f} downloaded with the wrong size; run the install again.`);
    fs.renameSync(tmp, path.join(KDIR, f));
  }
  console.log("Local narrator ready.");
}

// ---------- shared ----------
function sh(cmd, args, input) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] }); let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", rej); p.on("close", (c) => (c === 0 ? res({ out, err }) : rej(new Error(`${path.basename(cmd)} exited ${c}: ${err.trim().split("\n").slice(-3).join(" ")}`))));
    p.stdin.end(input || "");
  });
}
// two-pass linear loudnorm to about -24 LUFS (what the ElevenLabs narrator measured), peaks under -2 dBTP, 44.1 kHz mono mp3
async function finish(inWav, outFile, brighten = 0) {
  const ln = `loudnorm=I=${TARGET_LUFS}:TP=-2:LRA=20`;
  const eq = brighten ? `treble=g=${brighten}:f=3000:t=s,` : "";
  const { err } = await sh("ffmpeg", ["-hide_banner", "-nostats", "-i", inWav, "-af", `${eq}${ln}:print_format=json`, "-f", "null", "-"]);
  const m = JSON.parse(err.slice(err.lastIndexOf("{"), err.lastIndexOf("}") + 1));
  const f = `${ln}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  const codec = /\.wav$/i.test(outFile) ? ["-c:a", "pcm_s16le"] : ["-c:a", "libmp3lame", "-b:a", "128k"];
  await sh("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", inWav, "-af", `${eq}${f},aresample=44100`, "-ac", "1", ...codec, outFile]);
}
// spread a line's words over [t0, t1] by letters, with a little extra after punctuation (used when there are no native times)
function spread(line, t0, t1) {
  const ws = line.split(/\s+/).filter(Boolean), wt = ws.map((w) => w.replace(/[^\w]/g, "").length + 1.5 + (/[.,?!;:]$/.test(w) ? 2 : 0));
  const tot = wt.reduce((a, b) => a + b, 0); let t = t0;
  return ws.map((w, i) => { const d = (t1 - t0) * wt[i] / tot, s = t; t += d; return [s, t - (i + 1 < ws.length && /[.,?!;:]$/.test(w) ? d * 0.45 : 0), w]; });
}
// per-line [start, end, word] in file seconds -> film seconds and line ends, as film.js fromAlignment cuts them
function shape(perLine, rate) {
  const words = perLine.map((ws) => ws.map(([s, e, w]) => [s / rate, e / rate, w]));
  const starts = words.map((ws) => ws[0][0]), ends = words.map((ws) => ws[ws.length - 1][1]);
  const lineEnds = ends.map((e, i) => (i + 1 < starts.length ? Math.max(e, starts[i + 1] - 0.03) : e + 0.7));
  return { words, lineEnds };
}

// ---------- kokoro ----------
// Runs in the private venv. Each plan line is one batch; word times come from the model's phoneme durations:
// the line is phonemized whole (natural stress), and each text word is mapped to its phoneme words by phonemizing it alone.
const KOKORO_PY = String.raw`
import sys, json, time, wave
import numpy as np
q = json.load(sys.stdin); t0 = time.time()
import onnxruntime; onnxruntime.set_default_logger_severity(3)
from kokoro_onnx import Kokoro
k = Kokoro(q["model"], q["voices"]); t1 = time.time()
def style(v):
    if "," not in v and ":" not in v: return k.get_voice_style(v)
    parts = [p.split(":") for p in v.split(",")]; tot = sum(float(w) for _, w in parts)
    return sum(k.get_voice_style(n.strip()) * (float(w) / tot) for n, w in parts)
lang = q["lang"]; st = style(q["voice"]); SR = 24000
ph = lambda s: " ".join(k.tokenizer.phonemize(s, lang).split())
pieces = [np.zeros(int(q["lead"] * SR), np.float32)]; pos = q["lead"]; out = []
MARK = set(".,!?;:")
LAG = q["lag"]  # the duration output runs about 0.1 s behind the sound; measured against energy onsets and whisper
for li, line in enumerate(q["lines"]):
    words = line.split()
    whole = ph(line); counts = [len(ph(w).split()) if ph(w) else 0 for w in words]
    if sum(counts) != len(whole.split()): whole = " ".join(p for p in (ph(w) for w in words) if p)
    audio, sr, tim = k.create_timed(whole, voice=st, speed=q["speed"], lang=lang, is_phonemes=True,
                                    sentence_pause=q["sentence"], clause_pause=q["clause"])
    groups, cur = [], []
    for t in tim:
        if t.phoneme == " ":
            if cur: groups.append(cur); cur = []
        else: cur.append(t)
    if cur: groups.append(cur)
    native = len(groups) == sum(counts)
    ws = []
    if native:
        g = 0
        for w, c in zip(words, counts):
            if c == 0:
                e = ws[-1][1] if ws else 0.0; ws.append([e, e, w]); continue
            seg = [t for gg in groups[g:g + c] for t in gg]; g += c
            body = [t for t in seg if t.phoneme not in MARK and t.phoneme not in "ˈˌ"] or seg
            ws.append([max(pos, pos + body[0].start - LAG), max(pos, pos + body[-1].end - LAG), w])
    out.append({"native": native, "words": ws, "start": pos, "dur": len(audio) / sr})
    pieces.append(audio.astype(np.float32)); pos += len(audio) / sr
    if li + 1 < len(q["lines"]):
        pieces.append(np.zeros(int(q["gap"] * SR), np.float32)); pos += q["gap"]
a = np.concatenate(pieces); a = np.concatenate([a, np.zeros(int(0.25 * SR), np.float32)])
w = wave.open(q["wav"], "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()); w.close()
print(json.dumps({"load": round(t1 - t0, 2), "synth": round(time.time() - t1, 2), "seconds": round(len(a) / SR, 2), "lines": out}))
`;
async function kokoro(lines, opts, wav) {
  const voice = opts.voice || VOICE;
  const lang = opts.lang || (/^b[fm]_/.test(voice.split(/[,:]/)[0].trim()) ? "en-gb" : "en-us");
  const q = { model: path.join(KDIR, FILES[0][0]), voices: path.join(KDIR, FILES[1][0]), voice, lang, lines, wav,
    speed: opts.speed || SPEED, gap: opts.gap ?? LINE_GAP, lead: LEAD, sentence: 0.25, clause: 0.12, lag: KOKORO_LAG };
  const { out } = await sh(VPY, ["-I", "-c", KOKORO_PY], JSON.stringify(q));
  const r = JSON.parse(out.trim().split("\n").pop());
  const perLine = r.lines.map((l, i) => (l.native ? l.words : spread(lines[i], l.start, l.start + l.dur)));
  return { perLine, native: r.lines.every((l) => l.native), voice, load: r.load, synth: r.synth };
}

// ---------- macOS say ----------
function hasSay() { return process.platform === "darwin" && spawnSync("say", ["-v", "?"], { stdio: "ignore" }).status === 0; }
async function sayEngine(lines, opts, wav, tmp) {
  const voice = opts.voice || SAY_VOICE, wpm = Math.round(SAY_WPM * (opts.speed || 1));
  const files = lines.map((_, i) => path.join(tmp, `say-${i}.aiff`));
  await Promise.all(lines.map((l, i) => sh("say", ["-v", voice, "-r", String(wpm), "-o", files[i], l])));
  // trim each line's own head and tail silence to raw 24 kHz mono PCM; its byte length is its exact duration
  const SR = 24000, trim = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse";
  const pcm = await Promise.all(files.map((f) => new Promise((res, rej) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", f, "-af", trim, "-ac", "1", "-ar", String(SR), "-f", "s16le", "-"]);
    const chunks = []; p.stdout.on("data", (d) => chunks.push(d)); p.on("error", rej);
    p.on("close", (c) => (c === 0 ? res(Buffer.concat(chunks)) : rej(new Error(`ffmpeg could not read ${f}`))));
  })));
  // join with the same lead and gaps as Kokoro, words spread over each line by letters
  const zeros = (s) => Buffer.alloc(Math.round(s * SR) * 2);
  const parts = [zeros(LEAD)]; let t = LEAD; const perLine = [];
  pcm.forEach((b, i) => {
    const d = b.length / 2 / SR; perLine.push(spread(lines[i], t, t + d)); parts.push(b); t += d;
    const g = i + 1 < pcm.length ? LINE_GAP : 0.25; parts.push(zeros(g)); t += g;
  });
  const data = Buffer.concat(parts), head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 2, 28);
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(wav, Buffer.concat([head, data]));
  return { perLine, native: false, voice };
}

// ---------- api ----------
// lines: the plan's lines (already normalised as film.js loadPlan does). Returns null when no engine can run.
// { file, engine, voice, rate, words: [[start, end, "word"], ...] per line, lineEnds, native, seconds }
// words and lineEnds are in film seconds (after film.js plays the file at atempo=rate), so film.js needs only
// build(r.words, lines, r.lineEnds).
async function speakLocal(lines, opts = {}) {
  const want = opts.engine || process.env.BITSPLAIN_VOICE_ENGINE || "auto";
  let engine = null;
  if ((want === "auto" || want === "kokoro") && kokoroReady()) engine = "kokoro";
  else if ((want === "say" || (want === "auto" && opts.allowSay)) && hasSay()) engine = "say";
  if (!engine) { if (want === "auto" || want === "kokoro") log(opts.quiet, installHint()); return null; }
  if (engine === "say") log(opts.quiet, "Using macOS say. Apple's licence allows system-voice recordings for personal, non-commercial use only; install Kokoro for a voice you can post.");
  const rate = opts.rate || RATE, out = opts.out || path.join(os.tmpdir(), `bitsplain-voice-${process.pid}.mp3`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bitsplain-voice-")), wav = path.join(tmp, "raw.wav");
  const t0 = Date.now();
  try {
    const r = engine === "kokoro" ? await kokoro(lines, opts, wav) : await sayEngine(lines, opts, wav, tmp);
    await finish(wav, out, engine === "kokoro" ? (opts.brighten ?? BRIGHTEN) : 0);
    const { words, lineEnds } = shape(r.perLine, rate);
    return { file: out, engine, voice: r.voice, rate, words, lineEnds, native: r.native, seconds: +((Date.now() - t0) / 1000).toFixed(2), load: r.load, synth: r.synth };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { speakLocal, install, kokoroReady, installHint, installCommand, CACHE };

// ---------- cli ----------
if (require.main === module) {
  const argv = process.argv.slice(2), flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) { const k = argv[i].slice(2); if (["voice", "speed", "engine", "out", "rate", "brighten"].includes(k)) flags[k] = argv[++i]; else flags[k] = true; } else pos.push(argv[i]);
  }
  (async () => {
    if (flags.install) return install();
    if (flags.status) { console.log(JSON.stringify({ cache: CACHE, kokoro: kokoroReady(), say: hasSay(), python: findPython(), install: installCommand() })); return; }
    const dir = pos[0]; if (!dir) { console.log("usage: node voice-local.js <dir> [--voice v] [--speed s] [--engine kokoro|say] [--say] [--out f]\n       node voice-local.js --install | --status"); return; }
    const plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
    const lines = plan.lines.map((l) => l.replace(/\s*[–—]\s*/g, ", ").replace(/\s+/g, " ").trim()).filter(Boolean);
    const r = await speakLocal(lines, { voice: flags.voice, speed: flags.speed ? +flags.speed : undefined, engine: flags.engine, allowSay: !!flags.say,
      rate: flags.rate ? +flags.rate : undefined, brighten: flags.brighten !== undefined ? +flags.brighten : undefined, out: flags.out || path.join(dir, "voice.mp3") });
    console.log(JSON.stringify(r));
    if (!r) process.exitCode = 2;
  })().catch((e) => { console.error(e.message || e); process.exit(1); });
}
