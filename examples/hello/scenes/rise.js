function rise(lt, n) {
  P.backdrop("rise", (u, v) => v >= 470 ? P.tone(R.brown, 0.3 + (v - 470) / 400 + (Math.floor(u / 36) % 2) * 0.08)
    : (u > 60 && u < 300 && v > 130 && v < 400) ? P.tone(["#e0703a", "#f39a4a", "#ffc46a", "#ffe29a"], cl((400 - v) / 300 + P.tex(Math.floor(u), Math.floor(v)) * 0.15, 0, 1))
    : P.tone(["#5a3a2a", "#7a5038", "#9a6a48"], 0.3 + v / 1000));
  const grow = n === 5 ? P.ease(f, at(5, "push"), 50) * 0.5 : 0.5 + P.ease(f, at(6, "double"), 30) * 0.5;
  P.shape(S.ellipse(150, 440 - grow * 60, 70 + grow * 20, 20 + grow * 70), { ramp: ["#c9a26a", "#e2c08a", "#f5dcae"], round: 18 });
  P.shape(S.box(150, 462, 92, 22, 10), { ramp: R.red, round: 8 });
  P.each(8, (i, r) => { const y = 430 - ((f * (1 + r(1)) + r(2) * 120) % 120); if (n === 5) P.disc(110 + r(3) * 80, y, 3, "#ffffff"); });
  if (n === 6) {
    const mins = Math.round(P.lerp(f, [at(6, "double"), at(6, "hour")], [0, 60], "out"));
    P.frame(240, 160, 90, 60, "#3b2416"); P.rect(242, 162, 86, 56, "#fff6e0");
    P.label(285, 182, mins + " MIN", { size: 2, color: "#3b2416" });
    P.sparks(f, 150, 330, at(6, "hour"), 16, ["#ffd23a", "#ffffff"], 1);
  }
  baker(290, 540, 1.0, { pose: n === 6 && f >= at(6, "double") ? "up" : "think", eyes: grow > 0.6 ? "wide" : "open", mouth: grow > 0.6 ? "grin" : "flat", look: -1 });
  P.camera(180, 320 - grow * 10, 1 + grow * 0.08);
}
