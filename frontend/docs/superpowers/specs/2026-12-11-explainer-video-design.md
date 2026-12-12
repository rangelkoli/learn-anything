# Explainer videos: design

Status: designed, not built. It replaces the "Videos, later" notes in `2026-12-08-daily-learning-design.md`. A throwaway prototype has run end to end. Its results are under "What the prototype showed", and one decision is open there.

## Intent

Some ideas land faster when you watch them than when you read them. After the whiteboard answers your first question on a topic, the app also makes a short narrated video of the same lesson. Claude Code writes the animation as Remotion code, a local voice reads the narration, and the server renders one MP4 you can watch, rewatch and download.

## What you decided

- Claude Code with the Remotion skill writes real Remotion code for each video. The 12-08 idea of fixed scenes fed by scene data is dropped, because it would only add a voice to the whiteboard you already have.
- A separate video agent does this. The chat agent keeps WebSearch as its only tool and still never writes a file.
- The first question of a topic gets a video automatically. Follow-ups get one when you press Watch.
- Automatic only when that first answer is an explanation with at least 3 text parts. A quiz or a study plan gets no automatic video. Watch still works on any answer.
- The video teaches the same lesson as the whiteboard. The agent gets the finished answer as its outline, so the video starts after the answer ends.
- 60 to 90 seconds, 5 to 8 scenes, 1280 by 720, 30 frames a second, landscape.
- The voice is Kokoro, running on your computer through `kokoro-js`. One English voice, normal pace, no picker. The app still holds no API key.
- The server renders an MP4 once and the app plays the file. Generated code never runs in the app's own page.
- A Watch button sits in the dock beside Back and Next. It shows the stage, lights up when the video is ready, and opens the video in an overlay. Nothing autoplays.
- The overlay has the browser's own controls, speed, a captions toggle, a download link and Regenerate.
- The agent can read, and can write only its script and its scene files. It has no shell. The server runs voice and render itself.
- Everything on screen is drawn in code, in the app's hand-drawn whiteboard style. No photos, no generated images, nothing fetched from the web.
- Narration comes first. Real audio lengths set each scene's length, and the agent then animates to those lengths.
- Captions are a subtitle track built from the narration sentences. Nothing is burned into the picture.
- A failed render goes back to the agent with the error, at most twice. After that the button says the video failed and offers Retry. The whole job stops at 10 minutes. A server restart during a job counts as a failure.
- Videos use Claude whatever the chat's model picker says. The default is `claude-opus-5-5`, set in one place on the server.
- Videos run one at a time in their own queue. A video never delays a chat answer.
- A follow-up's video covers only that answer, with one recap sentence from its parent. It skips quiz visuals and ends on a one-line recap.
- Regenerate replaces the video. There is no history and no way to steer it with text.
- You can cancel a queued or running video from the button. Deleting the chat cancels it too.
- When a topic comes due in the revision calendar and its first answer has a video, the calendar shows a Watch link. Revision never starts a new video.
- `npm run setup:video` fetches the voice model and Remotion's browser once. Until it has run, the Watch button tells you to run it.
- `VIDEO_AUTO=0` turns automatic videos off. The button keeps working.
- This stays a personal app for one person, so Remotion's free licence applies. If it becomes a company product, check the licence before shipping.

## Non-goals

Voice on the whiteboard itself, a voice or language picker, portrait video, editing a video after it is made, sharing or hosting, videos from Codex, and making videos at revision time.

## What would make it a failure

- The video says something the lesson does not.
- You wait for a video before you can read the lesson.
- A spinner that never ends.
- Videos use up your Claude subscription without you noticing. The off switch and the one-at-a-time queue are there for this.

## How one video gets made

The browser asks for a video and the server does the rest. Each step sets the status the button shows.

