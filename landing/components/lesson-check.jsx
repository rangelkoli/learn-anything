"use client"

import { useState } from "react"
import { APP_URL } from "@/lib/app-url"

const answers = [
  { label: "The air gets squeezed together.", feedback: "Try again. Squeezing air actually warms it up. Think about what happens to pressure as you climb." },
  { label: "The air expands as pressure drops.", correct: true, feedback: "Exactly. As the air expands, it uses energy to push the surrounding air aside. That cools it down." },
  { label: "The air moves farther from the sun.", feedback: "The distance to the sun barely changes. What changes is the weight of the air above you." },
]

export function LessonCheck() {
  const [choice, setChoice] = useState(null)

  return (
    <section id="check" className="check wrap" aria-labelledby="check-title" data-reveal>
      <div className="fade">
        <small>Test yourself</small>
        <h2 id="check-title">Why does air cool as it <em>rises?</em></h2>
      </div>
      <div>
        <div role="group" aria-labelledby="check-title">
          {answers.map((answer, index) => (
            <button key={answer.label} className="fade" style={{ "--i": index + 1 }}
              aria-pressed={choice === answer} data-correct={!!answer.correct}
              onClick={() => setChoice(answer)}>
              <span aria-hidden="true">{choice === answer ? (answer.correct ? "✓" : "×") : "ABC"[index]}</span>
              {answer.label}
            </button>
          ))}
        </div>
        <div role="status">
          {choice && <p key={choice.label}>{choice.feedback}</p>}
        </div>
        <a className="button" href={APP_URL}>Ask your own question <span aria-hidden="true">→</span></a>
      </div>
    </section>
  )
}
