"use client"

import { useEffect, useRef, useState } from "react"
import { Words } from "@/components/words"

// One part = one idea: a note of about 25 words, plus one new box on the same drawing.
const parts = [
  { tone: "blue", box: "Valley air, 25 °C", note: ["Start in the valley. The air here is squeezed by all the air stacked above it. That squeeze is ", "pressure", "."] },
  { tone: "red", via: "pushed uphill", box: "Less pressure", note: ["Wind pushes the air up the slope. Higher up there is less air on top, so the pressure ", "drops", "."] },
  { tone: "green", via: "room to spread", box: "Air expands", note: ["With less squeeze, the air ", "spreads out", ". Spreading takes energy, and the air pays with its own heat."] },
  { tone: "blue", via: "spends heat", box: "Colder air, −1 °C", note: ["So it cools, about 6.5 °C for every 1,000 m. A 25 °C valley means roughly ", "−1 °C", " at 4,000 m."] },
]

const STEP = 94 // vertical distance between boxes in the drawing

export function Board() {
  const [shown, setShown] = useState(1)
  const stage = useRef(null)
  const board = useRef(null)
  const done = shown === parts.length
  const visible = parts.slice(0, shown)

  // On wide screens the CSS pins the board while its taller stage scrolls past. This is how far it can travel.
  // It is 0 on phones and with reduced motion, where nothing is pinned.
  const travel = () => stage.current.offsetHeight - board.current.offsetHeight

  useEffect(() => {
    const onScroll = () => {
      if (travel() < 1) return
      const passed = board.current.getBoundingClientRect().top - stage.current.getBoundingClientRect().top
      setShown(1 + Math.min(parts.length - 1, Math.floor(passed / travel() * parts.length)))
    }
    onScroll()
    addEventListener("scroll", onScroll, { passive: true })
    return () => removeEventListener("scroll", onScroll)
  }, [])

  // While pinned, scrolling turns the page, so the buttons scroll. Otherwise they step directly.
  function go(part) {
    if (travel() < 1) return setShown(part)
    const pinnedAt = parseFloat(getComputedStyle(board.current).top) || 0
    scrollTo({ top: scrollY + stage.current.getBoundingClientRect().top - pinnedAt + (part - 1) / parts.length * travel() + 2 })
  }

  return (
    <div className="stage" id="lesson" ref={stage}>
      <div className="board" ref={board}>
        <div className="board-body">
          <div className="notes" aria-live="polite">
            <h3>Why are mountains cold?</h3>
            {visible.map(({ tone, note: [before, word, after] }, i) => (
              <p key={i} className={i < shown - 1 ? "note past" : "note"}><Words>{before}<b className={tone}>{word}</b>{after}</Words></p>
            ))}
            {done && <p className="note closing-note"><a href="#check">Test yourself on this lesson ↓</a></p>}
          </div>
          <svg viewBox="0 0 300 342" role="img" aria-label={"Drawing so far: " + visible.map(part => part.box).join(", then ")}>
            <g filter="url(#rough)">
              {visible.map(({ tone, via }, i) => (
                <g key={i} className={tone} transform={`translate(0 ${i * STEP})`}>
                  {via && <path className="arrow" pathLength="1" d="M150 -44V-6M144 -14L150 -6L156 -14" />}
                  <rect pathLength="1" x="50" y="4" width="200" height="44" rx="3" />
                </g>
              ))}
            </g>
            {visible.map(({ tone, box, via }, i) => (
              <g key={i} className={"label " + tone} transform={`translate(0 ${i * STEP})`}>
                {via && <text className="via" x="164" y="-26">{via}</text>}
                <text x="150" y="31" textAnchor="middle">{box}</text>
              </g>
            ))}
          </svg>
        </div>
        <div className="dock">
          <button type="button" onClick={() => go(shown - 1)} disabled={shown === 1} aria-label="Back">←</button>
          <span>{done ? `All ${parts.length} parts` : `${shown} of ${parts.length}`}</span>
          <button type="button" className="go" onClick={() => go(done ? 1 : shown + 1)}>{done ? "Start over" : "Next"} <span aria-hidden="true">{done ? "↺" : "→"}</span></button>
        </div>
      </div>
    </div>
  )
}
