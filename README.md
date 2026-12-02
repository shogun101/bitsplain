# bitsplain

Give Claude Code a link. Get a 40 second 8-bit explainer film, with a voiceover.

![One frame per line of an example film](examples/hello/sheet.png)

## What it does

- Reads an article, an X post or a GitHub repo.
- Writes a 40 second script. Every fact comes from the source.
- Casts it with 8-bit characters and draws every frame in code. No video model.
- Adds a narrator, quiet sound effects and music.
- Renders a vertical 1080x1920 MP4, ready to post.

Give it a repo and it explains the codebase like a senior engineer on your first day: the folders that matter, how a request moves through them, where to start reading.

## Install

You need Node 18 or newer and `ffmpeg`.

```bash
git clone https://github.com/shogun101/bitsplain ~/.claude/skills/bitsplain
```

## Use

Open Claude Code and type:

```text
bitsplain https://github.com/ollama/ollama
```

A few minutes later you have `film.mp4` and `poster.png` in a folder of their own.

## Voice

The narrator uses ElevenLabs with your own key. It is the only key bitsplain needs.

```bash
export ELEVENLABS_API_KEY=your-key
```

No key? The film still renders, with captions, sound effects and music.

## Inside the repo

| Folder | What it holds |
| --- | --- |
| `SKILL.md`, `reference/` | How Claude writes the script, casts the film and draws a scene |
| `kit/` | The pixel-art kit: characters, 15 painted places, shapes, text |
| `sfx/` | Quiet sound effects and three music loops, all made in code |
| `scripts/film.js` | Three commands: `voice`, `check`, `render`. No npm packages |
| `examples/hello/` | A small finished film folder to read |

## Two rules it keeps

- Every fact, number and name comes from the source.
- A public figure appears only if the source names them, and only doing what the source reports.

## Licence

MIT.
