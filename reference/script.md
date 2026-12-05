# The script and the plan

`plan.json` is one object:

```json
{
  "title": "At most 7 words",
  "topic": "AI | Science | History | Business | Design | Code | Health | Culture",
  "lines": ["Line 1.", "Line 2."],
  "hi": ["words", "shown", "in", "yellow"],
  "music": "chip | warm | tense",
  "cast": [{ "id": "lead", "type": "person" }],
  "scenes": [{ "name": "hook", "first": 1, "last": 2, "set": "lab", "place": "...", "action": "..." }],
  "cues": [{ "line": 3, "word": "broke", "sound": "thud", "gain": 0.6 }]
}
```

## The script (`lines`)

A 35 to 45 second explainer of the source's single most interesting idea.

- 10 to 12 lines, 95 to 115 words in total (`film.js` refuses more than 125). Each line is one sentence, or two very short ones, said in one breath.
- Line 1 is the hook: a concrete fact, moment or claim that makes someone stop. Never a question about the viewer, never "Did you know".
- Each line carries one idea and one picture. You have to draw every line, so prefer things that can be seen: a person, an object, a number changing, a before and after.
- Build to a turn around two thirds in, and end on a line that lands the idea in a few words.
- Plain spoken English. Short common words. No jargon unless the source is about that term.
- Do not mention "this article" or "the author says".
- The narrator reads the lines as written. Spell things the way they should be said: "188 thousand", not "188,827"; "command folder" if "cmd" would be read letter by letter.
- `hi`: 10 to 20 single words from the script worth showing in yellow (numbers, names, the surprising words).

## Art direction

Every film must look like no other film, including films made on other days by other people. So the look is not yours to pick: `film.js look` draws it from the source and prints a card (also saved as `look.json`).

- **Mood and colours**: paint every custom place in the card's colours. `music` is the card's.
- **Lead**: a person the source does not describe gets the card's hair, style, skin, outfit and colour. A second undescribed person must differ from the first in hair, outfit and colour.
- **Hook**: show the opening number or claim the way the card says. A counter on a board is only one of eight ways.
- **Opening**: set the first and last scenes where the card says.
- The source wins over the card: a person it describes looks as described, and a real place it names is that place.

## The cast

1 to 3 members (up to 6 for a repository), each with a short lowercase `id` (lead, rival, helper). The cast is who the film is about, so it must fit this source and no other.

- **A public figure named in the source**: `{ "id": "...", "type": "famous", "who": "<key>" }`. Keys: altman, amodei, musk, trump, zuckerberg, bezos, jobs, gates, huang, nadella, pichai, cook, biden, obama, swift. They appear as friendly 8-bit caricatures. Their name must appear in the source text; never guess who an author resembles. Show only what the source says they did or said.
- **Any other person**: `{ "type": "person", "hair": "hairDark|hairBrown|hairBlond|hairRed|hairGrey", "hairStyle": "short|long|bun|curly|bald|cap|afro|swoop|crop|slick|messy|balding", "skin": "skin|skinDeep|skinPale", "outfit": "shirt|suit|tee|hoodie|jacket", "color": "<ramp>", "glasses": false, "beard": false }`. Dress them for who they are in the source (a founder in a hoodie, a banker in a suit). With no hint, use the look card.
- **A thing** (a company, an app, a model, a market, a file, a planet) becomes a character with a face: `{ "type": "thing", "shape": "square|tall|wide|round", "color": "<ramp>", "what": "what it is, 2 or 3 words", "label": "optional, 1 or 2 words under it" }`.
- Ramps: orange, red, blue, green, purple, navy, pink, yellow, teal, white, grey, brown, dark.
- Never cast a generic robot or a generic child unless the source is about one. Never cast animals unless the source is about them.

A famous person stands in their own world: trump, biden, obama at the White House (`oval`, `whitehouse`); jobs and cook at Apple (`keynote`, `campus`); musk at `launchpad` or `mars`; altman and amodei in `lab` or on `stage`; zuckerberg on `campus`; bezos in `warehouse` or at `launchpad`; gates in `office` or `lab`; huang on `keynote`; nadella and pichai on `campus` or `keynote`; swift at `stadium`.

## The scenes

6 to 8 scenes, each covering 1 or 2 lines, every line exactly once, in order. `first` and `last` are line numbers.

- `name`: one lowercase word, unique, and never the same as a cast `id`. It is also the function name and the file name.
- `set`: a ready-painted setting when one fits, else `custom`. Sets: whitehouse (building and lawn), oval (the Oval Office), keynote (dark hall, giant screen), launchpad (rocket at dusk), lab (AI lab with server racks), trading (trading floor, wall of tickers), office, street (city at sunset), stadium, warehouse (shelves of parcels), mars, campus (glass tech campus), stage (curtains and spotlight), classroom, blueprint (dark engineering grid, for diagrams and code architecture). Use at least three different places across a film. A ready-made set looks the same in every film, so use at most two of them, and `blueprint` in at most one scene; paint the rest yourself as `custom`.
- `place`: for a `custom` set, the painted background and its palette, at most 14 words. A ready-made set always looks the same and ignores the mood, so pick sets that suit it. A real recognisable setting for this subject, never an abstract gradient or an empty room, and different for neighbouring scenes.
- `action`: who is on screen, how they arrive, and the scene's one big moment (the second where something takes over the frame). Write a happening, not a pose: "the vault door swells until it fills the wall and slams", not "a vault stands in a room". One or two sentences, at most 35 words.

## Sound (`cues`)

Add these after the scenes are drawn, on the one or two biggest visible events of a scene. At most 7 in the film, at least 40 frames apart. `word` must be a word of that line exactly as written. Sounds: pop, whoosh, bigwhoosh, tick, thud, click, type, swish, page. `gain`: 0.3 small, 0.6 most, 0.9 a big hit. There are no chimes, jingles or fanfares, on purpose.
