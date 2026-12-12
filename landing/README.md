# Learn Anything waitlist

Use Node 22.22.3 or newer and run `npm ci` from this directory.

- `npm run dev` starts Next.js on http://localhost:4174 and proxies signup requests to a local Worker on port 8797.
- `npm run build && npm start` serves the static export and API together on port 4174.
- Both commands apply migrations to local D1. Development data stays in .wrangler.
- `npm run deploy` builds the site, migrates the remote D1 database and publishes the Worker with its static assets. Use a Cloudflare account with access to the configured database. A static-only upload cannot process signups.

The Worker accepts JSON with an email field at POST /api/waitlist. The waitlist table stores normalized email addresses and UTC join times. Duplicate addresses retain their first join time. No email is sent automatically.

Check the production count with `npx wrangler d1 execute DB --remote --command="SELECT COUNT(*) FROM waitlist"`.
