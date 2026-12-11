# Daily learning: design

Status: waiting for approval. Nothing here is built yet.

## Intent

Learn Anything is a chat that explains any topic with interactive OpenUI replies. This project turns it into a personal tutor. You name something you are curious about, and it designs a path, tells you what to learn today, and brings back earlier topics for revision before you forget them.

It is for one person, learning out of open-ended curiosity. There is no exam and no deadline, so the path can branch when something catches your interest.

## What you asked for

- The AI designs the best learning path.
- The app shows what to learn that day.
- It includes revision of topics you have already learned.
- Lessons teach with OpenUI visuals. Explainer videos made with Remotion come later in the project.
- One user for now. Open-ended curiosity, no exam.

Everything else in this document is a proposal. The ones most worth checking are under "Calls to check".

## Goals

- Opening the app answers "what should I do today?" without an AI call or a wait.
- Revision happens by recalling an answer from memory, not by rereading.
- Missing a day, or a month, never breaks the plan.
- You can follow a tangent without losing progress.

## Non-goals

- Accounts, login, hosting, or use from other devices. It runs on your computer, as it does today.
- Deadlines, streaks, points, or reminders.
- Saving free chats or the follow-up questions you ask during a lesson. Lessons themselves are saved.
- Videos. They get their own design; see "Videos, later".

## What would make it a failure

- Revision piles up until opening the app feels like a chore.
- A changed path wipes out something you have learned.
- A wrong grade from Claude changes your schedule and you cannot correct it.

## Approaches

1. **Claude plans, teaches and grades; code schedules (chosen).** Each Claude call does one job and returns a checked result. Dates come from a spaced repetition library, so the same history always gives the same schedule. The trade-off is that the app can only do what its screens offer.
2. **An agent that runs everything.** One tutor agent with memory decides what you do each day. It is more flexible, but every visit costs a wait and money, and the schedule can drift for reasons nobody can trace.
3. **Generate the whole course up front.** Simple, but lessons cannot use what you have learned since, and a tangent wastes the lessons already written.

I recommended the first, and you asked for this document on that basis.

## The daily loop

```
+--------------------------------------------------+
| Learn Anything            Today   Paths   Ask    |
|                                                  |
| Today, about 21 minutes                          |
|                                                  |
| Revise   6 questions from 3 topics     [Start]   |
|                                                  |
| Learn something new                              |
|   Why matrices transform space  15 min [Start]   |
|   or: Dot products / Solving systems             |
|                                                  |
| Not sticking: Vector spaces       [Teach again]  |
+--------------------------------------------------+
```

### 1. Start a path

You type what you want to learn. Claude asks three to five short questions to find your level. You answer in your own words, or skip them and start as a beginner. Claude then writes a path of 6 to 15 topics. Each has a title, one sentence on what you will understand, a length in minutes, and its prerequisites.

You can have several paths at once. They share one daily time allowance.

### 2. See today's list

Code works this out from the database each time you open the app.

- A day runs from midnight to midnight on your computer's clock.
- Each revision question counts as 1 minute. A lesson counts as the length set in its path.
- Time used today is the questions answered today plus the lessons finished today.
- Revision comes first. The list holds every question due before midnight tonight, oldest first, up to the time you have left. The rest wait for tomorrow.
- If any time remains after that revision, even a few minutes, the list offers up to three new topics. It takes the first unlocked topic from each path, starting with the path you studied least recently, then fills any spare places with later unlocked topics in the same order. The first is the recommendation.
- A lesson you opened but did not finish is offered before any new topic.
- With nothing left, Today says you are done and shows how many questions are due tomorrow.

A topic is unlocked when every prerequisite is learned or marked as known. The limit only affects what Today suggests. You can start any unlocked topic from Paths at any time.

### 3. Learn a topic

Claude teaches the topic as a streamed OpenUI reply, using your level and the topics you have already learned. The finished lesson is saved, so reopening it is instant, and the topic counts as started from then. An interrupted lesson is not saved and starts again.

Below the lesson you can ask follow-up questions, which use the existing chat. Quizzes inside a lesson are practice and do not affect the revision schedule.

When you press **Finish lesson**, Claude writes three to five recall questions with model answers. The topic becomes learned and its questions are first due the next day.

You can also mark a topic you have not learned yet as **I know this**. It unlocks what follows and creates no questions. There is no undo.

### 4. Revise

Questions appear one at a time. You type an answer, or press **I don't know**, which counts as "again" without calling Claude.

| Grade | Meaning |
|---|---|
| again | Wrong, or missing the core idea |
| hard | Core idea right, with an important gap or error |
| good | Correct |
| easy | Correct, complete and precise |

You then see the grade, a sentence or two of feedback, the model answer, and the next date. You can change the grade there, and the schedule is recalculated as if that had been the grade all along.

With the settings below, answering "good" each time spaces a question 3, 14, 57, then 196 days apart. A forgotten question comes back within a day or two.

### 5. Adapt

- **Follow a tangent or change direction.** On a path, you type what you want, such as "go deeper on eigenvectors" or "skip the proofs". Claude rewrites the topics you have not started. Topics you have started, learned or marked as known never change.
- **Something is not sticking.** When at least two of a topic's questions were last graded "again", Today offers **Teach again**. Claude writes a new lesson that takes a different approach and addresses the questions you missed. It replaces the saved lesson. The questions and their schedule stay. The offer then disappears until one of those questions is graded "again" once more. A repeated lesson does not count towards the day's time.

