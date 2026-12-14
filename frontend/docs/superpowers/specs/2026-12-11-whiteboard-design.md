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
- Models that draw well make an original picture for each answer. It shows the subject itself, in a look of its own, and replaces the flow, tree, cycle and timeline kinds. It moves only when movement is the idea.
- Comparison, array and a graph on axes stay for every model, because position carries data there. The AI describes the content; the app places it.
- Opus, Sol and Astra make pictures. Sonnet, Haiku and Luna don't draw accurately enough, and Fable plans a picture for a minute or more before its first word. Those four keep all seven hand-drawn kinds: boxes and arrows, tree, cycle, timeline, comparison, array and graph.
- Answers already drawn with the old kinds still open as they were.
- Click a part to circle it and ask about it. With nothing clicked, a question is about the newest part.
- A follow-up gets its own area below, joined by an arrow. If parts were left unseen above, "Back to where you were" returns to them.
- The end zooms out to the whole answer and offers two or three follow-up questions.
- A chat reopens on the part where you stopped.
- Phones and touch tablets get one scrolling column with the same parts and Next.
- Answers from before the whiteboard show whole, with no Next.
- Shantell Sans for the handwriting. Black, blue, red and green markers, used only to tie a word to its piece of a drawing. Chalk on a blackboard in dark mode.

## Non-goals

Drawing on the board yourself, voice, and the daily-learning design.

## What the AI writes

Plain text, so it streams and is stored as the message it already was:

- `---` on its own line separates parts.
- A `draw` code block holds a drawing: a kind, a name, then one item per line. Using the same kind and name in a later part adds to that drawing. The kinds are described in `outputRules` in `server/cli-prompt.js`, which takes the model's `pictures` flag from `src/lib/chat-agents.js`.
- A `draw picture` block holds a line starting with `desc:`, for someone who can't see the picture, and then SVG on a 640 by 480 canvas. A later block with the same name is painted on top.
- A `next` code block at the end holds the follow-up questions.
- `[word]{red}` colours a word.
- `render_ui` blocks still make interactive visuals. The server leaves a `[[surface:<id>]]` marker in the text, because a message stores its visuals apart from its words.

A line that makes no sense is skipped, and a drawing with nothing valid in it is left out while its notes still show. A part appears only once it is complete, so nothing half-written is ever on the board. Codex sends its whole answer at the end, so there the first part waits for all of them.

A model that makes pictures is told, at the end of the learner's question, to start writing at once. Without that Opus often plans the whole picture before its first word, and the first part takes 10 to 60 seconds in place of 1. The same words in the system prompt don't help reliably.

## Pictures

- Each part's SVG is cleaned by itself, so a missing tag in one part can't break another. Only drawing elements and CSS stay. Anything that could run code or load a file is removed. A picture with nothing left to draw is left out, and the words still show.
- A picture sits in a shadow root inside a clipped box, so its CSS can't reach the rest of the app.
- A new part fades in. The parts already there are left alone, so their motion doesn't start over.
- When you go to a part that isn't beside the picture, it fades and its motion stops. With reduced motion on, nothing moves at all.
- Later questions send the description in place of the SVG.
- Four fonts come with the app: Shantell Sans, Geist, Source Serif 4 and JetBrains Mono. The app itself uses the first two. The browser fetches the others only when a picture uses them.

## Where things are

| File | Does |
|---|---|
| `src/lib/board.js` | Reads an answer into parts, rows and suggestions; writes the note that tells the AI what you have seen |
| `src/lib/drawing.js` | Places the seven kinds of drawing |
| `src/lib/picture.js` | Reads a picture into layers, checks its CSS, and swaps its SVG for the description in later questions |
| `src/lib/sanitize-picture.js` | Cleans a layer's SVG with DOMPurify |
| `src/lib/sketch.js` | Turns lines and boxes into wobbly marker strokes with `roughjs` |
| `src/lib/lesson.js`, `src/hooks/use-lesson.js` | Where you are in an answer, Next and Back, keys, and the writing animation |
| `src/components/drawing.jsx`, `src/components/picture.jsx` | Show a placed drawing and a picture |
| `src/components/whiteboard.jsx` | The board, its arrows and its camera |
| `src/components/board-answer.jsx` | One answer on the board, also used by the phone column |

Each stored answer has two new numbers: `step`, how far you got (one past the last part means finished, empty means it is from before the whiteboard), and `parent_step`, the part it was asked about. Existing databases gain the two columns on the next start.

## Keys

Space or right arrow for Next, left arrow for Back, `/` to type. Pressing Next while a part is still writing itself completes it.
