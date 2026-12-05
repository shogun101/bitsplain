# Drawing a scene

The look: 8-bit pixel art. Chunky shaded characters with big eyes, painted dithered backgrounds, light from the upper left, dark outlines, a few large words.

## Contract

- One file per scene, `scenes/<name>.js`, holding one function: `function <name>(lt, n) { ... }`. It paints the current frame onto a canvas 360 wide and 640 tall. `lt` is frames since line `n` began; `n` is the line being spoken.
- These already exist around your function: `f` (the film's frame number, 30 a second), `T`, `P` (the kit), `S = P.S`, `R = P.RAMP`, `at = P.at`, `L = P.L`, `cl = P.cl`, and one helper per cast member, named by its `id`.
- It runs for every frame and frames may be skipped: a pure function of `f`. No `Math.random`, no `Date`, nothing remembered between calls, no `fetch`, `document`, `window`, `require`, timers or `eval`.
- The spoken words are drawn for you at the top (y 50 to 95). Keep that band clear and never draw the narration. The action lives between y = 110 and y = 620; the floor is near y = 540.

## Timing

- `L(n)` is line n: `{ text, f0, f1 }`. `at(n, "word")` is the frame that word of line n is spoken; use a word exactly as printed by `film.js voice`. Compare with `f`: `if (f >= at(3, "broke")) ...`.
- Tie every event to a spoken word. Only use lines that belong to your scene.

## Kit

Colours are `"#rrggbb"`. A ramp is 3 or 4 colours dark to light. `R` has skin, skinDeep, skinPale, hairDark, hairBrown, hairBlond, hairRed, hairGrey, orange, red, blue, green, purple, navy, pink, yellow, teal, white, grey, brown, dark.

- **Names**: never name your function, or a variable in it, after a cast `id`.
- **Helpers**: `cl(v, a, b)`. `P.lerp(f, [f0, f1, ...], [v0, v1, ...], "inOut" | "out" | "in")`. `P.ease(f, at, dur)` 0 to 1. `P.pop(f, at)` springy 0 to 1. `P.rad(deg)`. `P.each(n, (i, r) => ...)` with `r(k)` a fixed random 0 to 1.
- **Background, first**: `P.place("set")` when the plan names a ready-made set (it paints the whole place, floor at y = 540; do not also call `P.backdrop`). Otherwise `P.backdrop("NAME", (u, v) => colour)` paints the canvas once and caches it. Return `"#rrggbb"` or `P.tone(ramp, t)` with t 0 dark to 1 light for dithered shading. `P.tex(x, y)` is a soft cloud texture 0 to 1. The key is a fixed string that starts with your scene name; never put `f` in it. Paint the place properly: sky or wall, floor, and the big fixed props (windows, shelves, hills, screens), all inside the backdrop function.
- **Shapes**: `S.circle(cx, cy, r)`, `S.ellipse(cx, cy, rx, ry)`, `S.box(cx, cy, halfW, halfH, corner)`, `S.capsule(ax, ay, bx, by, r)`, `S.union(a, b, ...)`, `S.blend(a, b, k)`, `S.cut(a, b)`. `P.shape(sdf, { ramp, round, ow, outline, alpha })` draws it shaded with an outline; `round` is about a third of its size.
- **Cast helpers**: `name(x, feetY, scale, { pose: "stand" | "walk" | "run" | "up" | "point" | "shrug" | "think", pointSide: -1 | 1, eyes: "open" | "happy" | "squint" | "shut" | "wide" | "sad", mouth: "smile" | "o" | "open" | "flat" | "wave" | "grin", brows: "up" | "angry" | "worried", look: -1..1, hop: pixels, sweat: true, tag: true })`. A person is about 170 tall at scale 1. `tag: true` writes a famous person's name under them; use it the first time they appear. A thing takes the same eyes, mouth, brows, look and hop, and is about 100 tall at scale 1; use scale 1.3 to 2 when it is the subject. A cast member with a label or tag draws it at any scale, so do not call the helper before the member is meant to appear (`if (k > 0) part(...)`). A thing is a plain block with a face: add the details that make it read as what it is (a grey shackle arc behind a padlock, pins on a chip, columns on a bank), drawn with shapes and following its position and hop.
- **Extras**: `P.person(x, feetY, s, { f, shirt: ramp, hair: ramp, skin: ramp, hairStyle, outfit, glasses, beard: ramp })` for a crowd or a bystander (vary them). `P.thing(sdf, { ramp, round }, { f, eyes, mouth })` gives any object a face. `P.robot(x, feetY, s, { f, mood: "smile" | "wow" | "sad", label })` only if the scene is about an AI system.
- **Words in the picture**: `P.label(x, y, "TEXT", { size: 2 | 3 | 4, color, hi: ["WORD"] })`, centred on x, for a sign, a number or a tag of 1 to 3 words. Never above y = 110. Labels are drawn in capitals, with letters, digits and `. , ! ? : - + = / % ' ( )` only; other characters are dropped. For code, file paths and shell lines add `mono: true`: the text is drawn as written, lowercase kept, with `$ > < * _ # @ " [ ] { } ~ | & ;` available, as in `P.label(180, 300, "$ ollama serve", { size: 2, mono: true })`. Use size 2 or larger for mono text. `P.label` stays fixed on the screen and does not follow `P.camera`. To label something in the picture while the camera moves, use `P.wl(x, y, "TEXT", { size, color })`: same options, but placed in the scene like a shape. Keep labels at least 30 apart vertically and inside x 10 to 350. Two labels never print on top of each other: the kit moves one a row up or down, or leaves a small one out, and `check` fails a scene whose labels collide, run off the edge or are long text at size 1.
- **Marks**: `P.rect(x, y, w, h, colour, alpha)`, `P.frame(x, y, w, h, colour)`, `P.line(x0, y0, x1, y1, colour)`, `P.disc(x, y, r, colour)`, `P.ring(x, y, r, colour)`, `P.glow(x, y, r, colour, strength)`, `P.spot(cx, cy, rx, ry, "#000000", 0.5)`.
- **Impact**: `P.sparks(f, cx, cy, atFrame, count, [colours], power)`. `P.shake(f, atFrame, amp)`. `P.camera(x, y, zoom)` looks at a point (default 180, 320, 1).

## Direction

Someone scrolling past has to stop. Stage every scene like a short cartoon, never like a slide.

- **A real place.** Wall or sky, a floor, and at least three big fixed props, all painted in the backdrop. Never a flat colour, never an empty grid.
- **Feet on the floor, bodies moving.** The cast stand near y = 540 at different x positions, and they arrive: walk in from an edge, drop from above, burst out of a prop. Nobody floats, and nobody stays on one spot for a whole line.
- **One big moment in every scene.** For about a second something takes over the frame: a thing swells to three times its size, a wall of doors slams shut one by one, a paper flies up to the camera, a crowd runs through, a rocket leaves, the floor cracks. Put it on the line's key word, with `P.shake`, `P.sparks` and a camera punch (zoom 1 to 1.25 in 8 frames, then ease back).
- **Exaggerate.** A giant beside a tiny one. Squash on landing, a crouch before a jump, overshoot with `P.pop`. Reactions are large: wide eyes, a hop, sweat, arms up.
- **A happening, not a label.** Turn the idea into something that happens: a threat is a storm cloud rolling in, growth is a plant breaking through the ceiling, a deadline is a fuse burning down. At most two labels on screen at once, size 2 or more, never over a cast member's own label.
- **Two events or more per line**, each on a spoken word. Between them the picture still lives: clouds drift, lights blink, the cast bob, dust falls.
- **The camera works.** A slow push through the line, a lean towards whoever acts, a punch on the big moment. Never still for a whole scene, never shaking all the time.
- **Depth.** Something far and pale behind the cast, the cast, and now and then something passing in front.
- **Numbers and facts only from the source.** A counter that runs is the strongest device when the line has a number. Never draw a number, a percentage or a name the script does not say.
- Keep it light: at most about 35 `P.shape` calls a frame, no loops over pixels. `check` flags a scene that takes more than 220 ms a frame.
- 35 to 60 lines of code per scene.

## An example

Its cast helpers were `lead` and `rival`; it covers lines 1 and 2.

```js
function shelf(lt, n) {
  // the place, painted once
  P.backdrop("shelf", (u, v) => v >= 540 ? P.tone(R.brown, 0.3 + (v - 540) / 300 + (Math.floor(u / 40) % 2) * 0.12) : P.tone(["#3a2a5c", "#5a3f86", "#8062b0", "#b79be0"], cl(0.2 + v / 700 + P.tex(Math.floor(u), Math.floor(v)) * 0.25, 0, 1)));
  // books fill the shelf as "thousands" is said
  const fill = P.ease(f, at(1, "thousands"), 30);
  for (let i = 0; i < 9; i++) if (i / 9 < fill) P.shape(S.box(70 + i * 28, 250 - (i % 3) * 6, 10, 34 + (i % 3) * 6, 3), { ramp: [R.red, R.blue, R.green, R.yellow][i % 4], round: 8 });
  P.rect(50, 284, 262, 8, "#3d2817");
  // the lead reacts: wide eyes, then a hop when the number lands
  const land = at(1, "books"), hop = f >= land ? Math.abs(Math.sin((f - land) * 0.3)) * 14 * cl(1 - (f - land) / 30, 0, 1) : 0;
  lead(150 + Math.sin(f * 0.05) * 6, 540, 1.15, { eyes: f >= land ? "happy" : "wide", mouth: f >= land ? "grin" : "o", hop, pose: f >= land ? "up" : "stand" });
  // a counter that runs, and a burst when it stops
  P.label(180, 150, String(Math.round(P.lerp(f, [L(1).f0, land], [0, 4200], "out"))), { size: 4, color: "#ffd23a" });
  P.sparks(f, 180, 300, land, 18, ["#ffd23a", "#ffffff"], 1);
  // line 2: the rival walks in and the camera leans towards them
  if (n === 2) { const k = P.ease(f, L(2).f0, 40); rival(420 - k * 140, 540, 0.95, { look: -1, pose: k < 1 ? "walk" : "point", pointSide: -1 }); P.camera(180 + k * 30, 320, 1 + k * 0.12); }
}
```
