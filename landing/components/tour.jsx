"use client"

import { useRef, useState } from "react"

const steps = [
  {
    title: "Ask a question",
    text: "Start with something you want to understand, like “Why is a hash table so fast?”",
    image: "home-dark",
    alt: "New chat with a question box and shortcuts for explanations, quizzes, diagrams and study plans",
  },
  {
    title: "Explore the whiteboard",
    text: "Pick any step in the diagram and ask for another example without losing your place.",
    image: "lesson-close",
    alt: "A data structures lesson on the whiteboard with handwritten notes, a flowchart, and Part 2 selected in the question box",
  },
  {
    title: "Take a quiz",
    text: "Try a question from your topic, then compare your answer with the worked solution.",
    image: "quiz",
    alt: "A multiple-choice derivatives quiz with formula options and one answer selected",
  },
  {
    title: "Review later",
    text: "Put the topic on the revision calendar. When it comes due, explain it from memory.",
    image: "calendar",
    alt: "Revision calendar for December 2026 with scheduled reviews, upcoming counts, and a topic ready to schedule",
  },
]

export function Tour() {
  const [active, setActive] = useState(1)
  const dialog = useRef(null)
  const step = steps[active]

  return (
    <section className="tour" id="how-it-works" aria-labelledby="tour-title">
      <div className="wrap">
        <h2 id="tour-title">Bring your own question</h2>
        <ol>
          {steps.map(({ title, text }, index) => (
            <li key={title}>
              <button type="button" aria-pressed={index === active} onClick={() => setActive(index)}>
                <strong>{title}</strong>
                <span>{text}</span>
                <svg viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true"><path d="M3 8C50 3 110 10 170 5S270 3 297 7" /></svg>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="preview" aria-label={`Enlarge screenshot: ${step.title}`} onClick={() => dialog.current.showModal()}>
          <img key={step.image} className={step.image} src={`/tour/${step.image}.webp`} alt={step.alt} width="2880" height="1800" loading="lazy" />
        </button>
        <dialog ref={dialog} aria-label={step.title} onClick={event => {
          if (event.target === dialog.current) dialog.current.close()
        }}>
          <button type="button" onClick={() => dialog.current.close()}>Close</button>
          <div><img src={`/tour/${step.image}.webp`} alt={step.alt} loading="lazy" /></div>
        </dialog>
      </div>
    </section>
  )
}
