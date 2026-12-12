import { Brand } from "@/components/brand"
import { Lesson } from "@/components/lesson"
import { LessonCheck } from "@/components/lesson-check"
import { Motion } from "@/components/motion"
import { Scene } from "@/components/scene"
import { Tour } from "@/components/tour"
import { Waitlist } from "@/components/waitlist"

// Left to right across the night sky. x and y are percentages of the sky, and the same points draw the line between them.
const stars = [
  { x: 7, y: 76, ask: "Why is the sky blue?" },
  { x: 24, y: 30, up: true, ask: "How do vaccines work?" },
  { x: 42, y: 70, ask: "What is entropy?" },
  { x: 59, y: 24, up: true, ask: "What causes the tides?" },
  { x: 77, y: 66, ask: "How do planes stay up?" },
  { x: 93, y: 30, up: true, ask: "Why do cats purr?" },
]

export default function Home() {
  return (
    <>
      {/* Gives every hand-drawn SVG on the page its wobble. */}
      <svg className="defs" aria-hidden="true">
        <filter id="rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="1" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* Moonlight: turns the daytime painting into shades of night blue. */}
        <filter id="moonlight" colorInterpolationFilters="sRGB">
          <feColorMatrix values=".1 .2 .08 0 -.03  .15 .28 .12 0 -.02  .2 .4 .2 0 .05  0 0 0 1 0" />
        </filter>
      </svg>
      <Motion />
      <main id="top">
        <section className="hero">
          <header className="wrap">
            <Brand />
            <a href="#how-it-works">See the app</a>
          </header>
          <div className="pitch wrap">
            <h1>Ask why.<br />See it drawn.</h1>
            <p>Learn Anything explains your question step by step on a whiteboard, then quizzes you on what stuck.</p>
            <Waitlist id="waitlist" />
          </div>
          <Lesson />
        </section>
        <LessonCheck />
        <Tour />
        <section className="night" data-reveal>
          <div className="stars wrap" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d={"M" + stars.map(({ x, y }) => `${x} ${y}`).join("L")} /></svg>
            {stars.map(({ x, y, up, ask }) => <span key={ask} className={up && "up"} style={{ left: `${x}%`, top: `${y}%` }}>{ask}</span>)}
          </div>
          <div className="wrap">
            <h2>What will you ask first?</h2>
            <Waitlist />
          </div>
          <Scene />
          <footer className="wrap">
            <Brand />
            <nav aria-label="Footer">
              <a href="#lesson">Sample lesson</a>
              <a href="#check">Quiz</a>
              <a href="#how-it-works">See the app</a>
            </nav>
          </footer>
        </section>
      </main>
    </>
  )
}
