import { Brand } from "@/components/brand"
import { SiteHeader } from "@/components/site-header"
import { Board } from "@/components/board"
import { LessonCheck } from "@/components/lesson-check"
import { Tour } from "@/components/tour"
import { BranchCard } from "@/components/branch-card"
import { Words } from "@/components/words"
import { Motion } from "@/components/motion"
import { APP_URL } from "@/lib/app-url"

const asks = [
  ["Why is the sky blue?", "How do vaccines work?", "What makes a hash table fast?", "Why do we have leap years?", "How do planes stay up?", "What is a derivative?"],
  ["Why do cats purr?", "How does compound interest grow?", "What causes the tides?", "How do transformers read text?", "Why is the sea salty?", "What is entropy?"],
]

function Start() {
  return <a className="button" href={APP_URL}>Start learning <span aria-hidden="true">→</span></a>
}

// A row of questions drifting sideways. The list is doubled so the loop has no seam.
function Asks({ items }) {
  return <p className="asks" aria-hidden="true"><span>{[...items, ...items].map((ask, i) => <i key={i}>{ask}</i>)}</span></p>
}

export default function Home() {
  return (
    <>
      {/* Gives every hand-drawn SVG on the page its wobble. */}
      <svg className="defs" aria-hidden="true">
        <filter id="rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="1" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <Motion />
      <SiteHeader />
      <main id="top">
        <section className="hero">
          <img className="hero-mark" src="/icon.svg" alt="" width="72" height="72" />
          <h1>
            <Words>Your question, <em>illustrated.<svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true"><path d="M3 10C50 4 110 12 170 7S270 3 297 9" /></svg></em></Words>
          </h1>
          <p className="lead fade" style={{ "--i": 0 }}>Learn one step at a time on an interactive whiteboard. Ask about any step, then quiz yourself to see what stuck.</p>
          <div className="actions fade" style={{ "--i": 1 }}><Start /><a className="text-link" href="#lesson">Try a sample lesson <span aria-hidden="true">↓</span></a></div>
          <div className="landscape" aria-hidden="true">
            {/* The painting is cut into layers by depth, back to front, so they can move apart. */}
            <div className="scene">
              <img className="sun" src="/sun.webp" alt="" />
              {["clouds", "peaks", "hills", "forest", "birds"].map(layer => <img key={layer} className={layer} src={`/alpine/${layer}.webp`} alt="" />)}
            </div>
          </div>
        </section>

        <section className="lesson" aria-label="Sample lesson">
          <div className="wrap">
            <Board />
          </div>
        </section>

        <LessonCheck />
        <Tour />

        <section className="sticks wrap" id="remember" aria-labelledby="sticks-title">
          <div data-reveal>
            <small className="fade">Why it sticks</small>
            <h2 id="sticks-title"><Words>Remember what you <em>learn.</em></Words></h2>
          </div>
          <div className="tiles">
            <BranchCard />
            <article className="fade" data-reveal style={{ "--i": 1 }}>
              <h3>Recall beats rereading</h3>
              <p>When a topic comes due, explain it from memory first. Your rating sets the next date.</p>
              <div className="mini recall" aria-hidden="true">
                <i>Question 1 of 3</i>
                <strong>Why are mountains cold?</strong>
                <span>Explain it from memory. Can you give an example?</span>
                <p>Air gets pushed uphill, the pressure drops, it spreads out and that costs heat. Kilimanjaro has snow and it sits near the equator.</p>
                <i>How well did you recall the whole topic?</i>
                <div><b>Again<i>1d</i></b><b>Hard<i>2d</i></b><b className="picked">Good<i>3d</i></b><b>Easy<i>5d</i></b></div>
              </div>
            </article>
            <article className="wide fade" data-reveal>
              <div>
                <h3>Know when to review</h3>
                <p>Keep rating a topic “Good” and you’ll review it after 3 days, then 7, then 18. Miss a day? Find it under Overdue.</p>
              </div>
              <svg className="sketch" viewBox="0 0 520 250" aria-hidden="true">
                <g filter="url(#rough)">
                  <path pathLength="1" d="M40 16V206H506" />
                  <path pathLength="1" className="red" style={{ "--d": 1 }} d="M40 44C52 96 68 132 86 146" />
                  <path pathLength="1" className="blue" style={{ "--d": 2 }} d="M86 146V44" />
                  <path pathLength="1" className="red" style={{ "--d": 3 }} d="M86 44C112 84 158 116 194 126" />
                  <path pathLength="1" className="blue" style={{ "--d": 4 }} d="M194 126V44" />
                  <path pathLength="1" className="red" style={{ "--d": 5 }} d="M194 44C262 74 380 100 470 108" />
                  <path pathLength="1" className="blue" style={{ "--d": 6 }} d="M470 108V44" />
                  <path pathLength="1" className="red" style={{ "--d": 7 }} d="M470 44C484 49 496 54 506 58" />
                  <circle pathLength="1" className="blue dot" style={{ "--d": 2 }} cx="86" cy="44" r="3.5" />
                  <circle pathLength="1" className="blue dot" style={{ "--d": 4 }} cx="194" cy="44" r="3.5" />
                  <circle pathLength="1" className="blue dot" style={{ "--d": 6 }} cx="470" cy="44" r="3.5" />
                </g>
                <text className="blue" x="63" y="30">3d</text><text className="blue" x="140" y="30">7d</text><text className="blue" x="332" y="30">18d</text>
                <text x="86" y="228">day 3</text><text x="194" y="228">day 10</text><text x="470" y="228">day 28</text>
                <text x="18" y="120" transform="rotate(-90 18 120)">what you remember</text>
              </svg>
            </article>
          </div>
        </section>

        <section className="closing">
          <Asks items={asks[0]} />
          <div data-reveal>
            <h2><Words>What are you <em>curious about?</em></Words></h2>
            <div className="fade"><Start /></div>
          </div>
          <Asks items={asks[1]} />
        </section>
      </main>
      <footer>
        <div className="wrap">
          <Brand />
          <nav aria-label="Footer">
            <a href="#lesson">Try a lesson</a>
            <a href="#how-it-works">How it works</a>
            <a href="#remember">Revision</a>
            <a href="#top">Back to top ↑</a>
          </nav>
        </div>
        <img className="footer-mark" src="/icon.svg" alt="" width="120" height="120" />
        <p aria-hidden="true">Learn Anything</p>
      </footer>
    </>
  )
}
