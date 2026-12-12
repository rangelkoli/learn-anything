# Whiteboard: design

Status: built. It replaces the card canvas from `2026-12-09-branching-canvas-design.md`; the conversation is still a tree.

## Intent

Answers are short and arrive one small part at a time, written and drawn by hand on a whiteboard, the way a teacher would do it.

## What you decided

- One whiteboard per chat replaces the cards. Quizzes, sliders, charts and math render on it too.
- You press Next to get the next part. Nothing plays by itself. Back walks to earlier parts.
- A part is one idea: about 25 words and at most one drawing or visual. Usually 4 to 8 parts, fewer for simple questions.
- The board fills up. Earlier parts stay, slightly faded, and the camera follows the newest one.
- Notes are on the left and the drawing they describe is on the right. Later parts add to the same drawing.
- Seven hand-drawn kinds: boxes and arrows, tree, cycle, timeline, comparison, array, and a graph on axes. The AI describes the content; the app places it.
- Click a part to circle it and ask about it. With nothing clicked, a question is about the newest part.
- A follow-up gets its own area below, joined by an arrow. If parts were left unseen above, "Back to where you were" returns to them.
- The end zooms out to the whole answer and offers two or three follow-up questions.
- A chat reopens on the part where you stopped.
- Phones and touch tablets get one scrolling column with the same parts and Next.
- Answers from before the whiteboard show whole, with no Next.
- Shantell Sans for the handwriting. Black, blue, red and green markers, used only to tie a word to its piece of a drawing. Chalk on a blackboard in dark mode.

## Non-goals

Drawing on the board yourself, voice, free-form pictures, and the daily-learning design.

## What the AI writes

Plain text, so it streams and is stored as the message it already was:

- `---` on its own line separates parts.
- A `draw` code block holds a drawing: a kind, a name, then one item per line. Using the same kind and name in a later part adds to that drawing. The seven kinds are described in `OUTPUT_RULES` in `server/cli-prompt.js`.
- A `next` code block at the end holds the follow-up questions.
- `[word]{red}` colours a word.
- `render_ui` blocks still make interactive visuals. The server leaves a `[[surface:<id>]]` marker in the text, because a message stores its visuals apart from its words.

A line that makes no sense is skipped, and a drawing with nothing valid in it is left out while its notes still show. A part appears only once it is complete, so nothing half-written is ever on the board. Codex sends its whole answer at the end, so there the first part waits for all of them.

## Where things are

| File | Does |
|---|---|
| `src/lib/board.js` | Reads an answer into parts, rows and suggestions; writes the note that tells the AI what you have seen |
| `src/lib/drawing.js` | Places the seven kinds of drawing |
| `src/lib/sketch.js` | Turns lines and boxes into wobbly marker strokes with `roughjs` |
| `src/lib/lesson.js`, `src/hooks/use-lesson.js` | Where you are in an answer, Next and Back, keys, and the writing animation |
| `src/components/whiteboard.jsx` | The board, its arrows and its camera |
| `src/components/board-answer.jsx` | One answer on the board, also used by the phone column |

Each stored answer has two new numbers: `step`, how far you got (one past the last part means finished, empty means it is from before the whiteboard), and `parent_step`, the part it was asked about. Existing databases gain the two columns on the next start.

## Keys

Space or right arrow for Next, left arrow for Back, `/` to type. Pressing Next while a part is still writing itself completes it.
