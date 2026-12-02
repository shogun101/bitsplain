function kitchen(lt, n) {
  P.backdrop("kitchen", (u, v) => v >= 540 ? P.tone(R.brown, 0.35 + (v - 540) / 300 + (Math.floor(u / 30) % 2) * 0.1)
    : (u > 40 && u < 150 && v > 150 && v < 300) ? P.tone(["#8fd3ff", "#bfe8ff", "#e8f7ff"], 0.3 + (300 - v) / 200)
    : v > 420 && v < 440 ? P.tone(R.brown, 0.6) : v > 440 ? P.tone(["#7a5230", "#9a6a3c", "#b8834a"], 0.3 + P.tex(Math.floor(u), Math.floor(v)) * 0.4)
    : P.tone(["#e8c98e", "#f3dcaa", "#fff0cf"], cl(0.3 + v / 900 + P.tex(Math.floor(u), Math.floor(v)) * 0.2, 0, 1)));
  const slap = at(1, "dough"), sq = f >= slap ? 1 + Math.max(0, 0.35 * (1 - (f - slap) / 12)) : 0.6 + P.ease(f, at(1, "lump"), 10) * 0.4;
  P.shape(S.ellipse(230, 410 - 14 / sq, 62 * sq, 18 / sq + 4), { ramp: ["#c9a26a", "#e2c08a", "#f5dcae"], round: 10 });
  P.shake(f, slap, 4);
  baker(110, 540, 1.15, { pose: f < slap ? "think" : n === 2 ? "point" : "stand", pointSide: 1, eyes: n === 2 && f >= at(2, "yeast") ? "wide" : "open", mouth: f >= slap ? "o" : "smile" });
  if (n === 2) {
    const k = P.pop(f, at(2, "yeast"));
    yeast(250, 400 - k * 90, 0.8 * k + 0.01, { eyes: "happy", mouth: "grin" });
    P.label(250, 150, P.num(P.lerp(f, [at(2, "billions"), at(2, "cells")], [0, 3e9], "out")), { size: 3, color: "#ffd23a" });
    P.sparks(f, 250, 360, at(2, "yeast"), 14, ["#ffd23a", "#ffffff"], 1);
  } else P.label(230, 330, "HEAVY", { size: 2, color: "#6b3e1e" });
}