1. **Request.** After a first answer finishes and is saved, the browser posts the question and the text of its parts to the server, marked as automatic. Pressing Watch posts the same thing, not marked. The server drops an automatic request when `VIDEO_AUTO=0` or when there are fewer than 3 text parts. Both rules live on the server so there is one place to change them. Status `queued`.
2. **Work folder.** The server copies the template project to `data/videos/<exchangeId>/work`. The copy shares the template's installed packages.
3. **Script.** Status `script`. The server runs `claude -p` in the work folder with the lesson as input. The agent writes `script.json`. The server checks it with `zod`: 5 to 8 scenes, each a list of sentences, 140 to 230 words in total. That word count is what keeps the video near 60 to 90 seconds. A bad script goes back to the agent once.
4. **Voice.** Status `voice`. The server reads each sentence with Kokoro into its own audio file and measures it. It writes `timing.json`, which gives every scene and sentence a start frame and a length, with a short pause between sentences and a longer one between scenes. It writes `captions.vtt` from the same numbers, one cue per sentence.
5. **Animation.** Status `animate`. The server resumes the same Claude session and hands it `timing.json`. The agent writes one file per scene under `src/scenes/`.
6. **Render.** Status `render`. The server puts every template file outside `src/scenes/` back as it was, checks the scene files, type-checks, then runs `remotion render`. If a check or the render fails, the last lines of the error go back to the agent. Two fixes at most.
7. **Done.** Status `ready`. The server keeps `video.mp4` and `captions.vtt` and deletes the work folder. On failure it keeps the work folder so you can see what went wrong, and sets status `failed` with a short reason.

The template owns the timing. Its root file reads `timing.json`, sets the video's length, plays each scene for its frames and starts each sentence's audio on its frame. The agent writes pictures only, so sound and picture cannot drift apart because of something the model wrote.

## What the agent may do

The video agent runs like a chat run with these differences:

- Tools are Read, Write and Edit. No shell, no WebSearch, no web fetch.
- Write and Edit are allowed only for `script.json` and files under `src/scenes/`.
- `Read` is left out of the allow list on purpose. Reads inside the project need no permission, and Claude Code then refuses every read outside it. With `Read` in the list the agent could read any file on the computer.
- It keeps a session, because step 5 and the fixes resume step 3.
- It does not pass `--disable-slash-commands`, which the chat runs pass and which turns skills off.
- The template's `CLAUDE.md` tells it to read the Remotion skill in `.claude/skills/remotion-best-practices/` and the style kit before it writes anything. That needs Read only, so it works even if the restricted tool list hides the Skill tool.
- API keys are stripped from its environment, as they are for chat.

The prototype showed these rules hold. Three server checks stay as a second layer:

- Before every render the server restores all template files outside `src/scenes/`. Anything else the agent changed is gone.
- Scene files may import only `react`, `remotion`, the allowed `@remotion` packages and the style kit. A scene file with a web address, `fetch`, `require` or a dynamic import is rejected.
- The render browser starts through a small wrapper script. The wrapper drops Remotion's own proxy flags and points the browser at a proxy that does not exist. Chrome skips proxies for addresses on this computer, so Remotion's local server still works and every other request fails, raw IP addresses included.

Scene code runs only in that browser. The bundler packs it without running it, and the files that do run in Node are the ones the server restores. This is still not a full sandbox. The browser can reach other programs listening on this computer.

## What gets stored

One new table.

| Column | Holds |
|---|---|
| `exchange_id` | The answer this video belongs to. Primary key. Deleted with its exchange. |
| `status` | `queued`, `script`, `voice`, `animate`, `render`, `ready` or `failed` |
| `error` | A short reason, when failed |
| `seconds` | Length of the finished video |
| `created_at` | When it was requested |

Files live in `data/videos/<exchangeId>/`: `video.mp4` and `captions.vtt`, plus `work/` while a job runs or after one fails. `data/videos/` is not committed.

The queue lives in memory. One cleanup runs when the server starts and after any chat or project is deleted. It marks every unfinished row `failed` at startup, and it removes every folder that has no row. Cancel deletes the row and the folder, which puts the plain Watch button back.

## Server routes

| Route | Does |
|---|---|
| `GET /api/videos` | Every row, whether setup has run, and whether automatic videos are on |
| `GET /api/videos/:exchangeId` | One row. The browser asks every 2 seconds while a job is running. |
| `POST /api/videos/:exchangeId` | Start, retry or regenerate. Body has the question, the part texts, the recap sentence and the automatic mark. |
| `DELETE /api/videos/:exchangeId` | Cancel or remove |
| `GET /api/videos/:exchangeId/video.mp4` | The file. It must answer range requests or seeking breaks. |
| `GET /api/videos/:exchangeId/captions.vtt` | The subtitle track |

All of them sit behind the existing loopback guard.

## Where things would go

| File | Does |
|---|---|
| `server/video-jobs.js` | The queue, the seven steps, the 10 minute stop, cancel, cleanup |
| `server/video-api.js` | The routes above |
| `server/video-voice.js` | Kokoro, one sentence in, one audio file and its length out |
| `server/workspace-store.js` | Gains the `videos` table |
| `video-template/` | A small Remotion project with its own `package.json`, the root file that reads `timing.json`, the style kit, `CLAUDE.md` and a copy of the Remotion skill |
| `src/components/watch-button.jsx` | The dock button and its states |
| `src/components/video-overlay.jsx` | The player |
| `src/hooks/use-videos.js` | Loads rows, polls a running job, posts requests |
| `src/components/lesson-bar.jsx` | Shows the Watch button |
| `src/components/revision-calendar.jsx` | Shows the Watch link on due topics |

