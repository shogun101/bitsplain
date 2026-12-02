function lab(lt, n) {
  P.place("lab");
  const k = P.ease(f, at(7, "study"), 30);
  yeast(230, 520, 1.3 + k * 0.2, { eyes: n === 8 ? "happy" : "wide", mouth: n === 8 ? "grin" : "o", hop: n === 8 && f >= at(8, "fungus") ? Math.abs(Math.sin((f - at(8, "fungus")) * 0.3)) * 12 : 0 });
  baker(90, 540, 1.1, { pose: n === 7 ? "point" : "up", pointSide: 1, eyes: n === 8 ? "happy" : "squint", mouth: n === 8 ? "grin" : "flat", glasses: true });
  if (n === 7) { P.ring(230, 400, 40 + k * 30, "#7ae0ff"); P.label(230, 160, "BEST RISE?", { size: 3, color: "#ffffff", hi: ["RISE"] }); }
  if (n === 8) {
    const s = P.pop(f, at(8, "slice"));
    P.shape(S.box(180, 220, 50 * s + 1, 40 * s + 1, 18 * s), { ramp: ["#c98a4a", "#f0d6a0", "#fff4d8"], round: 14 });
    if (f >= at(8, "fungus")) P.label(180, 300, "FUNGUS", { size: 4, color: "#ffd23a" });
    P.sparks(f, 180, 220, at(8, "fungus"), 20, ["#ffd23a", "#ffffff"], 1.2);
  }
}
