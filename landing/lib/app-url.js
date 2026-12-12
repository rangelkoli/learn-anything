// Inlined at build time, so set it before `next build`. `||`, not `??`: an empty value falls back too.
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:5173"
