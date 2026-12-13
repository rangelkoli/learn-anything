# Learn Anything

Run each command from the repository root in a separate terminal.

| Project | Local command | URL |
| --- | --- | --- |
| Vite app and its Node API | `npm --prefix frontend run dev` | http://localhost:5173 |
| FastAPI | `cd backend && uv run uvicorn main:app --reload --port 8001` | http://127.0.0.1:8001/docs |
| Landing page | `npm --prefix landing run dev` | http://localhost:4174 |

On a fresh checkout, install the dependencies with `npm --prefix frontend ci` and `npm --prefix landing ci` using Node 22.22 or newer. The FastAPI command uses uv and Python 3.13 or newer.

Vite proxies `/api` to the existing Node server on port 8000. FastAPI runs independently on port 8001 in the example above. The app uses `frontend/data/learn-anything.db` and FastAPI uses `backend/data/learn_anything.db`. Keep these databases separate. Both servers honor `LEARN_ANYTHING_DB`, so set overrides per process.

The app's environment example, design notes and video maker live under `frontend/`. Run `npm --prefix frontend test` to test the app and `npm --prefix frontend run build` to build it.

## Explainer videos (optional)

The app can turn an answer into a narrated video of about 75 seconds. To turn it on:

1. Install ffmpeg (`brew install ffmpeg` on a Mac).
2. Run `npm --prefix frontend run setup:video`.
3. Put a [Gemini API key](https://aistudio.google.com/apikey) in `frontend/.env.local` as `GEMINI_API_KEY=...` and restart the server. A key that is already in your shell works too.

Once it is on, the first answer of each topic gets a video without a button press. That sends the text of the lesson to Google and costs about 2 cents a video. Set `VIDEO_AUTO=0` to make videos only when you press Watch. Gemini's free tier allows 10 voice requests a day and a video takes 4, so it covers two videos a day.

## Daily revision reminder (macOS)

`npm --prefix frontend run remind -- --install 09:00` sends a notification every day at that time naming the topics due for revision, whether or not the app is running. `-- --uninstall` removes it, and `npm --prefix frontend run remind` sends one now. Reinstall after moving the repository or changing Node versions: the launchd job stores both paths.
