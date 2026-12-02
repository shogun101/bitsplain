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

- **Cast**: each main part is a `thing` with a face. `id` is a short lowercase word, `what` is its job in 2 or 3 words, `label` is its real folder or package name (at most 14 characters), and each gets a different colour and shape. Add one `person` as the new teammate (`id: "newbie"`). Up to 6 cast members here.
- **Scenes**: use set `blueprint` for the architecture scenes (the parts stand on it and data moves between them as a glowing dot or packet), and `lab` or `office` for the opening and the ending. In the flow scenes the parts stand side by side and the packet moves from one to the next as each is named. Three parts side by side fit at scale 1; draw the one being named larger (1.3 to 1.6) and make the packet big enough to follow (a glowing box 20 or more across, with a trail). A bare grid with one small thing on it is the common failure here: add the part's real file names, a board or a pipe between parts, so the frame is full. Write file names, folders and commands with `mono: true` so they read as written (`main.go`, `cmd/`, `$ ollama serve`), never in capitals.
