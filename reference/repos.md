# When the source is a codebase

Explain it the way a senior engineer hands a codebase over to a new teammate in 40 seconds: after watching, they could open the repository and know where to go. This replaces the usual hook rules where they conflict.

## What to read first

The README, the top two levels of the file tree, the language breakdown, the manifest (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`), the entry files, and any architecture or design notes. Note the star count and the number of packages or top-level folders.

## The script: twelve lines, in this order

1. What it is and who runs it, in one plain line, with its most telling number (stars, files, packages).
2 to 6. The three to five parts that matter, by their REAL folder or package names from the layout, and the one job each owns. One part per line. Say the name as written ("the renderer package", "the core folder").
7 to 9. One request, or one piece of data, travelling through those parts in order: where it enters, who hands it to whom, what comes out.
10. The one design decision that explains why the code is shaped this way.
11. Where to start reading: the real entry file or folder.
12. The thing that will bite a newcomer, or how to run it, in a few words.

Twelve lines in 115 words is about 9 words a line: one name and one job, nothing else.

Only name files, folders, commands and numbers that appear in the source. Never invent a module. No marketing words.

## The picture

- **Cast**: each main part is a `thing` with a face. `id` is a short lowercase word, `what` is its job in 2 or 3 words, `label` is its real folder or package name (at most 14 characters), and each gets a different colour and shape. Add one `person` as the new teammate (`id: "newbie"`), dressed as the look card's lead. Up to 6 cast members here. Give the parts shapes and colours that differ from each other, and start from the card's colours: not every film's first part is an orange square.
- **Scenes**: the architecture scenes are painted on the look card's surface (a chalkboard, graph paper, a corkboard, a subway map and so on) as a `custom` place in the card's colours; the parts stand on it and the card's travelling object moves between them. Do not default to the navy `blueprint` grid: every repo film used it and they all looked the same. The opening and the ending are set where the card says, and the opening number is shown the way the card says. The card names two places; paint as many others as the film needs in the same colours, and show the surface a different way in neighbouring scenes (flat on a desk, pinned to a wall, close up, as a long track) so no two scenes in a row look the same. In the flow scenes the parts stand side by side and the travelling object moves from one to the next as each is named. Three parts side by side fit at scale 1; draw the one being named larger (1.3 to 1.6) and make the travelling object big enough to follow (20 or more across, with a trail or a track). A bare grid with one small thing on it is the common failure here: add the part's real file names, a board or a pipe between parts, so the frame is full. Write file names, folders and commands with `mono: true` so they read as written (`main.go`, `cmd/`, `$ ollama serve`), never in capitals.
