"use client"

import { useState } from "react"

const parts = [
  {
    text: "Start in the valley. The air here is squeezed by all the air stacked above it.",
    chip: "Part 1: Start in the valley. The air here is squeezed by all the air",
    question: "How heavy is the air stacked above the valley?",
  },
  {
    text: "Wind pushes the air up the slope. Higher up there is less air on top, so the pressure drops.",
    chip: "Part 2: Wind pushes the air up the slope. Higher up there is less air",
    question: "Why does pressure drop faster near the ground?",
  },
  {
    text: "With less squeeze, the air spreads out. Spreading takes energy, and the air pays with its own heat.",
    chip: "Part 3: With less squeeze, the air spreads out. Spreading takes energy",
    question: "Why does spreading out use energy?",
  },
]

export function BranchCard() {
  const [active, setActive] = useState(2)

  return (
    <article className="fade" data-reveal>
      <h3>Ask about any part</h3>
      <p>Click a part to circle it, then ask. The follow-up gets its own area below, and it only sees its own branch.</p>
      <div className="mini branch" role="group" aria-label="Lesson parts">
        {parts.map((part, i) => (
          <button
            key={part.chip}
            type="button"
            className={active === i ? "active" : undefined}
            aria-pressed={active === i}
            onMouseEnter={() => setActive(i)}
            onClick={() => setActive(i)}
          >
            {part.text}
            <svg aria-hidden="true">
              <g filter="url(#rough)">
                <rect pathLength="1" x="1%" y="3%" width="98%" height="94%" rx="16" />
              </g>
            </svg>
          </button>
        ))}
      </div>
      <div className="composer" aria-hidden="true">
        <span>
          <i>↳ Asking about</i>
          <b>{parts[active].chip}</b>
        </span>
        <p className="composer-input">{parts[active].question}</p>
      </div>
    </article>
  )
}
