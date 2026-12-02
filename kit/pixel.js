// The pixel kit: a 180 x 320 frame buffer and the tools to fill it. Scenes written against it are simulations,
// not illustrations: thousands of particles, noise fields, grids, glows. The player scales the buffer up with hard pixels
// and adds the film finish (bloom, vignette, grain). No DOM in here, so the server can run scenes too.
(function (root) {
  const W = root.PIXEL_W || 180, H = root.PIXEL_H || 320, FPS = 30;      // set PIXEL_W / PIXEL_H before loading for the fine 360 x 640 canvas
  const buf = new Uint8ClampedArray(W * H * 4), buf32 = new Uint32Array(buf.buffer);            // the same pixels, one 32-bit write each
  const pack = (c) => ((255 << 24) | ((c[2] & 255) << 16) | ((c[1] & 255) << 8) | (c[0] & 255)) >>> 0;
  let cam = { x: W / 2, y: H / 2, z: 1 }, shakeX = 0, shakeY = 0, maskFn = null;

  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rad = (d) => (d * Math.PI) / 180;
  const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const hash2 = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  const E = { linear: (t) => t, out: (t) => 1 - Math.pow(1 - t, 3), in: (t) => t * t * t, inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) };
  const lerp = (f, xs, vs, e) => {
    const fn = E[e || "linear"];
    if (f <= xs[0]) return vs[0];
    for (let i = 1; i < xs.length; i++) if (f <= xs[i]) { const t = (f - xs[i - 1]) / Math.max(1e-6, xs[i] - xs[i - 1]); return vs[i - 1] + (vs[i] - vs[i - 1]) * fn(t); }
    return vs[vs.length - 1];
  };
  const ease = (f, at, d, e) => E[e || "out"](cl((f - at) / d, 0, 1));
  const pop = (f, at) => { const t = (f - at) / FPS; return t < 0 ? 0 : 1 - Math.exp(-11 * t) * Math.cos(15 * t); };
  const shakeAmt = (f, at, amp) => (f < at || f > at + 10 ? 0 : (amp || 3) * (1 - (f - at) / 10));

  // smooth value noise, and a few octaves of it
  const smooth = (t) => t * t * (3 - 2 * t);
  function noise(x, y, z) {
    z = z || 0; const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
    const h = (a, b, c) => hash2(a + c * 37.1, b + c * 17.3);
    const m = (c) => { const a = h(xi, yi, c), b = h(xi + 1, yi, c), d = h(xi, yi + 1, c), e = h(xi + 1, yi + 1, c); return a + (b - a) * xf + (d - a) * yf + (a - b - d + e) * xf * yf; };
    const n0 = m(zi), n1 = m(zi + 1); return n0 + (n1 - n0) * zf;
  }
  const fbm = (x, y, z, oct) => { let v = 0, a = 0.5, s = 0; for (let i = 0; i < (oct || 3); i++) { v += noise(x, y, z) * a; s += a; x *= 2.03; y *= 2.03; a *= 0.5; } return v / s; };

  // tex(x, y): soft cloud noise from a table worked out once, for texture inside per-pixel loops (fbm itself is too slow to call for every pixel of every frame)
  let TEX = null;
  const tex = (x, y) => { if (!TEX) { TEX = new Float32Array(65536); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) TEX[j * 256 + i] = fbm(i * 0.035, j * 0.035, 0, 3); } return TEX[((y & 255) << 8) | (x & 255)]; };

  // colours: "#rrggbb" strings, parsed once
  const cache = {};
  const rgb = (c) => { if (typeof c !== "string") return c; let v = cache[c]; if (!v) { const n = parseInt(c.slice(1), 16); v = cache[c] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; } return v; };
  const mix = (a, b, t) => { a = rgb(a); b = rgb(b); t = cl(t, 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  // ramp(["#000", "#f80", "#fff"], t): a point along a list of colours
  const ramp = (cols, t) => { t = cl(t, 0, 0.9999) * (cols.length - 1); const i = Math.floor(t); return mix(cols[i], cols[i + 1], t - i); };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  // dither(x, y, t): true where an ordered 4x4 pattern passes threshold t. The pixel-art way to shade.
  const dither = (x, y, t) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 < t;
  // step(cols, t, x, y): like ramp but snaps to the listed colours with a dithered edge between neighbours
  const step = (cols, t, x, y) => { t = cl(t, 0, 0.9999) * (cols.length - 1); const i = Math.floor(t); return rgb(dither(x, y, t - i) ? cols[i + 1] : cols[i]); };

  // ---- raw pixels (screen space) ----
  function put(x, y, c, a) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H || (maskFn && !maskFn(x, y))) return;
    const i = (y * W + x) * 4; c = rgb(c);
    if (a === undefined || a >= 1) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; }
    else { buf[i] += (c[0] - buf[i]) * a; buf[i + 1] += (c[1] - buf[i + 1]) * a; buf[i + 2] += (c[2] - buf[i + 2]) * a; }
  }
  function add(x, y, c, k) {            // additive light
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H || (maskFn && !maskFn(x, y))) return;
    const i = (y * W + x) * 4; c = rgb(c); buf[i] += c[0] * k; buf[i + 1] += c[1] * k; buf[i + 2] += c[2] * k;
  }
  // fill(fn): run fn(x, y) for every pixel; it returns a colour. This is the "shader": skies, nebulae, heat, water.
  // mask(fn): until mask(null), only pixels where fn(x, y) is true can be written. Used to dissolve one scene into the next.
  const mask = (fn) => { maskFn = fn || null; };
  function fill(fn) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (maskFn && !maskFn(x, y)) continue; const c = rgb(fn(x, y)); const i = (y * W + x) * 4; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255; } }
  // backdrop(key, fn): a painted background, worked out once and then only re-dithered each frame as the camera moves.
  // fn(u, v) is called for every world point once and returns a colour, or tone(ramp, t) for a dithered blend along a ramp.
  // Anything that moves (stars twinkling, dust, people) is drawn on top afterwards. Use a new key when the picture itself changes.
  const tone = (ramp, t) => ({ ramp, t });
  const cols = new Int32Array(W), BAYERF = Float32Array.from(BAYER, (v) => (v + 0.5) / 16);
  const drops = new Map();
  function backdrop(key, fn) {
    let d = drops.get(key);
    if (!d) {
      const x0 = -80, y0 = -120, w = 520, h = 880, ri = new Uint8Array(w * h), tv = new Uint8Array(w * h), list = [], ids = new Map();
      for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
        const r = fn(x0 + i + 0.5, y0 + j + 0.5); let ramp, t = 0;
        if (r && r.ramp) { ramp = r.ramp; t = r.t; } else ramp = [r];
        const id = ramp.length === 1 ? String(ramp[0]) : ramp.join();   // by colours, not identity: a palette written inline is a new array on every pixel
        let n = ids.get(id); if (n === undefined) { n = list.length; ids.set(id, n); list.push(Uint32Array.from(ramp.map((c) => pack(rgb(c))))); }
        ri[k] = n; tv[k] = cl(t, 0, 0.9999) * 255;
      }
      if (drops.size > 24) drops.clear();
      d = { x0, y0, w, h, ri, tv, list }; drops.set(key, d);
    }
    const du = 1 / cam.z, u0 = wx(0.5) - d.x0, v0 = wy(0.5) - d.y0, ri = d.ri, tv = d.tv, list = d.list;
    for (let x = 0; x < W; x++) cols[x] = Math.floor(u0 + x * du);                       // which backdrop column each screen column reads
    for (let y = 0; y < H; y++) {
      const j = Math.floor(v0 + y * du); if (j < 0 || j >= d.h) continue;
      const row = j * d.w, by = (y & 3) * 4, o = y * W;
      for (let x = 0; x < W; x++) {
        const i = cols[x]; if (i < 0 || i >= d.w || (maskFn && !maskFn(x, y))) continue;
        const ramp = list[ri[row + i]], n = ramp.length;
        if (n === 1) { buf32[o + x] = ramp[0]; continue; }
        const tt = tv[row + i] * (n - 1) * 0.00392156862745098, k = tt | 0;
        buf32[o + x] = BAYERF[by + (x & 3)] < tt - k ? ramp[k + 1] : ramp[k];
      }
    }
  }
  const clear = (c) => { c = rgb(c || "#000000"); for (let i = 0; i < buf.length; i += 4) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255; } };
  // shade(fn): change what is already drawn. fn(r, g, b, x, y) returns [r, g, b]. For fades, grades, flashes.
  function shade(fn) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, c = fn(buf[i], buf[i + 1], buf[i + 2], x, y); buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; } }
  const fade = (k, c) => { c = rgb(c || "#000000"); for (let i = 0; i < buf.length; i += 4) { buf[i] += (c[0] - buf[i]) * k; buf[i + 1] += (c[1] - buf[i + 1]) * k; buf[i + 2] += (c[2] - buf[i + 2]) * k; } };

  // ---- the camera: world space to screen space ----
  // camera(x, y, zoom): what follows is drawn in world units. zoom 1 shows 180 x 320 world units; 0.01 shows a hundred times more.
  const camera = (x, y, z) => { cam = { x, y, z: z || 1 }; };
  const sx = (x) => (x - cam.x) * cam.z + W / 2 + shakeX, sy = (y) => (y - cam.y) * cam.z + H / 2 + shakeY;
  const wx = (x) => (x - W / 2 - shakeX) / cam.z + cam.x, wy = (y) => (y - H / 2 - shakeY) / cam.z + cam.y;   // screen back to world
  const shake = (f, at, amp) => { const a = shakeAmt(f, at, amp); shakeX += Math.round(Math.sin(f * 7.3) * a); shakeY += Math.round(Math.cos(f * 9.1) * a); };
  // camKeys(f, [[frame, x, y, zoom], ...]): move the camera through keys; zoom is eased in log space so long zoom-outs feel even
  function camKeys(f, keys) {
    const xs = keys.map((k) => k[0]);
    camera(lerp(f, xs, keys.map((k) => k[1]), "inOut"), lerp(f, xs, keys.map((k) => k[2]), "inOut"), Math.exp(lerp(f, xs, keys.map((k) => Math.log(k[3])), "inOut")));
  }

  // ---- shapes (world space; sizes scale with the camera) ----
  const dot = (x, y, c, a) => put(sx(x), sy(y), c, a);
  function rect(x, y, w, h, c, a) { const x0 = Math.round(sx(x)), y0 = Math.round(sy(y)), x1 = Math.round(sx(x + w)), y1 = Math.round(sy(y + h)); for (let j = Math.max(0, y0); j < Math.min(H, y1); j++) for (let i = Math.max(0, x0); i < Math.min(W, x1); i++) put(i, j, c, a); }
  function frame(x, y, w, h, c) { rect(x, y, w, 1 / cam.z, c); rect(x, y + h - 1 / cam.z, w, 1 / cam.z, c); rect(x, y, 1 / cam.z, h, c); rect(x + w - 1 / cam.z, y, 1 / cam.z, h, c); }
  // disc: filled circle. Pass `hi` for a lit pixel-art ball: a highlight up-left and a dithered shadow down-right.
  function disc(x, y, r, c, hi, lo) {
    const cx = sx(x), cy = sy(y), R = r * cam.z; if (cx + R < 0 || cy + R < 0 || cx - R >= W || cy - R >= H) return;
    if (R < 0.75) { put(cx, cy, c); return; }
    for (let j = Math.floor(cy - R); j <= cy + R; j++) for (let i = Math.floor(cx - R); i <= cx + R; i++) {
      const dx = i + 0.5 - cx, dy = j + 0.5 - cy, d = dx * dx + dy * dy; if (d > R * R) continue;
      if (!hi) { put(i, j, c); continue; }
      const l = (-dx - dy) / (R * 1.5);                                  // light from the upper left
      put(i, j, l > 0.62 ? hi : l < -0.25 && dither(i, j, cl(-l * 1.3, 0, 1)) ? (lo || "#000000") : c);
    }
  }
  function ring(x, y, r, c, a) { const cx = sx(x), cy = sy(y), R = r * cam.z, n = Math.max(8, Math.ceil(R * 6.5)); for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; put(cx + Math.cos(t) * R, cy + Math.sin(t) * R, c, a); } }
  function line(x0, y0, x1, y1, c, a) { let ax = sx(x0), ay = sy(y0); const bx = sx(x1), by = sy(y1), n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))); const dx = (bx - ax) / n, dy = (by - ay) / n; for (let i = 0; i <= n; i++) { put(ax, ay, c, a); ax += dx; ay += dy; } }
  // glow: soft additive light around a point. This is what the bloom picks up. strength 0 to 1.
  function glow(x, y, r, c, strength) {
    const cx = sx(x), cy = sy(y), R = r * cam.z, k = strength === undefined ? 0.6 : strength; if (R < 0.5 || cx + R < 0 || cy + R < 0 || cx - R >= W || cy - R >= H) return;
    c = rgb(c); const r0 = c[0] * k, g0 = c[1] * k, b0 = c[2] * k, inv = 1 / R;
    for (let j = Math.max(0, Math.floor(cy - R)); j <= Math.min(H - 1, cy + R); j++) { const dy = j + 0.5 - cy; for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(W - 1, cx + R); i++) {
      const dx = i + 0.5 - cx, d2 = (dx * dx + dy * dy) * inv * inv; if (d2 >= 1 || (maskFn && !maskFn(i, j))) continue;
      const q = 1 - Math.sqrt(d2), a = q * q, o = (j * W + i) * 4; buf[o] += r0 * a; buf[o + 1] += g0 * a; buf[o + 2] += b0 * a;
    } }
  }
  // sprite: rows of characters, each mapped to a colour ("." or " " is clear). scale is in world units per cell.
  function sprite(x, y, rows, map, scale, flip) {
    const s = scale || 1, w = rows[0].length;
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < w; i++) { const ch = rows[j][flip ? w - 1 - i : i], c = map[ch]; if (c) rect(x + (i - w / 2) * s, y + (j - rows.length / 2) * s, s, s, c); }
  }
  // each(n, fn): run fn(i, r) n times, where r(k) is a fixed random 0 to 1 for particle i. Positions must come from f, never from memory.
  const each = (n, fn) => { for (let i = 0; i < n; i++) fn(i, (k) => hash(i * 7.31 + (k || 0) * 19.7 + 1.3)); };
  // stars(f, n, seed): a twinkling field fixed to the screen, drifting very slowly
  function stars(f, n, seed, c) { each(n || 60, (i, r) => { const tw = 0.5 + 0.5 * Math.sin(f * 0.08 + r(3) * 40); if (tw > 0.25) put((r(1 + (seed || 0)) * W + f * 0.02 * (0.3 + r(4))) % W, r(2 + (seed || 0)) * H, c || "#ffffff", 0.35 + tw * 0.65); }); }

  // ---- text: a built-in 5 x 7 pixel font, capitals, digits and common marks ----
  const FONT = { A: "0e11111f111111", B: "1e11111e11111e", C: "0e11101010110e", D: "1e11111111111e", E: "1f10101e10101f", F: "1f10101e101010", G: "0e11101711110f", H: "1111111f111111", I: "0e04040404040e", J: "0702020202120c",
    K: "11121418141211", L: "1010101010101f", M: "111b1515111111", N: "11191513111111", O: "0e11111111110e", P: "1e11111e101010", Q: "0e11111115120d", R: "1e11111e141211", S: "0f10100e01011e", T: "1f040404040404",
    U: "1111111111110e", V: "11111111110a04", W: "111111151b1111", X: "11110a040a1111", Y: "11110a04040404", Z: "1f01020408101f",
    0: "0e11131519110e", 1: "040c040404040e", 2: "0e11010204081f", 3: "1f02040201110e", 4: "02060a121f0202", 5: "1f101e0101110e", 6: "0608101e11110e", 7: "1f010204080808", 8: "0e11110e11110e", 9: "0e11110f01020c",
    ".": "00000000000c0c", ",": "000000000c0408", "!": "04040404040004", "?": "0e110102040004", ":": "000c0c000c0c00", "-": "0000001f000000", "+": "0004041f040400", "=": "00001f001f0000", "/": "01010204081010", "%": "18190204081303", "'": "04040800000000", "(": "02040808080402", ")": "08040202020408" };
  // MORE: lowercase and code marks, only drawn with { mono: true }, so text written before them looks exactly as it did.
  // Lowercase stands on row 5 with a 4-row x-height (rows 2 to 5), so g, j, p, q and y can hang their tails into row 6 and stay inside the 7 rows.
  const MORE = { a: "00000f11130d00", b: "10101e11111e00", c: "00000f10100f00", d: "01010f11110f00", e: "00000e1f100f00", f: "06081c08080800", g: "00000f110f010e", h: "10101619111100", i: "04000c04040e00", j: "0200060202020c",
    k: "101012141c1200", l: "0c040404040e00", m: "00001a15151100", n: "00001619111100", o: "00000e11110e00", p: "00001e111e1010", q: "00000f110f0101", r: "00001619101000", s: "00000f18031e00", t: "08081c08080600",
    u: "00001111130d00", v: "000011110a0400", w: "00001115150a00", x: "0000120c0c1200", y: "000011110f010e", z: "00001f02081f00",
    $: "040f140e051e04", ">": "08040201020408", "<": "02040810080402", "*": "0004150e150400", _: "0000000000001f", "#": "0a0a1f0a1f0a0a", "@": "0e11010d15150e", '"': "0a0a0a00000000",
    "[": "0e08080808080e", "]": "0e02020202020e", "{": "02040408040402", "}": "08040402040408", "~": "00000815020000", "|": "04040404040404", "&": "0c12140815120d", ";": "000c0c000c0408", "\\": "10100804020101" };
  const rowsOf = {}, rowsMore = {};
  const glyph = (ch, mono) => rowsOf[ch] || (FONT[ch] ? (rowsOf[ch] = FONT[ch].match(/../g).map((h) => parseInt(h, 16))) : !mono || !MORE[ch] ? null : rowsMore[ch] || (rowsMore[ch] = MORE[ch].match(/../g).map((h) => parseInt(h, 16))));
  const textWidth = (str, size) => String(str).length * 6 * (size || 1) - (size || 1);
  // text(x, y, "WORDS", { size: 1 | 2 | 3, color, align: "center" | "left" | "right", box: colour, border: colour, world: bool, mono: bool }). y is the top of the letters.
  // Words are drawn in capitals unless mono is true: then they are drawn as written, lowercase and code marks ($ > _ { } and so on) included, for file names and shell lines.
  function text(x, y, str, o) {
    o = o || {}; const size = o.size || 1, mono = !!o.mono; str = mono ? String(str) : String(str).toUpperCase(); const w = textWidth(str, size);
    if (o.world) { x = sx(x); y = sy(y); }
    let x0 = Math.round(o.align === "left" ? x : o.align === "right" ? x - w : x - w / 2); y = Math.round(y);
    if (o.box) {
      const pad = 3 * size > 4 ? 4 : 3;
      for (let j = y - pad; j < y + 7 * size + pad; j++) for (let i = x0 - pad - 1; i < x0 + w + pad + 1; i++) put(i, j, (o.border && (j === y - pad || j === y + 7 * size + pad - 1 || i === x0 - pad - 1 || i === x0 + w + pad)) ? o.border : o.box);
    }
    for (const ch of str) {
      const g = glyph(ch, mono);
      if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c)) for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) put(x0 + c * size + dx, y + r * size + dy, o.color || "#ffffff");
      x0 += 6 * size;
    }
  }
  // panel: the caption plate at the top of the frame. A small row, and an optional big row under it (keep the big row to 14 characters).
  function panel(small, big, o) {
    o = o || {}; const y = o.y === undefined ? 16 : o.y, box = o.box || "#0d1024", border = o.border || "#3a4688";
    const w = Math.max(textWidth(small, 1), big ? textWidth(big, 2) : 0) + 14, h = big ? 34 : 15, x0 = Math.round(W / 2 - w / 2);
    for (let j = y - 4; j < y - 4 + h; j++) for (let i = x0; i < x0 + w; i++) put(i, j, j === y - 4 || j === y - 5 + h || i === x0 || i === x0 + w - 1 ? border : box);
    text(W / 2, y, small, { size: 1, color: o.dim || "#ffd27a" });
    if (big) text(W / 2, y + 12, big, { size: 2, color: o.color || "#ffffff" });
  }
  // counter: a boxed number with a label, for the one figure the film is about
  function counter(x, y, label, value, o) {
    o = o || {}; const w = Math.max(textWidth(label, 1), textWidth(value, 2)) + 12, x0 = Math.round(x - w / 2);
    for (let j = y - 4; j < y + 30; j++) for (let i = x0; i < x0 + w; i++) put(i, j, j === y - 4 || j === y + 29 || i === x0 || i === x0 + w - 1 ? (o.border || "#3a4688") : "#0d1024");
    text(x, y, label, { size: 1, color: o.dim || "#8fa3ff" }); text(x, y + 11, value, { size: 2, color: o.color || "#ffe14d" });
  }
  // big numbers in words people can read: 1200 -> "1,200", 3.2e9 -> "3.2 BILLION"
  function num(v) { const a = Math.abs(v); if (a >= 1e12) return (v / 1e12).toFixed(a >= 1e13 ? 0 : 1) + " TRILLION"; if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + " BILLION"; if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + " MILLION"; return Math.round(v).toLocaleString("en-US"); }

  // memo(key, fn): compute something once and keep it for the whole film (a terrain line, a star map). Only for things that never change with f.
  const store = new Map();
  const memo = (key, fn) => { let v = store.get(key); if (v === undefined) { v = fn(); store.set(key, v); } return v; };
  function begin() { cam = { x: W / 2, y: H / 2, z: 1 }; shakeX = 0; shakeY = 0; maskFn = null; }
  function bind(T) {
    P.T = T; const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
    P.L = (n) => T.lines[cl(n, 1, T.lines.length) - 1];
    // at(n, "word"): the frame that word of line n is spoken (P.W is the canvas width, so this one is called at)
    P.at = (n, w, nth) => { const L = P.L(n), hits = L.words.filter((x) => norm(x.w) === norm(w)); return (hits[nth || 0] || hits[0] || { f: L.f0 }).f; };
  }

  const P = { W, H, FPS, buf, cl, clamp: cl, rad, hash, hash2, lerp, ease, pop, noise, fbm, rgb, mix, ramp, dither, step, put, add, fill, backdrop, tone, buf32, pack, bayer: BAYERF, masked: () => maskFn, mask, zoom: () => cam.z, clear, shade, fade, camera, camKeys, sx, sy, wx, wy, shake, dot, rect, frame, disc, ring, line, glow, sprite, each, stars, text, textWidth, glyph, tex, panel, counter, num, memo, begin, bind };
  root.P = P;
})(typeof window !== "undefined" ? window : globalThis);
