// Shaded shapes, faces and characters for the pixel kit, after how Science in 8bit draws: big rounded forms with a
// dark outline, three or four tones blended by ordered dithering, light from the upper left, then a face on top.
// A shape is a signed distance function that knows its own bounds, so shapes can be merged or cut and still be drawn
// by visiting only the pixels they can touch. That is what makes this fast enough to play live.
(function (root) {
  const P = root.P, cl = P.cl;
  const mk = (fn, bb) => { fn.bb = bb; return fn; };
  const uni = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const S = {
    circle: (cx, cy, r) => mk((x, y) => { const dx = x - cx, dy = y - cy; return Math.sqrt(dx * dx + dy * dy) - r; }, [cx - r, cy - r, cx + r, cy + r]),
    ellipse: (cx, cy, rx, ry) => { const m = Math.min(rx, ry); const ix = 1 / rx, iy = 1 / ry; return mk((x, y) => { const dx = (x - cx) * ix, dy = (y - cy) * iy; return (Math.sqrt(dx * dx + dy * dy) - 1) * m; }, [cx - rx, cy - ry, cx + rx, cy + ry]); },
    box: (cx, cy, hw, hh, r) => { r = r || 0; return mk((x, y) => { const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r; const ax = qx > 0 ? qx : 0, ay = qy > 0 ? qy : 0, m = qx > qy ? qx : qy; return Math.sqrt(ax * ax + ay * ay) + (m < 0 ? m : 0) - r; }, [cx - hw, cy - hh, cx + hw, cy + hh]); },
    capsule: (ax, ay, bx, by, r) => { const bax = bx - ax, bay = by - ay, den = bax * bax + bay * bay || 1; return mk((x, y) => { const pax = x - ax, pay = y - ay; let h = (pax * bax + pay * bay) / den; h = h < 0 ? 0 : h > 1 ? 1 : h; const ex = pax - bax * h, ey = pay - bay * h; return Math.sqrt(ex * ex + ey * ey) - r; }, [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r]); },
    union: (...fs) => mk((x, y) => { let m = 1e9; for (let i = 0; i < fs.length; i++) { const d = fs[i](x, y); if (d < m) m = d; } return m; }, fs.map((f) => f.bb).reduce(uni)),
    // blend: two shapes melted together; k is how far the join reaches
    blend: (a, b, k) => mk((x, y) => { const da = a(x, y), db = b(x, y), h = cl(0.5 + (0.5 * (db - da)) / k, 0, 1); return db + (da - db) * h - k * h * (1 - h); }, uni(a.bb, b.bb)),
    cut: (a, b) => mk((x, y) => Math.max(a(x, y), -b(x, y)), a.bb),
    both: (a, b) => mk((x, y) => Math.max(a(x, y), b(x, y)), [Math.max(a.bb[0], b.bb[0]), Math.max(a.bb[1], b.bb[1]), Math.min(a.bb[2], b.bb[2]), Math.min(a.bb[3], b.bb[3])]),
  };

  let grid = new Float32Array(1 << 16);
  // shape(sdf, { ramp: [dark .. light], outline, ow, round, flat, alpha })   (a bounds array may be passed second, it is ignored: shapes know their own)
  // round is how deep the form bulges: bigger gives a flatter face with shading only near the rim.
  function shape(sdf, a, b) {
    lastThing = null; const o = (Array.isArray(a) ? b : a) || {}, bb = sdf.bb || a, z = P.zoom();
    const ramp = o.ramp || ["#888888", "#bbbbbb", "#eeeeee"], ow = o.ow === undefined ? 2 : o.ow, round = (o.round || 18) * z, outline = o.outline === undefined ? "#1b1030" : o.outline, alpha = o.alpha;
    const x0 = Math.max(0, Math.floor(P.sx(bb[0])) - 2), x1 = Math.min(P.W - 1, Math.ceil(P.sx(bb[2])) + 2), y0 = Math.max(0, Math.floor(P.sy(bb[1])) - 2), y1 = Math.min(P.H - 1, Math.ceil(P.sy(bb[3])) + 2);
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w <= 0 || h <= 0) return;
    if (w * h > grid.length) grid = new Float32Array(w * h * 2);
    const u0 = P.wx(x0 + 0.5), v0 = P.wy(y0 + 0.5), du = 1 / z;
    for (let j = 0, k = 0; j < h; j++) { const v = v0 + j * du; for (let i = 0; i < w; i++, k++) grid[k] = sdf(u0 + i * du, v) * z; }     // one distance per pixel
    if (alpha !== undefined && alpha < 1) return slow(x0, y0, w, h, ramp, outline, ow, round, o.flat, alpha);
    // the fast path: colours packed once, written straight into the frame
    const cols = ramp.map((c) => P.pack(P.rgb(c))), n = cols.length - 1, flat = o.flat ? cols[n] : 0, outCol = outline ? P.pack(P.rgb(outline)) : 0, buf32 = P.buf32, W = P.W, bayer = P.bayer, mask = P.masked(), invR = 1 / round;
    for (let j = 0; j < h; j++) { const y = y0 + j, row = y * W + x0, by = (y & 3) * 4; for (let i = 0; i < w; i++) {
      const k = j * w + i, d = grid[k];
      if (d > 0 || (mask && !mask(x0 + i, y))) continue;
      if (outline && d > -ow) { buf32[row + i] = outCol; continue; }
      if (o.flat) { buf32[row + i] = flat; continue; }
      let gx = grid[i < w - 1 ? k + 1 : k] - grid[i > 0 ? k - 1 : k], gy = grid[j < h - 1 ? k + w : k] - grid[j > 0 ? k - w : k];
      const gl = Math.sqrt(gx * gx + gy * gy) || 1, depth = d < -round ? 1 : -d * invR;
      let t = 0.62 + ((gx * -0.5 + gy * -0.85) / gl) * 0.5 * (1 - depth * depth) + 0.1 * depth;          // light from the upper left
      t = (t < 0 ? 0 : t > 0.9999 ? 0.9999 : t) * n; const q = t | 0;
      buf32[row + i] = bayer[by + ((x0 + i) & 3)] < t - q ? cols[q + 1] : cols[q];
    } }
  }
  function slow(x0, y0, w, h, ramp, outline, ow, round, flat, alpha) {                                      // see-through shapes blend, so they take the careful route
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, d = grid[k]; if (d > 0) continue; const x = x0 + i, y = y0 + j;
      if (outline && d > -ow) { P.put(x, y, outline, alpha); continue; }
      if (flat) { P.put(x, y, ramp[ramp.length - 1], alpha); continue; }
      let gx = grid[i < w - 1 ? k + 1 : k] - grid[i > 0 ? k - 1 : k], gy = grid[j < h - 1 ? k + w : k] - grid[j > 0 ? k - w : k]; const gl = Math.hypot(gx, gy) || 1;
      const depth = d < -round ? 1 : -d / round, t = 0.62 + ((gx * -0.5 + gy * -0.85) / gl) * 0.5 * (1 - depth * depth) + 0.1 * depth;
      P.put(x, y, P.step(ramp, t < 0 ? 0 : t > 1 ? 1 : t, x, y), alpha);
    }
  }
  // spot: a soft dithered patch (a highlight, a blush, a shadow on the floor)
  function spot(cx, cy, rx, ry, color, strength) {
    const k = strength === undefined ? 0.8 : strength, c = P.rgb(color);
    const x0 = Math.max(0, Math.floor(P.sx(cx - rx))), x1 = Math.min(P.W - 1, Math.ceil(P.sx(cx + rx))), y0 = Math.max(0, Math.floor(P.sy(cy - ry))), y1 = Math.min(P.H - 1, Math.ceil(P.sy(cy + ry)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = (P.wx(x + 0.5) - cx) / rx, dy = (P.wy(y + 0.5) - cy) / ry, d = dx * dx + dy * dy; if (d < 1 && P.dither(x, y, (1 - d) * k)) P.put(x, y, c); }
  }
  // face(cx, cy, { s, eyes: "open" | "happy" | "squint" | "shut" | "wide" | "sad", mouth: "smile" | "o" | "open" | "flat" | "wave" | "grin" | "none",
  //                brows: "none" | "soft" | "up" | "angry" | "worried", look: [dx, dy], f, blush, gap })
  function face(cx, cy, o) {
    o = o || {}; const s = o.s || 1, f = o.f || 0, gap = (o.gap || 17) * s, r = 7.5 * s, ink = o.ink || "#1b1030", look = o.look || [0, 0];
    let eyes = o.eyes || "open"; if ((eyes === "open" || eyes === "wide") && Math.floor(f) % 96 < 5) eyes = "shut";
    for (const side of [-1, 1]) {
      const ex = cx + side * gap, ey = cy;
      if (eyes === "open" || eyes === "wide" || eyes === "sad") {
        const rr = eyes === "wide" ? r * 1.22 : r, px = ex + look[0] * 2.6 * s, py = ey + look[1] * 2.6 * s;
        shape(S.circle(ex, ey, rr), { ramp: ["#ffffff"], flat: true, outline: ink, ow: 1.5 });
        shape(S.circle(px, py, rr * 0.58), { ramp: [ink], flat: true, outline: null });
        P.rect(px - rr * 0.44, py - rr * 0.48, Math.max(1, rr * 0.36), Math.max(1, rr * 0.36), "#ffffff");
        if (rr > 6) P.rect(px + rr * 0.16, py + rr * 0.18, Math.max(1, rr * 0.18), Math.max(1, rr * 0.18), "#ffffff", 0.7);
        if (eyes === "sad") P.rect(ex - rr, ey - rr - 1, rr * 2, rr * 0.7, o.lid || "#f8c9a0");
      } else if (eyes === "shut") P.rect(ex - r, ey, r * 2, 2 * s, ink);
      else if (eyes === "happy") { for (let i = -r; i <= r; i += 0.5) P.rect(ex + i, ey + (i * i) / (r * 1.3) - r * 0.5, 1.2, 2.2 * s, ink); }
      else if (eyes === "squint") { for (let i = 0; i <= r * 1.5; i += 0.5) { P.rect(ex - side * (i - r * 0.6), ey - i * 0.55, 1.2, 2 * s, ink); P.rect(ex - side * (i - r * 0.6), ey + i * 0.55, 1.2, 2 * s, ink); } }
      const br = o.brows || "none";
      if (br !== "none") { const tilt = br === "angry" ? side * 3 : br === "worried" ? -side * 3 : 0, lift = br === "up" ? 4 : 0, by = ey - r - (5 + lift) * s; P.line(ex - 6 * s, by + tilt * s, ex + 6 * s, by - tilt * s, ink); P.line(ex - 6 * s, by + tilt * s + 1, ex + 6 * s, by - tilt * s + 1, ink); }
    }
    const my = cy + 13 * s, m = o.mouth || "smile";
    if (m === "smile" || m === "grin") for (let i = -7 * s; i <= 7 * s; i += 0.5) P.rect(cx + i, my + 3.5 * s - (i * i) / (14 * s), 1.2, 2 * s, ink);
    if (m === "grin") { shape(S.both(S.ellipse(cx, my + 1 * s, 8 * s, 7 * s), S.box(cx, my + 6 * s, 9 * s, 5 * s, 0)), { ramp: ["#ffffff"], flat: true, outline: ink, ow: 1.5 }); }
    if (m === "flat") P.rect(cx - 6 * s, my, 12 * s, 2 * s, ink);
    if (m === "wave") for (let i = -7 * s; i <= 7 * s; i += 0.5) P.rect(cx + i, my + Math.sin(i / (2.2 * s)) * 1.6 * s, 1.2, 2 * s, ink);
    if (m === "o") shape(S.ellipse(cx, my + 2 * s, 4.5 * s, 5.5 * s), { ramp: ["#5a1b2a"], flat: true, outline: ink, ow: 1.5 });
    if (m === "open") { shape(S.ellipse(cx, my + 4 * s, 9 * s, 8 * s), { ramp: ["#5a1b2a"], flat: true, outline: ink, ow: 1.5 }); spot(cx, my + 9 * s, 5 * s, 3 * s, "#ff7d8e", 1); }
    if (o.blush !== false) { spot(cx - gap - 9 * s, cy + 11 * s, 7 * s, 4 * s, o.blushColor || "#ff8a9a", 0.7); spot(cx + gap + 9 * s, cy + 11 * s, 7 * s, 4 * s, o.blushColor || "#ff8a9a", 0.7); }
  }

  // ---- words ----
  // label: big outlined words in the scene. Words in o.hi are drawn in the highlight colour. Each distinct label is drawn once and kept.
  // label(x, y, "DON'T SWALLOW", { size: 3, color: "#fff", hi: ["SWALLOW"], hiColor: "#ffd23a", outline: "#1b1030", align: "center" })
  // Capitals by default. { mono: true } draws the words as written (lowercase, $ > _ { } and the like) for file names and shell lines:
  // label(x, y, "$ ollama serve", { size: 2, mono: true })
  const labels = new Map();
  // Words already written in this frame. A label that would land on another is moved one row down or up; if there is no free row a small
  // one is left out. Nothing a scene writes can print two labels on top of each other. faults counts what a check should send back.
  const placed = [], faults = { dropped: 0, cut: 0, tiny: 0 };
  const begin0 = P.begin; P.begin = () => { begin0(); placed.length = 0; faults.dropped = 0; faults.cut = 0; faults.tiny = 0; };
  const hiKey = (w) => String(w).toUpperCase().replace(/[^A-Z0-9:]/g, "");
  function label(x, y, str, o) {
    o = o || {}; const size = o.size || 2, out = o.outline === undefined ? "#1b1030" : o.outline, mono = !!o.mono, words = (mono ? String(str) : String(str).toUpperCase()).split(" ");
    const hi = (o.hi || []).map(hiKey), key = [str, size, out, o.color, o.hiColor, hi.join(","), mono ? "mono" : ""].join("|");
    let bm = labels.get(key);
    if (!bm) {
      const t = out ? Math.max(1, Math.round(size * 0.6)) : 0, tw = P.textWidth(words.join(" "), size), w = tw + t * 2 + 2, h = 7 * size + t * 2 + 3, px = [];
      const mark = (ox, oy, s, col) => { let cx = 0; for (const ch of s) { const g = P.glyph(ch, mono); if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (16 >> c)) for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) px.push([ox + cx + c * size + dx, oy + r * size + dy, col]); cx += 6 * size; } };
      const cells = new Map();
      const stamp = (list) => { for (const [ax, ay, col] of list) cells.set(ay * 4096 + ax, col); };
      if (out) { const oc = P.rgb(out); for (let dy = -t; dy <= t + 1; dy++) for (let dx = -t; dx <= t; dx++) { px.length = 0; mark(t + dx, t + dy, words.join(" "), oc); stamp(px); } }
      let wx0 = 0;
      for (const wd of words) { px.length = 0; mark(t + wx0, t, wd, P.rgb(hi.includes(mono ? hiKey(wd) : wd.replace(/[^A-Z0-9:]/g, "")) ? (o.hiColor || "#ffd23a") : (o.color || "#ffffff"))); stamp(px); wx0 += (wd.length + 1) * 6 * size; }
      bm = { w, h, t, tw, cells: [...cells.entries()].map(([k, col]) => [k % 4096, Math.floor(k / 4096), col]) };
      if (labels.size > 400) labels.clear();
      labels.set(key, bm);
    }
    const x0 = Math.round(o.align === "left" ? x : o.align === "right" ? x - bm.tw : x - bm.tw / 2) - bm.t; let y0 = Math.round(y) - bm.t;
    if (!o.free && !(o.alpha !== undefined && o.alpha < 0.3)) {
      const hits = (yy) => placed.some((b) => !(b.key === key && b.x0 === x0 && b.y0 === yy) && x0 < b.x0 + b.w - 2 && x0 + bm.w > b.x0 + 2 && yy < b.y0 + b.h - 2 && yy + bm.h > b.y0 + 2);
      if (hits(y0)) {
        const row = [1, -1, 2, -2].map((k) => y0 + k * (bm.h + 1)).find((yy) => yy >= 100 && yy + bm.h <= P.H - 8 && !hits(yy));
        if (row !== undefined) y0 = row; else { faults.dropped++; if (size <= 2) return; }
      }
      const mid = x0 + bm.w / 2;
      if (mid > 0 && mid < P.W && (x0 < -bm.w * 0.2 || x0 + bm.w > P.W + bm.w * 0.2)) faults.cut++;
      if (size < 2 && !o.kit && String(str).length > 12) faults.tiny++;
      placed.push({ key, x0, y0, w: bm.w, h: bm.h });
    }
    for (let i = 0; i < bm.cells.length; i++) { const c = bm.cells[i]; P.put(x0 + c[0], y0 + c[1], c[2], o.alpha); }
  }
  // dissolve(p): a blocky pixel dissolve. With p from 0 to 1, more and more 4 x 4 blocks pass the mask.
  const dissolve = (p) => P.mask(p >= 1 ? null : (x, y) => P.hash2((x >> 2) * 1.13, (y >> 2) * 0.71) < p);

  // ---- colour ramps, dark to light ----
  const RAMP = {
    skin: ["#c27a55", "#e8a57a", "#f8c9a0", "#ffe6c8"], skinDeep: ["#5f3a26", "#8a5638", "#b0764f", "#d39a6e"], skinPale: ["#d9a184", "#f3c7ab", "#ffe4d2", "#fff3ea"],
    hairDark: ["#1c1410", "#32231b", "#4d3829"], hairBrown: ["#4a2414", "#7a3b22", "#a35a36"], hairBlond: ["#8a6a1c", "#c79a2e", "#f0c75a"], hairRed: ["#7a2a14", "#b5482a", "#e0704a"], hairGrey: ["#6f6a70", "#a29ca4", "#d6d1d8"],
    orange: ["#a94e1c", "#dc7a2a", "#f5a53e", "#ffd075"], red: ["#8e2019", "#c93a2c", "#ee5d47", "#ff9479"], blue: ["#1f3f8f", "#3566c9", "#5b8ff0", "#9cc0ff"], green: ["#1d6b3a", "#2f9b55", "#55c97a", "#9af0b0"],
    purple: ["#4a2d8f", "#6f48c9", "#9670ee", "#c6adff"], navy: ["#141a33", "#27335c", "#3f5088", "#6379b5"], pink: ["#a83a6a", "#e0608f", "#ff8fb4", "#ffc4d8"], yellow: ["#b88a00", "#e6b417", "#ffd23a", "#fff3b0"],
    teal: ["#12615f", "#1f9a92", "#49cfc2", "#a6f2e6"], white: ["#b9b6cc", "#e6e3f2", "#ffffff"], grey: ["#555d70", "#8a93a6", "#c2cada", "#f4f7ff"], brown: ["#5d3a22", "#8a5a33", "#b98250", "#d9a56e"], dark: ["#1f2540", "#313a63", "#46538a"],
  };

  // person(cx, feetY, s, { shirt, hair, skin, hairStyle: "short" | "long" | "bun" | "curly" | "bald" | "cap", pose: "stand" | "walk" | "run" | "up" | "point" | "shrug" | "think",
  //   eyes, mouth, brows, look, lookY, f, hop, sweat, glasses, hat: ramp, collar: bool, stripe: colour })
  // About 170 tall at s = 1. Feet stand on (cx, feetY). This is the default human; give each film's people different hair, skin and shirts.
  function person(cx, fy, s, o) {
    o = o || {}; const f = o.f || 0, sh = o.shirt || RAMP.orange, skin = o.skin || RAMP.skin, hair = o.hair || RAMP.hairDark, pose = o.pose || "stand", look = o.look || 0, ink = "#1b1030";
    const moving = pose === "walk" || pose === "run", sw = moving ? Math.sin(f * (pose === "run" ? 0.75 : 0.5)) : 0;
    const y = fy - (moving ? Math.abs(sw) * (pose === "run" ? 7 : 4) * s : Math.sin(f * 0.11 + cx) * 1.3 * s) - (o.hop || 0), lean = pose === "run" ? 6 * s : 0;
    spot(cx, fy + 2, 34 * s, 6 * s, "#000000", 0.45);
    for (const sd of [-1, 1]) {                                                         // legs, then shoes with a sole
      const lx = cx + sd * 11 * s + sd * sw * 7 * s, lift = sd * sw > 0 ? 5 * s * Math.abs(sw) : 0;
      shape(S.box(lx, fy - 15 * s - lift, 8 * s, 12 * s, 4 * s), { ramp: o.pants || RAMP.dark, round: 6 * s });
      shape(S.box(lx + 2 * s, fy - 4 * s - lift, 10.5 * s, 5 * s, 3 * s), { ramp: o.shoes || ["#3b2a22", "#6a4a38", "#8f6a50"], round: 4 * s });
      P.rect(lx - 8 * s, fy - 1 * s - lift, 21 * s, 1.5 * s, "#f4f1ea");
    }
    const ay = y - 70 * s;
    const arm = (sd) => {                                                              // upper arm in the shirt, forearm and hand in skin
      let ex = cx + sd * 33 * s, ey = ay + 34 * s + sd * sw * 9 * s, mx, my;
      if (pose === "up") { ex = cx + sd * 40 * s; ey = ay - 46 * s; }
      if (pose === "shrug") { ex = cx + sd * 46 * s; ey = ay + 4 * s; }
      if (pose === "point" && sd === (o.pointSide || 1)) { ex = cx + sd * 56 * s; ey = ay - 6 * s; }
      if (pose === "think" && sd === 1) { ex = cx + 14 * s; ey = ay - 22 * s; }
      mx = cx + sd * 24 * s + (ex - cx - sd * 24 * s) * 0.55 + lean; my = ay + (ey - ay) * 0.55;
      shape(S.capsule(cx + sd * 24 * s + lean, ay, mx, my, 8 * s), { ramp: sh, round: 7 * s });
      shape(S.capsule(mx, my, ex + lean, ey, 6 * s), { ramp: skin, round: 6 * s });
      shape(S.circle(ex + lean, ey, 7.5 * s), { ramp: skin, round: 6 * s });
    };
    arm(-1);
    shape(S.box(cx + lean, y - 47 * s, 26 * s, 31 * s, 13 * s), { ramp: sh, round: 16 * s });                     // body
    if (o.stripe) P.rect(cx + lean - 24 * s, y - 50 * s, 48 * s, 7 * s, o.stripe, 0.9);
    const fit = o.outfit || "shirt", bx = cx + lean;
    if (fit === "suit") {                                                              // a white shirt front, a tie, lapels
      for (let i = 0; i < 12; i++) P.rect(bx - (12 - i) * 0.95 * s, y - 77 * s + i * 2.2 * s, (12 - i) * 1.9 * s, 2.2 * s + 1, "#f6f6f2");
      const tie = o.tie || "#c8321f", long = o.tieLong ? 46 : 30; P.rect(bx - 3.5 * s, y - 76 * s, 7 * s, 6 * s, tie); P.rect(bx - 2.5 * s, y - 70 * s, 5 * s, long * s, tie); P.rect(bx - 3.5 * s, y - 70 * s + (long - 8) * s, 7 * s, 6 * s, tie);
      P.line(bx - 12 * s, y - 77 * s, bx - 2 * s, y - 50 * s, ink); P.line(bx + 12 * s, y - 77 * s, bx + 2 * s, y - 50 * s, ink);
    } else if (fit === "jacket") {                                                     // open over a tee
      P.rect(bx - 8 * s, y - 77 * s, 16 * s, 56 * s, o.inner || "#f0f0ee"); P.line(bx - 8 * s, y - 77 * s, bx - 8 * s, y - 21 * s, ink); P.line(bx + 8 * s, y - 77 * s, bx + 8 * s, y - 21 * s, ink);
    } else if (fit === "hoodie") { P.rect(bx - 7 * s, y - 74 * s, 2 * s, 20 * s, "#f4f4f4"); P.rect(bx + 5 * s, y - 74 * s, 2 * s, 20 * s, "#f4f4f4"); P.rect(bx - 16 * s, y - 34 * s, 32 * s, 2 * s, ink, 0.4); }
    else if (fit === "tee") P.rect(bx - 9 * s, y - 78 * s, 18 * s, 3 * s, skin[1]);
    else if (o.collar !== false) { P.line(cx + lean - 9 * s, y - 77 * s, cx + lean, y - 66 * s, ink); P.line(cx + lean + 9 * s, y - 77 * s, cx + lean, y - 66 * s, ink); }
    P.rect(cx + lean - 25 * s, y - 20 * s, 50 * s, 2 * s, ink, 0.5);
    arm(1);
    shape(S.box(cx + lean, y - 80 * s, 8 * s, 6 * s, 3 * s), { ramp: skin, round: 5 * s, ow: 1.5 });              // neck
    const hx = cx + lean * 1.4, hy = y - 108 * s;
    if (fit === "hoodie") shape(S.ellipse(hx, hy + 22 * s, 36 * s, 22 * s), { ramp: sh, round: 12 * s });
    for (const sd of [-1, 1]) shape(S.ellipse(hx + sd * 40 * s, hy + 4 * s, 7 * s, 9 * s), { ramp: skin, round: 5 * s });      // ears
    shape(S.ellipse(hx, hy, 41 * s, 37 * s), { ramp: skin, round: 24 * s });                                       // head
    const st = o.hairStyle || "short";
    if (st === "long" || st === "bun") for (const sd of [-1, 1]) shape(S.box(hx + sd * 36 * s, hy + 14 * s, 9 * s, 30 * s, 8 * s), { ramp: hair, round: 8 * s });
    if (st === "bun") shape(S.circle(hx, hy - 46 * s, 15 * s), { ramp: hair, round: 9 * s });
    if (st !== "bald") {
      const fringe = st === "curly" ? S.union(S.circle(hx - 26 * s, hy - 26 * s, 15 * s), S.circle(hx - 6 * s, hy - 36 * s, 16 * s), S.circle(hx + 16 * s, hy - 34 * s, 16 * s), S.circle(hx + 32 * s, hy - 20 * s, 13 * s), S.circle(hx - 38 * s, hy - 10 * s, 11 * s))
        : st === "afro" ? S.cut(S.circle(hx, hy - 16 * s, 52 * s), S.ellipse(hx, hy + 14 * s, 37 * s, 34 * s))
        : st === "swoop" ? S.union(S.both(S.ellipse(hx, hy - 6 * s, 45 * s, 38 * s), S.box(hx, hy - 34 * s, 60 * s, 20 * s, 8 * s)), S.ellipse(hx + 12 * s, hy - 38 * s, 38 * s, 15 * s), S.circle(hx + 40 * s, hy - 22 * s, 12 * s), S.circle(hx - 40 * s, hy - 8 * s, 9 * s))
        : st === "crop" ? S.both(S.ellipse(hx, hy - 4 * s, 43 * s, 36 * s), S.box(hx, hy - 38 * s, 60 * s, 13 * s, 6 * s))
        : st === "slick" ? S.union(S.both(S.ellipse(hx, hy - 8 * s, 44 * s, 38 * s), S.box(hx, hy - 37 * s, 60 * s, 17 * s, 8 * s)), S.box(hx - 38 * s, hy - 12 * s, 6 * s, 12 * s, 5 * s), S.box(hx + 38 * s, hy - 12 * s, 6 * s, 12 * s, 5 * s))
        : st === "messy" ? S.union(S.both(S.ellipse(hx, hy - 6 * s, 44 * s, 37 * s), S.box(hx, hy - 33 * s, 60 * s, 20 * s, 8 * s)), S.circle(hx - 24 * s, hy - 38 * s, 11 * s), S.circle(hx - 3 * s, hy - 45 * s, 12 * s), S.circle(hx + 20 * s, hy - 41 * s, 11 * s), S.circle(hx + 36 * s, hy - 27 * s, 9 * s), S.circle(hx - 38 * s, hy - 22 * s, 8 * s))
        : st === "balding" ? S.union(S.box(hx - 38 * s, hy - 8 * s, 7 * s, 14 * s, 5 * s), S.box(hx + 38 * s, hy - 8 * s, 7 * s, 14 * s, 5 * s))
        : S.both(S.ellipse(hx, hy - 6 * s, 44 * s, 37 * s), S.union(S.box(hx - look * 2 * s, hy - 33 * s, 60 * s, 21 * s, 8 * s), S.box(hx - 30 * s, hy - 16 * s, 12 * s, 14 * s, 6 * s)));
      shape(fringe, { ramp: hair, round: 10 * s });
      if (st !== "balding") spot(hx - 14 * s, hy - 27 * s, 12 * s, 4 * s, hair[hair.length - 1], 0.75);
    }
    if (st === "cap" || o.hat) { const hr = o.hat || RAMP.red; shape(S.both(S.ellipse(hx, hy - 12 * s, 44 * s, 34 * s), S.box(hx, hy - 36 * s, 60 * s, 20 * s, 6 * s)), { ramp: hr, round: 12 * s }); shape(S.box(hx + (look || 1) * 30 * s, hy - 19 * s, 22 * s, 4 * s, 3 * s), { ramp: hr, round: 4 * s }); }
    if (o.beard) shape(S.both(S.ellipse(hx, hy + 2 * s, 41 * s, 37 * s), S.box(hx + look * 3 * s, hy + 31 * s, 34 * s, 13 * s, 8 * s)), { ramp: o.beard, round: 10 * s, ow: 1.5 });
    face(hx + look * 5 * s, hy + 7 * s, { s: s * 0.95, f: f + cx, eyes: o.eyes, mouth: o.mouth, brows: o.brows || "soft", look: [look, o.lookY || 0], lid: skin[2] });
    if (o.tag && o.tag !== true && s >= 0.3) label(Math.round(P.sx(cx)), Math.round(P.sy(fy + 14 * s)), o.tag, { size: 1, color: "#ffffff", kit: true });
    P.rect(hx + look * 5 * s - 1, hy + 13 * s, 3 * s, 2 * s, skin[0], 0.8);                                         // nose
    if (o.glasses) { const gx = hx + look * 5 * s, gy = hy + 6 * s; for (const sd of [-1, 1]) { P.frame(gx + sd * 16.5 * s - 12 * s, gy - 11 * s, 24 * s, 21 * s, ink); P.frame(gx + sd * 16.5 * s - 11 * s, gy - 10 * s, 22 * s, 19 * s, ink); P.rect(gx + sd * 28 * s - (sd < 0 ? 10 * s : 0), gy - 4 * s, 10 * s, 2 * s, ink); } P.rect(gx - 5 * s, gy - 3 * s, 10 * s, 2 * s, ink); }
    if (o.sweat) shape(S.ellipse(hx + 38 * s, hy - 16 * s + ((f * 0.8) % 14), 4 * s, 6 * s), { ramp: ["#5aa7ff", "#bfe2ff"], round: 3, ow: 1.5 });
  }

  // Well-known public figures as friendly 8-bit caricatures: hair, glasses and clothes they are known for. celeb("musk", x, feetY, s, { pose, eyes, mouth, tag: true })
  const TAN = ["#b8672f", "#e0914f", "#f5b97c", "#ffd9ae"], MID = ["#8a5a3c", "#b07a54", "#cf9b72", "#e8bd96"], BLACK = ["#0d0d12", "#1b1b24", "#2f2f3c", "#4a4a5c"], GREYTEE = ["#5d6068", "#8a8d96", "#b4b7bf", "#dcdee4"], WHITEHAIR = ["#b9b6c2", "#e3e1ea", "#ffffff"];
  const FAMOUS = {
    altman: { name: "SAM ALTMAN", hair: RAMP.hairBrown, hairStyle: "messy", skin: RAMP.skinPale, outfit: "tee", shirt: ["#3d4a5c", "#5a6b82", "#7f93ad", "#b3c3d8"] },
    amodei: { name: "DARIO AMODEI", hair: RAMP.hairDark, hairStyle: "curly", glasses: true, skin: RAMP.skin, outfit: "jacket", shirt: RAMP.navy, inner: "#dfe6f5" },
    musk: { name: "ELON MUSK", hair: RAMP.hairDark, hairStyle: "short", skin: RAMP.skinPale, outfit: "jacket", shirt: BLACK, inner: "#15151c" },
    trump: { name: "DONALD TRUMP", hair: RAMP.hairBlond, hairStyle: "swoop", skin: TAN, outfit: "suit", shirt: RAMP.navy, tie: "#d0281c", tieLong: true },
    zuckerberg: { name: "MARK ZUCKERBERG", hair: RAMP.hairBrown, hairStyle: "crop", skin: RAMP.skinPale, outfit: "tee", shirt: GREYTEE },
    bezos: { name: "JEFF BEZOS", hairStyle: "bald", skin: RAMP.skin, outfit: "jacket", shirt: RAMP.navy, inner: "#f4f4f4" },
    jobs: { name: "STEVE JOBS", hair: RAMP.hairGrey, hairStyle: "crop", glasses: true, beard: RAMP.hairGrey, skin: RAMP.skin, outfit: "tee", shirt: BLACK, pants: RAMP.blue },
    gates: { name: "BILL GATES", hair: RAMP.hairGrey, hairStyle: "short", glasses: true, skin: RAMP.skinPale, outfit: "shirt", shirt: RAMP.blue },
    huang: { name: "JENSEN HUANG", hair: RAMP.hairGrey, hairStyle: "short", glasses: true, skin: RAMP.skin, outfit: "jacket", shirt: BLACK, inner: "#15151c" },
    nadella: { name: "SATYA NADELLA", hair: RAMP.hairGrey, hairStyle: "balding", glasses: true, skin: MID, outfit: "tee", shirt: RAMP.navy },
    pichai: { name: "SUNDAR PICHAI", hair: RAMP.hairDark, hairStyle: "short", glasses: true, beard: RAMP.hairDark, skin: MID, outfit: "tee", shirt: GREYTEE },
    cook: { name: "TIM COOK", hair: RAMP.hairGrey, hairStyle: "slick", glasses: true, skin: RAMP.skinPale, outfit: "tee", shirt: BLACK },
    biden: { name: "JOE BIDEN", hair: WHITEHAIR, hairStyle: "slick", skin: RAMP.skinPale, outfit: "suit", shirt: RAMP.navy, tie: "#2f5fd0" },
    obama: { name: "BARACK OBAMA", hair: RAMP.hairDark, hairStyle: "crop", skin: RAMP.skinDeep, outfit: "suit", shirt: ["#1c1e26", "#2e313d", "#474b5c"], tie: "#2f5fd0" },
    swift: { name: "TAYLOR SWIFT", hair: RAMP.hairBlond, hairStyle: "long", skin: RAMP.skinPale, outfit: "tee", shirt: RAMP.red },
  };
  const celeb = (key, cx, fy, s, o) => { const c = FAMOUS[key] || {}; o = o || {}; person(cx, fy, s, Object.assign({}, c, o, { tag: o.tag === true ? c.name : o.tag })); };

  // thing(sdf, { ramp, round }, faceOptions): any object given a face, the way the reference channel turns its subject into a character.
  // The face sits at faceOptions.at = [x, y] (default: the middle of the shape, a little above centre).
  // A thing drawn smaller than about a third of its full size (popping in from nothing) is remembered, so the name label a cast helper
  // pins under it straight afterwards (P.wl at the same x) is left out instead of floating over a speck.
  let lastThing = null;
  function thing(sdf, style, fo) {
    shape(sdf, style); fo = fo || {}; const bb = sdf.bb, at = fo.at || [(bb[0] + bb[2]) / 2, bb[1] + (bb[3] - bb[1]) * 0.42];
    face(at[0], at[1], Object.assign({ s: Math.min(bb[2] - bb[0], bb[3] - bb[1]) / 110 }, fo));
    lastThing = { x: (bb[0] + bb[2]) / 2, s: Math.sqrt(Math.max(0, (bb[2] - bb[0]) * (bb[3] - bb[1]))) / 95 };
  }
  // robot(cx, feetY, s, { f, on, mood: "smile" | "wow" | "sad", label }): a friendly computer about 180 wide and 240 tall at s = 1
  function robot(cx, fy, s, o) {
    o = o || {}; const f = o.f || 0, on = o.on !== false, navy = RAMP.navy, c = "#7fe3ff";
    spot(cx, fy + 3, 96 * s, 9 * s, "#000000", 0.5);
    shape(S.capsule(cx, fy - 205 * s, cx, fy - 236 * s, 3.5 * s), { ramp: navy, round: 3 });
    shape(S.circle(cx, fy - 240 * s, 8 * s), { ramp: on ? ["#2aa7d8", "#7fe3ff", "#e6fbff"] : navy, round: 6 * s });
    if (on) P.glow(cx, fy - 240 * s, (26 + Math.sin(f * 0.2) * 5) * s, c, 0.6);
    for (const sd of [-1, 1]) { shape(S.box(cx + sd * 52 * s, fy - 6 * s, 20 * s, 8 * s, 4 * s), { ramp: navy, round: 5 }); shape(S.box(cx + sd * 100 * s, fy - 120 * s, 9 * s, 26 * s, 8 * s), { ramp: navy, round: 6 * s }); }
    shape(S.box(cx, fy - 108 * s, 90 * s, 100 * s, 20 * s), { ramp: navy, round: 26 * s });
    for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) P.rect(cx + sd * 78 * s - 3, fy - 60 * s + i * 9 * s, 7 * s, 3 * s, "#0c1228", 0.6);          // vents
    shape(S.box(cx, fy - 138 * s, 70 * s, 52 * s, 12 * s), { ramp: on ? ["#060a18", "#0c1430", "#14204a"] : ["#1a1e2c", "#232838"], round: 30 * s });
    if (on) {
      P.glow(cx, fy - 138 * s, 90 * s, "#3f6bff", 0.16);
      const ey = fy - 148 * s, blink = (Math.floor(f) + 20) % 90 < 5, mood = o.mood || "smile";
      for (const sd of [-1, 1]) { if (blink) P.rect(cx + sd * 26 * s - 9 * s, ey, 18 * s, 3 * s, c); else if (mood === "wow") shape(S.circle(cx + sd * 26 * s, ey, 9 * s), { ramp: [c], flat: true, outline: null }); else P.rect(cx + sd * 26 * s - 7 * s, ey - 9 * s, 14 * s, 18 * s, c); }
      if (mood === "wow") shape(S.ellipse(cx, fy - 118 * s, 8 * s, 10 * s), { ramp: [c], flat: true, outline: null });
      else for (let i = -18 * s; i <= 18 * s; i += 0.5) P.rect(cx + i, fy - 112 * s - (mood === "sad" ? -1 : 1) * (i * i) / (26 * s) + (mood === "sad" ? -10 * s : 0), 1.2, 3 * s, c);
      for (let yy = fy - 186 * s; yy < fy - 90 * s; yy += 4) P.rect(cx - 66 * s, yy + ((f * 0.5) % 4), 132 * s, 1, "#000000", 0.18);
    }
    if (s >= 0.3) label(Math.round(P.sx(cx)), Math.round(P.sy(fy - 62 * s)), o.label || "AI", { size: Math.max(2, Math.round(4 * s * P.zoom())), color: "#dfe8ff", outline: "#0c1228" });
    for (let i = 0; i < 3; i++) shape(S.circle(cx - 62 * s + i * 14 * s, fy - 22 * s, 4.5 * s), { ramp: on && Math.floor(f / 7) % 3 === i ? RAMP.yellow : ["#1a2140", "#2c3760"], round: 3, ow: 1.5 });
  }
  // wl: a label pinned to a place in the scene (follows the camera)
  const wl = (x, y, str, o) => { const lt = lastThing; lastThing = null; if (lt && lt.s < 0.3 && Math.abs(lt.x - x) < 0.01) return; label(Math.round(P.sx(x)), Math.round(P.sy(y)), str, o); };
  // sparks: square confetti thrown from a point at frame t0
  const sparks = (f, cx, cy, t0, n, cols, pow) => P.each(n, (i, r) => { const t = f - t0; if (t < 0 || t > 46) return; const a = P.rad(-90 + (r(1) - 0.5) * 300), v = (1.6 + r(2) * 4.2) * (pow || 1), sz = 3 + Math.floor(r(4) * 4); P.rect(cx + Math.cos(a) * v * t, cy + Math.sin(a) * v * t + 0.11 * t * t, sz, sz, cols[i % cols.length], cl(1 - t / 46, 0, 1)); });

  // creature(kind, cx, feetY, s, { f, ramp, eyes, mouth, brows, look, hop, blush }): a cast of animals and odd beings, each about 150 tall at s = 1.
  // kinds: dino, whale, lion, cat, bear, frog, penguin, owl, octopus, ghost, alien, bunny. Films pick different ones so no two look alike.
  const KINDS = ["dino", "whale", "lion", "cat", "bear", "frog", "penguin", "owl", "octopus", "ghost", "alien", "bunny"];
  function creature(kind, cx, fy, s, o) {
    o = o || {}; const f = o.f || 0, R = RAMP, floaty = kind === "ghost" || kind === "whale" || kind === "octopus";
    const bob = Math.sin((f + cx) * 0.13) * (floaty ? 5 : 2) * s, y = fy - (o.hop || 0);
    const ramp = o.ramp || ({ dino: R.green, whale: R.blue, lion: R.yellow, cat: R.orange, bear: R.brown, frog: R.green, penguin: R.dark, owl: R.brown, octopus: R.pink, ghost: R.white, alien: R.teal, bunny: R.white })[kind] || R.purple;
    const cream = ["#d9c9a8", "#f3e6c8", "#fff8e6"], X = (v) => cx + v * s, Y = (v) => y - v * s + bob;
    const sh = (sdf, rp, rd, ow) => shape(sdf, { ramp: rp || ramp, round: (rd || 20) * s, ow: ow === undefined ? 2 : ow, outline: ow === 0 ? null : undefined });
    const fc = (x, v, k, extra) => face(X(x), Y(v), Object.assign({ s: s * (k || 1), f: f + cx, eyes: o.eyes, mouth: o.mouth, brows: o.brows, look: [o.look || 0, 0], blush: o.blush !== false }, extra || {}));
    spot(cx, fy + 3, (floaty ? 36 : 50) * s, 7 * s, "#000000", floaty ? 0.25 : 0.45);
    if (kind === "dino") {
      sh(S.capsule(X(-30), Y(30), X(-76), Y(18), 12 * s)); for (const [sx, sv] of [[-34, 66], [-22, 80], [-8, 94], [4, 112]]) sh(S.circle(X(sx), Y(sv), 8 * s), R.orange, 5);
      sh(S.box(X(-18), Y(10), 10 * s, 12 * s, 5 * s)); sh(S.box(X(16), Y(10), 10 * s, 12 * s, 5 * s));
      sh(S.blend(S.ellipse(X(0), Y(48), 40 * s, 36 * s), S.circle(X(26), Y(100), 30 * s), 24 * s), ramp, 26); sh(S.ellipse(X(6), Y(40), 20 * s, 22 * s), cream, 14, 0);
      sh(S.capsule(X(30), Y(62), X(44), Y(54), 5 * s)); fc(30, 102, 0.8);
    } else if (kind === "whale") {
      sh(S.ellipse(X(-80), Y(80), 16 * s, 10 * s)); sh(S.ellipse(X(-80), Y(54), 16 * s, 10 * s));
      sh(S.blend(S.ellipse(X(0), Y(62), 70 * s, 44 * s), S.circle(X(-58), Y(66), 18 * s), 20 * s), ramp, 34); sh(S.ellipse(X(10), Y(38), 48 * s, 15 * s), cream, 12, 0);
      sh(S.ellipse(X(-8), Y(30), 14 * s, 8 * s)); for (let i = 0; i < 6; i++) P.rect(X(18) + Math.sin(f * 0.2 + i) * (i + 1) * 1.5 * s, Y(112 + i * 7 + ((f * 0.6) % 7)), 4 * s, 4 * s, "#bfe9ff", 1 - i / 7);
      fc(34, 66, 1);
    } else if (kind === "lion") {
      sh(S.capsule(X(-28), Y(30), X(-58), Y(52), 5 * s)); sh(S.circle(X(-60), Y(56), 9 * s), R.brown, 6);
      sh(S.box(X(-16), Y(10), 9 * s, 12 * s, 5 * s)); sh(S.box(X(16), Y(10), 9 * s, 12 * s, 5 * s)); sh(S.ellipse(X(0), Y(42), 32 * s, 30 * s));
      sh(S.circle(X(0), Y(98), 47 * s), R.orange, 12); sh(S.circle(X(-26), Y(130), 10 * s)); sh(S.circle(X(26), Y(130), 10 * s)); sh(S.circle(X(0), Y(98), 32 * s), ramp, 24);
      sh(S.ellipse(X(0), Y(86), 12 * s, 8 * s), cream, 8, 0); fc(0, 102, 0.85);
    } else if (kind === "cat") {
      sh(S.capsule(X(26), Y(20), X(54), Y(62 + Math.sin(f * 0.12) * 6), 6 * s)); sh(S.ellipse(X(0), Y(36), 28 * s, 32 * s));
      sh(S.capsule(X(-22), Y(116), X(-27), Y(129), 11 * s)); sh(S.capsule(X(22), Y(116), X(27), Y(129), 11 * s)); sh(S.circle(X(0), Y(92), 36 * s), ramp, 26);
      sh(S.ellipse(X(0), Y(30), 14 * s, 18 * s), cream, 10, 0); for (const d of [-1, 1]) for (let k = 0; k < 2; k++) P.rect(X(d * 30) - (d < 0 ? 16 * s : 0), Y(84 + k * 7), 16 * s, 1.5, "#1b1030", 0.7);
      fc(0, 94, 0.9);
    } else if (kind === "bear") {
      sh(S.circle(X(-28), Y(126), 12 * s)); sh(S.circle(X(28), Y(126), 12 * s)); sh(S.ellipse(X(0), Y(42), 38 * s, 40 * s)); sh(S.ellipse(X(0), Y(36), 22 * s, 24 * s), cream, 14, 0);
      sh(S.capsule(X(-36), Y(60), X(-46), Y(36), 9 * s)); sh(S.capsule(X(36), Y(60), X(46), Y(36), 9 * s)); sh(S.circle(X(0), Y(98), 36 * s), ramp, 26);
      sh(S.ellipse(X(0), Y(86), 14 * s, 10 * s), cream, 8, 0); fc(0, 102, 0.9);
    } else if (kind === "frog") {
      sh(S.ellipse(X(-36), Y(12), 18 * s, 10 * s)); sh(S.ellipse(X(36), Y(12), 18 * s, 10 * s)); sh(S.circle(X(-24), Y(90), 17 * s)); sh(S.circle(X(24), Y(90), 17 * s));
      sh(S.ellipse(X(0), Y(46), 50 * s, 42 * s), ramp, 30); sh(S.ellipse(X(0), Y(30), 32 * s, 20 * s), cream, 14, 0); fc(0, 84, 1, { gap: 24 });
    } else if (kind === "penguin") {
      sh(S.ellipse(X(-14), Y(4), 12 * s, 6 * s), R.orange, 5); sh(S.ellipse(X(14), Y(4), 12 * s, 6 * s), R.orange, 5);
      sh(S.capsule(X(-36), Y(76), X(-48), Y(40), 8 * s)); sh(S.capsule(X(36), Y(76), X(48), Y(40), 8 * s)); sh(S.ellipse(X(0), Y(62), 38 * s, 58 * s), ramp, 30);
      sh(S.ellipse(X(0), Y(50), 25 * s, 42 * s), R.white, 18, 0); fc(0, 98, 0.85, { mouth: "none" }); sh(S.box(X(0), Y(80), 8 * s, 5 * s, 3 * s), R.orange, 5);
    } else if (kind === "owl") {
      sh(S.capsule(X(-24), Y(104), X(-30), Y(117), 9 * s)); sh(S.capsule(X(24), Y(104), X(30), Y(117), 9 * s));
      sh(S.capsule(X(-40), Y(70), X(-48), Y(36), 9 * s)); sh(S.capsule(X(40), Y(70), X(48), Y(36), 9 * s)); sh(S.ellipse(X(0), Y(58), 42 * s, 54 * s), ramp, 30);
      sh(S.ellipse(X(0), Y(42), 26 * s, 32 * s), cream, 16, 0); sh(S.circle(X(-17), Y(86), 15 * s), R.white, 10); sh(S.circle(X(17), Y(86), 15 * s), R.white, 10);
      fc(0, 86, 1.25, { mouth: "none", gap: 13.6, blush: false }); sh(S.box(X(0), Y(68), 5 * s, 6 * s, 3 * s), R.orange, 5);
    } else if (kind === "octopus") {
      for (let i = 0; i < 6; i++) sh(S.capsule(X(-40 + i * 16), Y(44), X(-52 + i * 21) + Math.sin(f * 0.1 + i * 1.3) * 7 * s, Y(8 + Math.cos(f * 0.1 + i) * 4), 8 * s));
      sh(S.ellipse(X(0), Y(84), 46 * s, 44 * s), ramp, 32); fc(0, 78, 1);
    } else if (kind === "ghost") {
      sh(S.union(S.blend(S.circle(X(0), Y(100), 38 * s), S.box(X(0), Y(58), 38 * s, 36 * s, 4 * s), 8 * s), S.circle(X(-26), Y(24), 13 * s), S.circle(X(0), Y(24), 13 * s), S.circle(X(26), Y(24), 13 * s)), ramp, 30);
      sh(S.capsule(X(-36), Y(74), X(-50), Y(64 + Math.sin(f * 0.15) * 5), 7 * s)); sh(S.capsule(X(36), Y(74), X(50), Y(64 - Math.sin(f * 0.15) * 5), 7 * s)); fc(0, 94, 1);
    } else if (kind === "alien") {
      for (const d of [-1, 1]) { sh(S.capsule(X(d * 16), Y(128), X(d * 26), Y(154), 3 * s)); sh(S.circle(X(d * 26), Y(156), 6 * s), R.yellow, 4); }
      sh(S.box(X(-10), Y(8), 7 * s, 10 * s, 4 * s)); sh(S.box(X(10), Y(8), 7 * s, 10 * s, 4 * s)); sh(S.ellipse(X(0), Y(36), 22 * s, 28 * s));
      sh(S.capsule(X(-20), Y(48), X(-34), Y(30), 5 * s)); sh(S.capsule(X(20), Y(48), X(34), Y(30), 5 * s)); sh(S.ellipse(X(0), Y(94), 46 * s, 40 * s), ramp, 30); fc(0, 92, 1.2, { gap: 22 });
    } else {                                                           // bunny, and any kind the kit does not know
      sh(S.circle(X(-28), Y(26), 9 * s), R.white, 6); sh(S.capsule(X(-14), Y(122), X(-20), Y(172), 10 * s)); sh(S.capsule(X(14), Y(122), X(20), Y(172), 10 * s));
      sh(S.capsule(X(-15), Y(128), X(-19), Y(164), 4 * s), R.pink, 4, 0); sh(S.capsule(X(15), Y(128), X(19), Y(164), 4 * s), R.pink, 4, 0);
      sh(S.ellipse(X(0), Y(36), 28 * s, 32 * s)); sh(S.circle(X(0), Y(92), 34 * s), ramp, 26); fc(0, 94, 0.9);
    }
  }

  // play(f, T, scenes, plan, hi): the film's spine. plan names one scene per narration line; a scene is called as scene(lt, n) with
  // lt = frames since line n began. A change of scene dissolves over 8 frames. Then the spoken words are drawn at the top, key words (hi) in yellow.
  function play(f, T, scenes, plan, hi) {
    let n = 1; for (let i = 1; i <= T.lines.length; i++) if (f >= P.L(i).f0) n = i;
    const id = plan[Math.min(n, plan.length) - 1], prev = n > 1 ? plan[Math.min(n - 1, plan.length) - 1] : id, since = f - P.L(n).f0;
    if (id !== prev && since < 8) { scenes[prev](f - P.L(n - 1).f0, n - 1); P.camera(P.W / 2, P.H / 2, 1); dissolve((since + 1) / 8); placed.length = 0; }
    scenes[id](since, n);
    P.mask(null); P.camera(P.W / 2, P.H / 2, 1);
    if (f > T.frames - 10) P.fade(((f - (T.frames - 10)) / 10) * 0.55, "#000000");
    let cap = null; for (const l of T.lines) for (const c of l.caps || []) if (f >= c.f0 && f < c.f1) cap = c;
    if (cap) { const t = cap.text.replace(/[.,]/g, ""), size = t.length > 17 ? 2 : 3, k = Math.min(1, (f - cap.f0 + 1) / 3); label(P.W / 2, 70 - (1 - k) * 6, t, { size, hi: hi || [], free: true }); }
  }
  Object.assign(P, { labelFaults: () => Object.assign({}, faults), S, shape, spot, face, label, wl, dissolve, RAMP, person, thing, robot, sparks, play, creature, KINDS, celeb, FAMOUS });
})(typeof window !== "undefined" ? window : globalThis);