The path never changes without you asking.

## How it is built

It stays one Node process: the API runs inside the Vite server, as `server/chat.js` does now. There is no agent harness, job queue or separate production server.

### Data

One SQLite file, `data/learn.db`, through Node's built-in `node:sqlite`. `data/` is added to `.gitignore`. Copying that file while the app is stopped is a full backup.

| Table | Holds |
|---|---|
| `settings` | One row: minutes per day |
| `goals` | Title, level summary written by Claude, created date |
| `topics` | Goal, position, title, summary, minutes, status (`planned`, `started`, `learned`, `known`), saved lesson, learned date, last taught-again date |
| `prerequisites` | Topic, and the topic it needs first |
| `cards` | Topic, question, model answer, due date, scheduling state |
| `reviews` | Card, your answer, grade, feedback, time, and the card's scheduling state before this review |

Keeping the earlier scheduling state on each review is what makes a changed grade exact. Only a card's latest review can be changed.

### API

| Request | Does |
|---|---|
| `GET /api/today` | Today's list |
| `PUT /api/settings` | Change minutes per day |
| `POST /api/level-questions` | Topic in, level questions out. Saves nothing |
| `POST /api/goals` | Topic and level answers in, saved path out |
| `GET /api/goals` | All paths with their topics |
| `POST /api/goals/:id/revise` | Your request in, updated path out |
| `DELETE /api/goals/:id` | Delete a path and everything learned in it, after a confirmation on screen |
| `GET /api/topics/:id` | A topic and its saved lesson |
| `POST /api/topics/:id/lesson` | Stream and save a lesson; also used for Teach again |
| `POST /api/topics/:id/finish` | Create the questions and mark the topic learned |
| `POST /api/topics/:id/known` | Mark a topic as known |
| `POST /api/cards/:id/review` | Grade an answer and set the next date |
| `PUT /api/reviews/:id/grade` | Change the grade of a card's latest review |
| `POST /api/chat` | Unchanged |

### Claude calls

| Call | Output |
|---|---|
| Level questions, path, path revision, recall questions, grading | JSON checked against a Zod schema |
| Lesson | Streamed OpenUI, with the same system prompt as chat so the prompt cache is shared |

All calls use `claude-opus-5-5`, the model the chat already uses, with the same fallback and error messages.

Code checks what a schema cannot. A topic's prerequisites must be finished or started topics from the same path, or topics earlier in the new list, which also rules out loops. A result that fails any check is retried once with the problem included, then reported as an error.

Claude is told to keep each lesson to half your daily time or less, so a lesson and some revision fit in one day.

### Scheduling

`ts-fsrs` version 5, with short-term steps turned off so every interval is a whole number of days, and random variation turned off. Version 6 asks for Node 24; version 5 gave the same dates in a test on the installed Node 22, so no upgrade is needed. `node:sqlite` prints an "experimental" warning on Node 22, which is harmless here.

### When something fails

- Each action saves everything or nothing. A failed Claude call leaves the database as it was, and the screen offers a retry.
- If grading fails, your typed answer stays in the box.
- Pressing a button twice is safe. Finishing a learned topic does nothing more, and a card that is not due today cannot be reviewed again.
- Requests keep the chat's existing checks on method, content type, size and shape.

## Tests

Run with the existing `node --test`, with a fixed clock, a temporary database and no Claude calls:

- Today's list: revision first, the time limit, time already used, a month away, unlocking, several paths.
- Path revision leaves started, learned and known topics untouched, and rejects bad prerequisites.
- Changing a grade gives the same schedule as if it had been the original grade.
- A second review of the same card on the same day is refused.

Then one run in the browser with real Claude calls: start a path, finish a lesson, and revise its questions with the clock moved forward a day.

## Build order

Each step leaves something usable.

1. Database, starting a path, and the Paths screen
2. Lessons, follow-up questions, and finishing a topic
3. Revision, grading, and the Today screen as the home page
4. Changing a path, and Teach again

## Videos, later

Videos are a separate project with their own design, after this one. Already worked out:

- Claude writes scene data, never Remotion code. The app's own React scenes play it in the browser.
- An `ExplainerVideo` component in a lesson or chat reply offers the video. Nothing is generated until you press its button.
- Narration audio sets the timing, using a text-to-speech service that returns timestamps.
- MP4 download renders in the browser.

Saved lessons are OpenUI text, so they can include videos later without changing the database.

## Calls to check

1. **Daily time is 30 minutes**, shared by all paths. You can change it in the app.
2. **It only runs on this computer.** Using it from your phone would need hosting and a login.
3. **You type answers and Claude grades them**, instead of multiple choice or grading yourself.
4. **New questions are first asked the next day**, not straight after the lesson.
5. **Today offers up to three new topics**, with one recommended, because you are learning out of curiosity.
6. **Changing a path applies at once**, with no preview or undo. Only topics you have not started are affected.
7. **Today becomes the home page.** The current chat moves to Ask and works as before.

## Left to the builder

- Visual design, within the existing shadcn and OpenUI components and theme
- Screen routing and file layout
- Exact prompts, schema field names and database column types
- Loading and empty states
