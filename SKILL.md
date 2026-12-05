---
name: bitsplain
description: Bitsplain a link. Turn any link into a 40 second vertical 8-bit explainer film with voiceover, drawn entirely in code. Works with articles, X posts and GitHub repositories (a repo is explained the way a senior engineer hands a codebase over). Use whenever someone shares a link or pastes text and wants an explainer video, a reel, a short, a "KT video" of a codebase, or says "explain this as a video", even if they never say "8-bit". Outputs a 1080x1920 MP4.
---

# Bitsplain

You make a short film from a source. You write the words and the pictures; `scripts/film.js` records the voice, checks your scenes, and renders the MP4. No video model is used: every frame is drawn by code you write against a small pixel-art kit.

A film is a folder. Make one per film, for example `./explainers/<short-name>/`. Call the script with its full path inside this skill's folder.

## Needs

- Node 18 or newer and `ffmpeg` on the PATH. If either is missing, say so and stop.
- Voice, in this order: an ElevenLabs key as `ELEVENLABS_API_KEY` (in the environment, or in a `.env` file in the film folder or the working directory) gives the best narrator. With no key, `film.js voice` uses the free local narrator if it is installed, and prints a one-line install command if it is not (`node <skill>/scripts/voice-local.js --install`, about 350 MB, once, needs Python 3.10 to 3.13). With neither, the film has captions, sound effects and music. Never print the key. If the film will be captions only, tell the user once how to get a voice (the install command, or a key), then carry on.

## The steps

1. **Read the source.** A web page: fetch it and keep the article text. An X post: fetch it; if it will not load, ask the user to paste the text. A GitHub repo: read the README, the file tree, the manifest and the entry files (`gh` or the raw URLs). Pasted text is used as it is. Save what you read to `source.txt`.
2. **Draw the look**: `node <skill>/scripts/film.js look <folder>`. It reads `source.txt` and prints this film's mood and colours, what an undescribed person looks like, how the opening number is shown and where the first and last scenes are set. Follow it. It is what keeps two films from looking alike.
3. **Write `plan.json`**: the script, the cast and the scenes. Rules in [reference/script.md](reference/script.md). For a repository also follow [reference/repos.md](reference/repos.md).
4. **Record the voice**: `node <skill>/scripts/film.js voice <folder>`. It prints every line with the frame each word is spoken on. Your scenes are timed against those words, so run this before you draw.
5. **Draw the scenes, all at the same time**: one file per scene in `scenes/<name>.js`, each holding one function. The contract and the whole kit are in [reference/scenes.md](reference/scenes.md). Scenes are independent of each other. If you can run subagents, you must: start one subagent per scene, all in a single message so they run together. This is what keeps a film to a few minutes, so do not draw the scenes one after another yourself. Give each subagent this brief, filled in:

   > Draw one scene of an 8-bit film. Read `<skill>/reference/scenes.md` in full, one example in `<skill>/examples/hello/scenes/`, and in `<folder>`: `plan.json`, `look.json` and the timing below. Write only `<folder>/scenes/<name>.js`. Your scene is `<name>`, lines `<first>` to `<last>`: `<place>`. `<action>`. Timing: `<the printed lines for this scene, with the frame of every word>`. Then run `node <skill>/scripts/film.js check <folder> <name>`, open `sheet-<name>.png` and look at it. Fix what is wrong (an error, a flat or empty place, a cast member cut off or floating, frames that look alike, no big moment), check once more, and stop. If the check blames a different scene, run it again; another scene is being written at the same moment. Do not run `voice` and do not edit other files. Report in three lines what happens.

   Without subagents, write the scenes yourself, shortest first.
6. **Check**: `node <skill>/scripts/film.js check <folder>`. Fix everything it reports. Then open `sheet.png` and look at it: it shows one frame per line, taken about two thirds of the way through the line, so an event tied to a late word may not be on it. For a scene that looks weak, run `check <folder> <scene>` and open `sheet-<scene>.png` (six frames across the scene).
7. **Render**: `node <skill>/scripts/film.js render <folder>`. It writes `film.mp4` and `poster.png`.
8. **Report**: the path to the MP4, its length, whether it has a voice, and anything you replaced or could not do.

## What to look for on the sheet

Fix a scene and check again when you see any of these:

- A film that looks like the last one: the same navy grid, the same kid in glasses, the same counter on a board. The look card exists to stop this; `check` warns when a film leans on the ready-made sets.
- A character alone on a flat colour. Every scene needs a painted place, the cast, and one clear prop or number.
- Two neighbouring lines with the same picture. Each line gets its own event.
- Anything drawn in the top band (above y = 110). The spoken words are drawn there for you.
- A cast member cut off by the frame edge. A person who is the subject under a third of the frame height, or a thing under a sixth.
- A scene that fell back to the plain dark-blue screen. It threw an error; `check` says why.

## Rules that do not bend

- Every fact, number, name and quote comes from the source. Nothing is invented, and no real person is shown doing or saying something the source does not report.
- A named public figure is only cast when their name is in the source text.
- No em dashes or en dashes in the script. No emoji.
- Sound stays far behind the narrator: at most 7 effects in a film, only the plain ones listed in the scene reference. The script enforces the levels; do not work around them.
- The film is the user's to post. Do not add a watermark, a logo or a call to action unless asked.
