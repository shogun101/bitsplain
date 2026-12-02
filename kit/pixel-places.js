// Painted places for the 8-bit kit. P.place("oval") paints a whole recognisable setting once (cached like any backdrop)
// so a scene only has to add its cast and props. The floor is at y = 540 in every place.
(function (root) {
  "use strict";
  const P = root.P, R = P.RAMP, cl = P.cl;
  // one array per palette, however often it is written inline: the backdrop cache tells palettes apart by identity
  const seen = new Map(), same = (ramp) => { const k = ramp.join(); let r = seen.get(k); if (!r) { r = ramp; seen.set(k, r); } return r; };
  const T = (ramp, t) => P.tone(same(ramp), cl(t, 0, 1));
  const tex = (u, v, k) => P.tex(Math.floor(u * (k || 1)), Math.floor(v * (k || 1)));
  const h = (a, b) => P.hash2(a * 1.31 + 7.7, (b || 0) * 2.17 + 3.1);
  const SKY = ["#6fb4ee", "#93c9f5", "#bfe0fb", "#e9f5ff"], DUSK = ["#2a1b52", "#6b2f78", "#d2566a", "#ffb067"], NIGHT = ["#070619", "#11103a", "#1f1a5c", "#3a2a86"];
  const GRASS = ["#2f7a3a", "#46a04f", "#66c26b", "#9be08f"], WOOD = ["#5d3a22", "#7a4e2e", "#96673e", "#b98250"], STONE = ["#b9b6c2", "#d9d7e2", "#efeef5", "#ffffff"];

  const PLACES = {
    // the north front: white facade, portico with columns and a pediment, flag, lawn
    whitehouse(u, v) {
      if (v >= 540) return T(GRASS, 0.35 + (v - 540) / 260 + (Math.floor(u / 30 + v / 18) % 2) * 0.1);
      const inWing = u > 30 && u < 330 && v > 300 && v < 540, inPort = u > 116 && u < 244 && v > 286 && v < 540, ped = v > 236 && v <= 290 && Math.abs(u - 180) < (v - 236) * 1.25;
      if (u >= 178 && u <= 181 && v > 160 && v <= 240) return "#d8d8e0";
      if (u > 181 && u < 212 && v > 164 && v < 186) return (Math.floor((v - 164) / 3) % 2 ? "#f4f4f4" : "#c8321f");
      if (ped) return T(STONE, 0.5 + (v - 236) / 120);
      if (inPort) { const c = (u - 116) % 32; if (v < 300) return T(STONE, 0.55); if (c < 12) return T(STONE, 0.95 - Math.abs(c - 5) / 14); return v > 430 && Math.abs(u - 180) < 14 ? "#3b2a22" : T(["#8f8ca0", "#b9b6c9", "#d6d3e2"], 0.3 + (v - 300) / 500); }
      if (inWing) { const wx = (u - 30) % 44, wy = (v - 320) % 70; if (v < 310) return T(STONE, 0.5); if (wx > 12 && wx < 30 && wy > 8 && wy < 46 && v < 500) return wy < 12 || wx < 15 ? "#f4f4f4" : T(["#2a3f6a", "#3f5f96", "#6f93c9"], 0.3 + wy / 80); return T(STONE, 0.72 + tex(u, v) * 0.2 - (v - 300) / 900); }
      if (v > 480 && (Math.abs(u - 18) < 22 || Math.abs(u - 342) < 22) && (u - (u < 180 ? 18 : 342)) ** 2 + (v - 500) ** 2 < 900) return T(GRASS, 0.2 + tex(u, v, 2) * 0.5);
      return T(SKY, 0.15 + v / 620 + (tex(u * 0.6, v * 0.9) > 0.62 ? 0.5 : 0));
    },
    // the Oval Office: three tall windows, gold curtains, flags, the big desk, a blue carpet with a ring
    oval(u, v) {
      if (v >= 540) { const e = ((u - 180) / 165) ** 2 + ((v - 600) / 46) ** 2; return e < 1 && e > 0.8 ? "#d9b65a" : T(["#16255a", "#22367c", "#3049a0"], 0.3 + (v - 540) / 200 + (e < 0.8 ? 0.15 : 0)); }
      if (u > 86 && u < 274 && v > 446 && v < 540) { const p = (u - 86) % 62; return v < 456 ? "#3d2817" : p < 4 || v > 532 ? "#4a2f1a" : T(WOOD, 0.3 + (v - 446) / 180 + (p > 14 && p < 50 && v > 470 && v < 520 ? 0.25 : 0)); }
      if (u < 34 || u > 326) return T(["#8a6a1c", "#b88a2a", "#e0b548", "#f7d97a"], 0.3 + Math.abs(Math.sin(u * 0.45)) * 0.5);
      for (const fx of [44, 304]) if (Math.abs(u - fx) < 10 && v > 250 && v < 540) return Math.abs(u - fx) < 1.5 ? "#c9a84a" : v < 420 ? (fx === 44 ? (Math.floor((v - 250) / 7) % 2 ? "#f4f4f4" : "#c8321f") : T(R.blue, 0.4 + Math.sin(v * 0.2) * 0.2)) : T(["#e0d6bc", "#f3ead2", "#fff8e6"], 0.5);
      for (const wx of [68, 152, 236]) if (u > wx && u < wx + 56 && v > 140 && v < 400) { const a = (u - wx) % 28, b = (v - 140) % 52; return a < 2 || b < 2 || u > wx + 53 ? "#f4f1e6" : T(SKY, 0.3 + (v - 140) / 400 + (tex(u, v) > 0.6 ? 0.4 : 0)); }
      if (v > 400 && v < 412) return "#e9dcb8";
      return T(["#c9b88c", "#e0d1a6", "#f1e5c2", "#fbf4dc"], 0.4 + v / 900 + tex(u, v) * 0.15);
    },
    // a product keynote: black hall, one giant glowing screen, glossy stage, heads of the crowd
    keynote(u, v) {
      if (v > 596 && ((u % 34) - 17) ** 2 + (v - 618 - h(Math.floor(u / 34)) * 10) ** 2 < 170) return "#05050b";
      if (v >= 540) return T(["#06060e", "#10101e", "#1c1c34"], 0.2 + (Math.abs(u - 180) < 130 ? 0.5 - (v - 540) / 160 : 0));
      if (u > 34 && u < 326 && v > 120 && v < 380) return u < 38 || u > 322 || v < 124 || v > 376 ? "#2a2a3c" : T(["#0e1a3c", "#1a3270", "#2f55b0", "#6f9bf0"], 0.75 - Math.hypot(u - 180, v - 250) / 240);
      return T(["#020206", "#07070f", "#0e0e1c"], 0.2 + (1 - Math.hypot(u - 180, v - 300) / 420) * 0.6);
    },
    // a launch pad at dusk: rocket, service tower, smoke at the base
    launchpad(u, v) {
      if (v >= 540) return T(["#15121f", "#231d33", "#352b4a"], 0.3 + (v - 540) / 200 + tex(u, v, 2) * 0.2);
      if (Math.abs(u - 180) < 17 && v > 250 && v < 520) return T(["#b9b6c2", "#dddbe6", "#ffffff"], 0.9 - Math.abs(u - 174) / 22) ;
      if (v > 196 && v <= 250 && Math.abs(u - 180) < (v - 196) * 0.32) return T(["#b9b6c2", "#dddbe6", "#ffffff"], 0.7);
      if (v > 470 && v < 524 && Math.abs(u - 180) > 16 && Math.abs(u - 180) < 16 + (v - 470) * 0.4) return "#2a2a3c";
      if (u > 214 && u < 240 && v > 210 && v < 540) { const b = (v - 210) % 26; return u < 217 || u > 237 || b < 3 || Math.abs((u - 214) - b) < 2 ? "#3a2f55" : T(DUSK, 0.25 + v / 700); }
      if (v > 330 && v < 336 && u > 196 && u < 216) return "#3a2f55";
      if (v > 500 && tex(u * 1.3, v * 1.3) > 0.5 && Math.abs(u - 180) < 150 - (540 - v) * 2) return T(["#8f86a6", "#c2bad6", "#efeaf8"], tex(u, v, 2));
      if (v < 260 && h(Math.floor(u / 3), Math.floor(v / 3)) > 0.992) return "#ffffff";
      return T(DUSK, v / 560 + tex(u * 0.5, v) * 0.12);
    },
    // an AI lab: rows of server racks with blinking lights, a tiled floor
    lab(u, v) {
      if (v >= 540) return T(["#0b1226", "#141f3f", "#20305c"], 0.3 + (v - 540) / 220 + ((Math.floor(u / 36) + Math.floor((v - 540) / 18)) % 2) * 0.14);
      const c = u % 72, k = Math.floor(u / 72);
      if (c > 8 && c < 64 && v > 150 && v < 540) { const r = (v - 150) % 18, row = Math.floor((v - 150) / 18); if (c < 11 || c > 61) return "#1b2440"; if (r < 2) return "#0a0f20"; if (r > 6 && r < 11 && (c - 14) % 9 < 4 && c < 58) { const on = h(k * 9 + Math.floor((c - 14) / 9), row); return on > 0.7 ? "#39e58c" : on > 0.5 ? "#4aa8ff" : on > 0.44 ? "#ffb347" : "#17203a"; } return T(["#0e1630", "#17224a", "#22305f"], 0.3 + r / 40); }
      return T(["#060a1a", "#0b1230", "#131d48", "#1e2c66"], 0.25 + (1 - Math.abs(v - 300) / 360) * 0.5);
    },
    // a trading floor: a wall of tickers in green and red, desks of screens
    trading(u, v) {
      if (v >= 540) return T(["#0a1410", "#12241c", "#1c3a2c"], 0.3 + (v - 540) / 220);
      if (v > 430 && v < 540) { const c = u % 60; return c > 6 && c < 54 && v < 500 ? (v < 436 || c < 9 || c > 51 ? "#1a1f26" : T(["#06281a", "#0b4a2e", "#12a05a"], h(Math.floor(u / 4), Math.floor(v / 5)) * 0.9)) : v > 500 ? T(WOOD, 0.3 + (v - 500) / 120) : "#0c1512"; }
      if (v > 130 && v < 410) { const row = Math.floor((v - 130) / 28), r = (v - 130) % 28, seg = Math.floor((u + row * 37) / 46), a = (u + row * 37) % 46; if (r < 3) return "#04100b"; const up = h(seg, row) > 0.45; return a > 6 && a < 40 && r > 9 && r < 21 ? (h(Math.floor(u / 3), Math.floor(v / 3) + row) > 0.45 ? (up ? "#2ee08a" : "#ff5b4d") : "#0a1a13") : "#08160f"; }
      return T(["#030806", "#07120d", "#0d2018"], 0.3 + v / 900);
    },
    // an office: a window on the skyline, a desk, a plant
    office(u, v) {
      if (v >= 540) return T(WOOD, 0.4 + (v - 540) / 220 + (Math.floor(u / 44) % 2) * 0.08);
      if (u > 190 && u < 336 && v > 150 && v < 360) { if (u < 195 || u > 331 || v < 155 || v > 355 || Math.abs(u - 263) < 2) return "#f4f1e6"; const b = Math.floor(u / 22), top = 220 + h(b) * 90; return v > top ? (h(Math.floor(u / 5), Math.floor(v / 7)) > 0.7 ? "#ffe9a8" : T(["#2a3350", "#3c4870", "#566594"], 0.3 + h(b) * 0.5)) : T(SKY, 0.2 + (v - 150) / 300); }
      if (u > 40 && u < 250 && v > 452 && v < 540) return v < 464 ? T(WOOD, 0.8) : (u < 52 || u > 238) ? T(WOOD, 0.3) : T(["#1b1410", "#241a14"], 0.3);
      if ((u - 62) ** 2 + (v - 410) ** 2 * 0.4 < 520 && v < 452) return T(GRASS, 0.3 + tex(u, v, 3) * 0.6);
      return T(["#c8bfa8", "#ddd5bf", "#eee8d6", "#f8f4e8"], 0.4 + v / 1000 + tex(u, v) * 0.12);
    },
    // a city street at sunset: skyline with lit windows, a road
    street(u, v) {
      if (v >= 540) return v > 584 && v < 590 && Math.floor(u / 28) % 2 ? "#f2e6a0" : T(["#22222c", "#32323f", "#474756"], 0.3 + (v - 540) / 240);
      const b = Math.floor(u / 40), top = 230 + h(b, 3) * 170, far = 170 + h(Math.floor((u + 20) / 56), 9) * 120;
      if (v > top) { const wx = u % 40, wy = (v - top) % 22; return wx > 6 && wx < 34 && (wx - 6) % 10 < 6 && wy > 6 && wy < 16 ? (h(Math.floor(u / 10), Math.floor(v / 22)) > 0.55 ? "#ffd98a" : "#1b1830") : T(["#1a1630", "#28224a", "#3a3166"], 0.3 + h(b) * 0.5); }
      if (v > far) return T(["#4a2f6e", "#6b3f86", "#8a5598"], 0.4);
      return T(DUSK, v / 520 + tex(u * 0.5, v) * 0.12);
    },
    // a stadium at night: floodlights, a sea of fans, a stage
    stadium(u, v) {
      if (v >= 540) return T(["#1a1026", "#2a1a40", "#3e2860"], 0.4 + (v - 540) / 220);
      if (v > 500) return T(["#2a2238", "#3f3454", "#5a4a78"], 0.5);
      if (v > 290) { const d = h(Math.floor(u / 5), Math.floor(v / 6)); return d > 0.82 ? ["#ff7fcf", "#6fb8ff", "#ffd23a", "#ffffff"][Math.floor(d * 400) % 4] : T(["#0f0a22", "#1b1338", "#2a1e54"], 0.2 + (v - 290) / 420 + d * 0.3); }
      for (const lx of [50, 310]) if (Math.hypot(u - lx, v - 150) < 22) return "#ffffff"; else if (Math.abs(u - lx) < 3 && v > 150 && v < 290) return "#3a3a52";
      const g = Math.max(0, 1 - Math.hypot(u - 50, v - 150) / 190) + Math.max(0, 1 - Math.hypot(u - 310, v - 150) / 190);
      return T(["#060518", "#100e36", "#241c66", "#5b4fb8"], 0.15 + g * 0.8);
    },
    // a fulfilment warehouse: tall shelves of parcels
    warehouse(u, v) {
      if (v >= 540) return T(["#5f5f66", "#7c7c85", "#9a9aa4"], 0.4 + (v - 540) / 240 + tex(u, v, 2) * 0.15);
      if (v > 140) { const r = (v - 140) % 80, c = u % 46, bx = Math.floor(u / 46), by = Math.floor((v - 140) / 80); if (r > 70) return "#e07b1a"; if (u % 120 < 5) return "#2f6fd0"; const top = 20 + h(bx, by) * 22; return c > 3 && c < 43 && r > top ? (Math.abs(c - 23) < 2 ? "#e9d9b0" : T(["#8a5a33", "#a9743f", "#c48f55", "#dba96e"], 0.35 + h(bx, by + 5) * 0.4 + (r - top) / 200)) : T(["#23232c", "#2f2f3a"], 0.4); }
      return T(["#2a2a34", "#3a3a48", "#4d4d60"], 0.3 + v / 300);
    },
    // Mars: a butterscotch sky, dunes, a small blue dot
    mars(u, v) {
      if ((u - 290) ** 2 + (v - 150) ** 2 < 36) return "#8fc8ff";
      const d1 = 430 + Math.sin(u * 0.02) * 26, d2 = 490 + Math.sin(u * 0.035 + 2) * 18;
      if (v >= 540) return T(["#7a2e1a", "#a34424", "#c96032"], 0.35 + (v - 540) / 240 + tex(u, v, 2) * 0.2);
      if (v > d2) return T(["#8a3520", "#b24c28", "#d56a38"], 0.4 + (v - d2) / 120);
      if (v > d1) return T(["#a8502c", "#c96a3a", "#e08a52"], 0.4 + (v - d1) / 140);
      return T(["#c97a4a", "#e09a62", "#f0b888", "#fbd9b4"], 0.2 + v / 520);
    },
    // a tech campus: blue sky, a long low glass building, trees, lawn
    campus(u, v) {
      if (v >= 540) return v > 560 && Math.abs(u - 180) < 40 + (v - 560) * 0.5 ? T(["#c9c2b0", "#ddd7c6", "#efeadb"], 0.6) : T(GRASS, 0.4 + (v - 540) / 260);
      const top = 400 - Math.cos((u - 180) / 170) * 18;
      if (v > top && v < 540) return v < top + 10 ? "#f4f4f4" : (u % 26 < 2 ? "#dfe8f2" : T(["#3f78b8", "#62a0dc", "#9ccaf4", "#dff0ff"], 0.3 + (v - top) / 260 + (tex(u * 0.7, v) > 0.6 ? 0.3 : 0)));
      for (const tx of [26, 334]) if ((u - tx) ** 2 + (v - 440) ** 2 < 1500) return T(GRASS, 0.2 + tex(u, v, 3) * 0.6);
      return T(SKY, 0.1 + v / 560 + (tex(u * 0.6, v * 0.9) > 0.64 ? 0.5 : 0));
    },
    // a conference stage: heavy curtains, a spotlight, boards
    stage(u, v) {
      if (v >= 540) return T(WOOD, 0.35 + (v - 540) / 200 + (Math.floor(u / 40) % 2) * 0.08 + Math.max(0, 0.3 - Math.abs(u - 180) / 400));
      const spot = Math.abs(u - 180) < 30 + (v - 100) * 0.28 && v > 100;
      return T(["#3a0f2a", "#5c1740", "#84245a", "#b23a7a"], 0.2 + Math.abs(Math.sin(u * 0.16)) * 0.45 + (spot ? 0.3 : 0) + v / 2000);
    },
    // a blueprint: a dark engineering grid, for architecture and code
    blueprint(u, v) {
      if (v >= 540) return T(["#0a1230", "#111c44", "#1b2a5e"], 0.3 + (v - 540) / 240 + (Math.abs(u % 30) < 1.2 ? 0.35 : 0));
      const major = Math.abs(u % 90) < 1.3 || Math.abs(v % 90) < 1.3, minor = Math.abs(u % 30) < 1 || Math.abs(v % 30) < 1;
      return T(["#070b1c", "#0d1530", "#152048", "#2b4a9a"], (major ? 0.9 : minor ? 0.62 : 0.18) + (1 - Math.hypot(u - 180, v - 320) / 420) * 0.25);
    },
    // a classroom: blackboard, desks
    classroom(u, v) {
      if (v >= 540) return T(WOOD, 0.4 + (v - 540) / 220 + (Math.floor(u / 40) % 2) * 0.08);
      if (u > 50 && u < 310 && v > 150 && v < 330) return u < 58 || u > 302 || v < 158 || v > 322 ? T(WOOD, 0.5) : (h(Math.floor(u / 2), Math.floor(v / 14)) > 0.78 && (v - 158) % 28 > 12 && (v - 158) % 28 < 15 ? "#e9efe6" : T(["#173a2e", "#1f4d3d", "#2a6350"], 0.3 + tex(u, v) * 0.6));
      return T(["#b89868", "#d9be90", "#eddab0", "#f8ecd0"], 0.35 + v / 800);
    },
  };

  P.PLACES = Object.keys(PLACES);
  // place(name): paint the setting. Unknown names fall back to a plain studio wall so a scene never breaks.
  P.place = function (name) {
    const fn = PLACES[name];
    P.backdrop("place:" + (fn ? name : "studio"), fn || ((u, v) => (v >= 540 ? T(["#2a2054", "#3b2e72", "#55459a"], 0.3 + (v - 540) / 220) : T(["#1a1436", "#2a2054", "#3b2e72", "#55459a"], 0.25 + v / 800 + tex(u, v) * 0.15))));
    return 540;
  };
})(typeof window !== "undefined" ? window : globalThis);
