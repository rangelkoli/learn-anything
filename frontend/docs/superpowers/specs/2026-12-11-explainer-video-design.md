# Explainer videos: design

Status: built. This replaces the "Videos, later" notes in `2026-12-08-daily-learning-design.md`.

## Intent

Some ideas land faster when you watch them than when you read them. After the whiteboard answers your first question on a topic, the app also makes a short narrated video of the same lesson. Gemini plans the scenes and reads them out, code in this repository draws them, and the server makes one MP4 you can watch, rewatch and download.

## What was decided

- The video teaches the same lesson as the whiteboard. It is made from the finished answer, so it starts after the answer ends.
- The first question of a topic gets a video automatically, when its answer has at least 3 parts with text. Follow-ups get one when you press Watch. Watch works on any answer.
- A video has seven scenes, runs for about 75 seconds, and is 1280 by 720 at 30 frames a second.
- Gemini supplies data, never code. Each scene picks one of eleven diagrams and fills it in. `video/board.js` draws all of them.
- A Watch button sits beside Back and Next. It shows the stage, lights up when the first scene can be played, and opens the video over the page. Nothing plays by itself.
- You can watch while the rest is still being made. When the MP4 is done it takes over at the same position.
- The finished video has the browser's own controls, speed and captions, with a download link and Regenerate. Regenerate replaces the video. There is no history.
- Videos are made one at a time in their own queue. A video never delays a chat answer.
- You can cancel a queued or running video. Deleting the chat cancels and removes its videos.
- A failed video shows a short reason and Retry. Retry keeps the plan and the voice clips that were already made. The whole job stops at 10 minutes. A server restart during a job counts as a failure.
- When a topic comes due and its first answer has a video, revision shows Watch beside it. Revision never starts a video.
- `VIDEO_AUTO=0` turns automatic videos off. The button keeps working.

Not included: voice on the whiteboard, a voice or language picker, portrait video, editing, sharing, and making videos at revision time.

## What would make it a failure

- The video says something the lesson does not.
- You wait for a video before you can read the lesson.
- A spinner that never ends.
- Videos cost money without you noticing. The off switch and the one-at-a-time queue are there for this.

## How one video gets made

The exchange has to be stored before it can have a video, so the browser waits for its save, then posts the question and the text of the parts. The server does the rest. A row in the `videos` table holds where it is.

| Status | Meaning |
|---|---|
| `queued` | Waiting for its turn |
| `script` | Gemini is planning the scenes |
| `voice` | The scenes exist and none has sound yet |
| `playable` | At least scene one can be watched while the rest is made |
| `ready` | `video.mp4` and `captions.vtt` exist |
| `failed` | `error` holds a sentence for the learner |

1. `server/video-jobs.js` writes `request.json` into the video's folder and starts `node video/run.mjs --job <folder>`.
2. Gemini 3.1 Flash-Lite plans seven scenes: a title, two spoken lines, two notes, a diagram and its labels. `video/plan.mjs` checks them. A plan that breaks a rule goes back with the reason, up to three tries.
3. Gemini 3.8 Flash TTS reads the lines in four requests, three at a time. Pauses in the sound decide where each line ends.
4. As each scene gets its sound it is published to `scenes.json`, and the browser can play it with the same `draw` function.
5. Skia draws the frames, FFmpeg encodes them and joins the sound. Only frames that change are drawn.
6. The server keeps the MP4 and the captions and deletes the rest. After a failure it keeps everything for Retry.

The job is a child process for three reasons. Cancel can kill it, a crash in the native drawing library cannot take the server down, and drawing does not hold up chat answers. It stops when its stdin closes, so it never outlives the server.

## What keeps it truthful

Gemini gets the lesson as its only authority, and these rules are checked in code:

- A chart may only plot numbers that are in the lesson. A lesson with fewer than two numbers gets no charts.
- An equation must be copied from the lesson word for word.
- Every label has to fit its drawing.

These checks cannot establish that a sentence is right. During the prototypes Gemini once said a tuning fork vibrates 440 times a year. The video is an aid to the lesson and the lesson stays the reference.

## Storage and routes

`videos` has one row per exchange: `exchange_id` (deleted with its exchange), `status`, `error`, `seconds` and `created_at`. Files are in `data/videos/<exchangeId>/`. With `LEARN_ANYTHING_DB` set they are in `<database file>.videos/`. The server deletes any folder there that has no row, at startup and after a chat or project is deleted.

| Route | Does |
|---|---|
| `GET /api/videos` | Every video, and what is missing to make them |
| `POST /api/videos/:exchangeId` | Start, retry or regenerate. The server drops an automatic request that its rules don't allow. |
| `DELETE /api/videos/:exchangeId` | Cancel or remove |
| `GET /api/videos/:exchangeId/<file>` | `video.mp4`, `captions.vtt`, and while it is being made `scenes.json` and the sound of each scene |

All of them sit behind the loopback guard.

## Setup

It needs a `GEMINI_API_KEY`, ffmpeg, and one `npm run setup:video`. Until all three are there, pressing Watch says which is missing. The text of a lesson goes to Google when its video is made. The job gets the Gemini key, and the chat CLIs have it removed from their environment.

## Why not Claude and Remotion

The first design had Claude Code write Remotion code for every video, with a local Kokoro voice. Four prototypes on the same binary search lesson changed that:

| Prototype | Finished MP4 | First scene |
|---|---|---|
| 1. Claude writes Remotion code, Kokoro voice | 502 s | 502 s |
| 2. Claude fills fixed Remotion scenes, Kokoro voice | 59 s | 28 s |
| 3. Canvas and Skia instead of Remotion, Gemini voice | not measured, hit the voice quota | 7 s after the script |
| 4. Gemini for script and voice | 27 s | 14 s |

Prototype 4 cost about 2 cents a video at December 2026 prices, against about 1 dollar for prototype 1. What was given up is a drawing made for one topic only. A topic that needs something the eleven diagrams can't show gets the closest one. The app now holds one API key, which the first design avoided.

## What this changes in earlier specs

- `2026-12-08-daily-learning-design.md`, "Videos, later". Its points are replaced by this document.
- `2026-12-09-cli-chat-agents-design.md`. Nothing changes: a chat still never writes files or runs commands.
- `2026-12-11-whiteboard-design.md`. Voice stays a non-goal for the whiteboard.
