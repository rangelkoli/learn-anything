# Learn Anything landing page

A Next.js app, independent of the main app in `frontend/`. Its one page is prerendered at build time.

```sh
npm ci
npm run dev    # http://localhost:4174
npm run build && npm start
```

The app buttons lead to `NEXT_PUBLIC_APP_URL`, which defaults to the local Vite app at `http://localhost:5173`. The value is inlined at build time, so set it before building for deployment.

## Cloudflare Pages

Set the project root to `landing`, the build command to `npm run build`, and the output directory to `out` (relative to the project root). Use Node.js 22.22.3 by setting `NODE_VERSION=22.22.3`.

Set `NEXT_PUBLIC_APP_URL` to the deployed app URL in each Pages environment before building. Otherwise the buttons will point to localhost. Rebuild after changing the URL.

To preview the static export locally, run `npm run build && npm start` from this directory. This serves the files at http://localhost:4174 without publishing them.
