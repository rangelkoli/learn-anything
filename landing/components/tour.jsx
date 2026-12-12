"use client"

import { useRef, useState } from "react"
import { Words } from "@/components/words"

// `focus` is the part of the screenshot the zoomed panel centres on (CSS background-position).
const steps = [
  {
    title: "Ask a question",
    text: "Start with something you want to understand, like “Why is a hash table so fast?”",
    image: "home-dark",
    focus: "100% 50%",
    alt: "New chat with a question box and shortcuts for explanations, quizzes, diagrams and study plans",
  },
  {
    title: "Ask a follow-up",
    text: "Select the step that lost you. Ask for an example without losing your place in the lesson.",
    image: "lesson-close",
    focus: "100% 45%",
    alt: "A data structures lesson on the whiteboard with handwritten notes, a flowchart, and Part 2 selected in the question box",
  },
  {
    title: "Take a quiz",
    text: "Try a question from your topic, then compare your answer with the worked solution.",
    image: "quiz",
    focus: "100% 40%",
    alt: "A multiple-choice derivatives quiz with formula options and one answer selected",
  },
  {
    title: "Review later",
    text: "Put the topic on the revision calendar. When it comes due, explain it from memory, then compare with your lesson.",
    image: "calendar",
    focus: "100% 0%",
    alt: "Revision calendar for December 2026 with scheduled reviews, upcoming counts, and a topic ready to schedule",
  },
]

export function Tour() {
  const [active, setActive] = useState(0)
  const dialog = useRef(null)
  const step = steps[active]

  return (
    <section className="tour" id="how-it-works" aria-labelledby="tour-title" data-reveal>
      <div className="wrap">
        <div>
          <small className="fade">How it works</small>
          <h2 id="tour-title"><Words>Inside a <em>lesson.</em></Words></h2>
          <ol className="fade">
            {steps.map(({ title, text }, index) => (
              <li key={title}>
                <button type="button" aria-expanded={index === active} onClick={() => setActive(index)}>
                  <span>0{index + 1}</span>{title}
                </button>
                {/* The timer is a CSS animation. When it ends, the next step opens. It pauses on hover and focus. */}
                {index === active && <><p>{text}</p><i className="timer" onAnimationEnd={() => setActive((index + 1) % steps.length)} /></>}
              </li>
            ))}
          </ol>
        </div>
        <button type="button" className="preview fade" aria-label={`Enlarge screenshot: ${step.title}`} onClick={() => dialog.current.showModal()}>
          {steps.map(({ image, focus }, index) => (
            <span key={image} className={index === active ? "shot on" : "shot"} style={{ "--shot": `url(/tour/${image}.webp)`, backgroundPosition: focus }} />
          ))}
          <span className="zoom" aria-hidden="true">↗</span>
        </button>
        <dialog ref={dialog} aria-label={step.title} onClick={event => {
          if (event.target === dialog.current) dialog.current.close()
        }}>
          <button type="button" onClick={() => dialog.current.close()}>Close ×</button>
          <div><img src={`/tour/${step.image}.webp`} alt={step.alt} loading="lazy" /></div>
        </dialog>
      </div>
    </section>
  )
}
