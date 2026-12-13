# Illustrated lessons

This makes the app's explainer videos, and also runs by itself from the command line. It uses Gemini to turn a topic or lesson into seven scenes. One Canvas drawing function serves the live player and the Skia export. It accepts structured data only. Gemini never supplies executable code.

## Run

From the repository root, enter this directory. Use Node 22, FFmpeg on PATH and an exported GEMINI_API_KEY for cloud requests. Use a fresh run name for each new lesson.

```sh
cd frontend/video
npm ci
npm test
node run.mjs clouds "Why do clouds form?"
node run.mjs notes "Musical octaves" --lesson examples/octave.txt --preview
node run.mjs notes --resume
```

For a reproducible offline preview without an API key, use the reviewed storyboard.

```sh
node run.mjs sample "Musical octaves" --storyboard examples/octaves.json --preview
```

The output directory is runs.local/<name>. Preview writes plan.json and a contact sheet named sheet.jpg. Check facts, units, labels, order and visual focus before using a new plan. Edit plan.json and run with --resume --preview to inspect changes. Resume without --preview generates audio, reusing matching clips. It requires the existing plan and script metadata.

The full run sends the topic and optional lesson to Gemini 3.1 Flash-Lite, then sends narration to Gemini 3.8 Flash TTS in four groups. Open player.html alongside state.js, board.woff2 and the WAV files. Playback becomes available when scene one is ready. video.mp4 is the finished 720p export, captions.vtt holds sentence subtitles and report.json records timing and usage. A resumed run includes cached usage and excludes earlier wall time. The numbered MP4 files are silent intermediates. If a run fails, check the command output before using any earlier export.

## Jobs for the server

`node run.mjs --job <absolute dir>` is how `server/video-jobs.js` runs it. The directory holds request.json with `topic`, `question`, `parts`, `resume` and, for a follow-up, `previous`. With `resume` it reuses the plan and the voice clips that are there.

- Progress goes to stdout as one JSON object a line: `{"status":"script"}`, `{"status":"voice"}`, `{"status":"playable"}` once scene one has sound, and `{"seconds":83.2}` at the end.
- scenes.json holds the scenes that can be played so far, from the first one on.
- On failure the exit code is 2 and the last line of stderr is a sentence for the learner. The technical reason is above it.
- It stops when its stdin ends, so it never outlives the server.

One video takes one planning request, two when the first plan breaks a rule, and four voice requests. Gemini's free tier allows 10 voice requests a day, which is two videos.

## Scene contract

Each scene supplies a title, two spoken lines, two learner-facing notes and a diagram. The two zero-based focus indices control emphasis during the two lines. Optional Lucide icon names use PascalCase. Unknown icons fall back to numbers. The renderer animates each change for 18 frames at 30 fps, then holds the final image. Sentence boundaries are estimated from pauses near expected times.

| Kind | Labels | Meaning |
| --- | --- | --- |
| concept | 1–3 | Independent ideas |
| compare | 2 | Contrasting ideas |
| flow | 2–5 | Ordered steps |
| cycle | 3–5 | Repeating steps |
| tree | 3–5 | Parent followed by children |
| timeline | 2–5 | Chronological events |
| array | 3–12 | Indexed cells |
| equation | 1–2 | Successive plain text expressions |
| bars | 2–5 | Nonnegative quantities |
| line | 3–6 | Equally spaced observations |
| waves | 2 | Positive frequencies with a ratio up to 12 |

Bars, lines and waves require one numeric value per label. Automatically planned charts use numbers found in the lesson. Equations must appear there verbatim. These checks cannot establish factual accuracy or the meaning of a number. Reviewed storyboards can supply their own values and expressions. Narration is English. Specialized spatial diagrams, realistic simulations and arbitrary illustrations require additional drawing components.

To add a component, extend types and validation in plan.mjs, describe its semantics in the prompt and add a branch to draw in board.js. Keep the drawing function self-contained for offline playback. The tests exercise each kind at both size limits and check that cached still frames match live playback.
