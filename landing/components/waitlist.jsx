"use client"

import { useState } from "react"

export function Waitlist({ id }) {
  const [status, setStatus] = useState("idle")
  const pending = status === "pending"
  async function join(event) {
    event.preventDefault()
    if (pending) return
    const email = new FormData(event.currentTarget).get("email")
    setStatus("pending")
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })
      if (response.status === 400) return setStatus("invalid")
      if (!response.ok || !(await response.json()).ok) throw new Error()
      setStatus("joined")
    } catch {
      setStatus("error")
    }
  }

  return (
    <div className="waitlist" id={id}>
      {status === "joined" ? <strong role="status">You’re on the waitlist!</strong> :
        <form onSubmit={join}>
          <input name="email" aria-label="Email address" type="email" autoComplete="email"
            required maxLength={254} placeholder="Your email address" readOnly={pending} />
          <button className="button" disabled={pending}>
            {pending ? "Joining…" : "Join the waitlist"}
          </button>
        </form>}
      <p role="status">
        {status === "error" ? "We couldn’t save your email. Please try again." :
          status === "invalid" ? "Enter a valid email address, including the domain." :
          "We’ll email you when early access opens."}
      </p>
    </div>
  )
}
