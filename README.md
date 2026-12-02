# bitsplain

A Claude Code skill that turns any link into a 40 second 8-bit explainer film, with voiceover. Articles, X posts and GitHub repos. A repo is explained the way a senior engineer hands a codebase over.

No video model. Claude writes the script and draws every frame in code with a small pixel-art kit; one script records the voice and renders a 1080x1920 MP4.

![One frame per line of an example film](examples/hello/sheet.png)

## Install

```bash
git clone https://github.com/shogun101/bitsplain ~/.claude/skills/bitsplain
```

You need Node 18 or newer and `ffmpeg`.

## Use

Open Claude Code and say:

```text
bitsplain https://github.com/ollama/ollama
```

A film takes a few minutes. You get `film.mp4` and `poster.png` in a folder of its own.

## Voice

The narrator uses ElevenLabs. Put your key in the environment, or in a `.env` file where you run Claude Code:

```bash
export ELEVENLABS_API_KEY=your-key
```

Without a key the film still renders, with captions, sound effects and music.

## What is inside

- `SKILL.md` and `reference/`: how to write the script, cast the film and draw a scene.
- `kit/`: the pixel-art kit (characters, 15 painted places, shapes, text).
- `sfx/`: quiet sound effects and three music loops, all made in code.
- `scripts/film.js`: `voice`, `check` and `render`. No npm packages.
- `examples/hello/`: a small finished film folder to read.

## Rules it keeps

Every fact comes from the source. A public figure appears only if the source names them, and only doing what the source reports.

## Licence

MIT.