The template is its own package and is written in TypeScript, as the Remotion skill expects. Remotion never enters the app's own bundle.

The style kit holds Shantell Sans as a local font file, the four marker colours, the wobbly stroke helpers and KaTeX, so a video looks like the board it came from.

## Setup

`npm run setup:video` does three things: installs the template's packages, fetches a browser with `remotion browser ensure --chrome-mode=chrome-for-testing`, and reads one sentence with Kokoro so the model downloads. Together they take about 1.5 GB of disk. `GET /api/videos` reports whether all three are present.

Use Chrome for Testing, not Remotion's default headless shell. On macOS 27.2 the default shell never fires an animation frame, so every render times out while loading the root component. Chrome for Testing and installed Google Chrome both render.

## What the prototype showed

A throwaway version ran on this Mac, an M2 with 16 GB, on 2026-12-11. It lives in `video-proto.local/`, which git ignores. Nothing in it is meant to be kept.

One full run on a seven-part binary search lesson, with `claude-opus-5-5`, made a 74.6 second video on the first try with no fixes.

| Step | Seconds |
|---|---|
| Script, agent pass 1 | 17 |
| Voice, 16 sentences | 33 |
| Animation, agent pass 2 | 217 |
| Type-check | 4 |
| Render | 231 |
| Whole job | 502 |

The four questions:

1. **Does it fit in 10 minutes?** Yes, with 98 seconds to spare, when nothing goes wrong. A fix after a failed render costs another agent pass and another 4 minute render, so it does not fit. Raising render concurrency from 4 to 8 did not help. See the open decision below.
2. **Is Kokoro fast enough?** Yes. It makes speech about 1.7 times faster than it plays, and the model is 96 MB. Whether it is pleasant is yours to judge. Samples of four voices are in `video-proto.local/voice-samples/`. The run used `af_heart`.
3. **Do the write limits hold?** Yes. The agent wrote `script.json` and scene files. Claude Code refused writes to the project root, to `src/`, to `CLAUDE.md` and to a folder outside the project.
4. **Can the render run with the network blocked?** Yes, with the wrapper script described under "What the agent may do". A scene that loaded a picture from the web failed to render, by host name and by raw IP address, and the real video rendered under the same block.

Other things it turned up:

- The agent's two passes cost about 1.03 dollars at API prices. On a subscription that is usage, not money, and it is a fair measure of what one video takes.
- The work folder can link to the template's `node_modules` and still render. No copy is needed.
- `~/.claude/skills/remotion-best-practices` is a link to another folder. Copy what it points to, or the template gets a dead link.
- Remotion writes its bundle to the system temp folder. Point `TMPDIR` at `data/videos/` if the main disk is nearly full, as it is on this Mac.
- The agent made its own `src/scenes/shared.tsx` for pieces used by several scenes. The scene check allows that, and it should.

### Open decision

The 10 minute stop and the two fixes cannot both stand. Pick one:

- Raise the stop to 15 minutes. One fix after a failed render then fits.
- Keep 10 minutes and render a handful of single frames before the full render. A scene that crashes is caught in seconds, and the fix happens before the 4 minute render. This is not tested yet.
- Render at 24 frames a second, which cuts the render by about a fifth and still leaves no room for a fix.

The second is the better one. Most failures are a scene that throws, and a few still frames find that.

## Checks once built

- `script.json` checks, `timing.json` arithmetic and the captions file get `node --test` tests with fixed inputs.
- The scene file check gets a test with one good file and one file per rejected thing.
- The cleanup gets a test: unfinished rows become failed, orphan folders go.
- One run in the browser with real Claude calls: ask a first question, watch the stages, play the video with captions, regenerate it, cancel one, and delete the chat.

## What this changes in earlier specs

- `2026-12-08-daily-learning-design.md`, "Videos, later". Its four worked-out points are all replaced by this document. That section now points here.
- `2026-12-09-cli-chat-agents-design.md`. A chat still never writes files or runs commands. The video agent is a separate run with its own narrow permissions.
- `2026-12-11-whiteboard-design.md`. Voice stays a non-goal for the whiteboard. The voice is in the video only.
