export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/api/waitlist") return new Response(null, { status: 404 })
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } })
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return new Response(null, { status: 415 })
    }
    if (Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 413 })
    const data = await request.json().catch(() => null)
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : ""
    if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
      return Response.json({ ok: false }, { status: 400 })
    }
    try {
      await env.DB.prepare("INSERT INTO waitlist (email) VALUES (?) ON CONFLICT(email) DO NOTHING").bind(email).run()
      return Response.json({ ok: true })
    } catch {
      return Response.json({ ok: false }, { status: 503 })
    }
  },
}
