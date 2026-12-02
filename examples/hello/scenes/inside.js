function inside(lt, n) {
  P.backdrop("inside", (u, v) => P.tone(["#8a6a44", "#b8925e", "#dcbb86", "#f2dcb0"], cl(0.25 + P.tex(Math.floor(u), Math.floor(v)) * 0.6 + Math.sin(u * 0.03 + v * 0.02) * 0.08, 0, 1)));
  const eat = at(3, "sugar"), puff = at(3, "gas");
  for (let i = 0; i < 6; i++) { const gone = f >= eat + i * 6; if (n === 3 && !gone) P.shape(S.box(230 + (i % 3) * 22, 330 + Math.floor(i / 3) * 22, 7, 7, 2), { ramp: R.white, round: 3 }); }
  yeast(150 + Math.sin(f * 0.08) * 8, 470, 1.2, { eyes: f >= puff ? "happy" : "open", mouth: n === 3 && f < puff ? "open" : "wave", hop: n === 3 && f >= eat ? Math.abs(Math.sin(f * 0.3)) * 8 : 0 });
  P.each(12, (i, r) => {
    const t0 = puff + i * 5; if (f < t0) return;
    const age = f - t0, trapped = f >= at(4, "trapped") || n === 4, x = 150 + (r(1) - 0.5) * 220, y = trapped ? 200 + r(2) * 160 : 380 - age * 2.5;
    P.shape(S.circle(x, Math.max(130, y), 8 + r(3) * 10 + Math.sin(f * 0.1 + i) * 1.5), { ramp: ["#cfe8ff", "#eef8ff", "#ffffff"], round: 6, alpha: 0.85 });
  });
  if (n === 4) {
    const web = P.ease(f, at(4, "web"), 25);
    for (let k = 0; k < 6; k++) P.line(40, 180 + k * 40, 40 + 280 * web, 200 + k * 30 + Math.sin(f * 0.05 + k) * 8, "#7a4a1e");
    if (f >= at(4, "gluten")) P.label(180, 140, "GLUTEN", { size: 3, color: "#ffd23a" });
  }
}
