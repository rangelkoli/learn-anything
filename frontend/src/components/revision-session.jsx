import { useContext, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react'
import { Streamdown } from 'streamdown'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ChatSelectionContext } from '@/lib/chat-agent-context'
import { BOARD_REHYPE_PLUGINS } from '@/lib/markdown'
import { completeRevision, diffDays, formatFullDate } from '@/lib/revision'
import { revisionCards } from '@/lib/revision-lesson'
import { fallbackQuiz, ratingFor, recalledCount, savedQuiz, scoreOf } from '@/lib/revision-quiz'
import { cn } from '@/lib/utils'

const BOARD_TEXT = 'font-[family-name:var(--font-marker)] text-2xl leading-snug text-[var(--marker-ink)] text-pretty'

async function postJson(path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || `The server answered ${response.status}.`)
  return data
}

// One request per chat, however many components ask: the topic on screen and the one read ahead.
const writing = new Map()
function writeQuiz({ chat, title }, selection) {
  if (!writing.has(chat.id)) {
    const request = postJson('/api/revision/quiz', { title, cards: revisionCards(chat), ...selection })
      .then(({ questions }) => ({ exchangeCount: chat.exchanges.length, questions }))
      .finally(() => writing.delete(chat.id))
    writing.set(chat.id, request)
  }
  return writing.get(chat.id)
}

/**
 * The questions for `item`, written by the model and saved on the chat until its review is done.
 * When they can't be written, the learner's own questions stand in.
 */
function useQuiz(item, selection, latest) {
  const [failure, setFailure] = useState(null)
  const [tries, setTries] = useState(0)
  const id = item?.chat.id
  const saved = item ? savedQuiz(item.chat) : null
  const hasSaved = saved !== null

  useEffect(() => {
    if (!id || hasSaved) return
    let cancelled = false
    setFailure(null)
    writeQuiz(item, selection).then(
      (quiz) => {
        if (cancelled) return
        // This runs seconds later: the chat and the dispatch from the render that asked are both stale.
        const { items, dispatch } = latest.current
        const revision = items.find((each) => each.chat.id === id)?.chat.revision
        if (revision) dispatch({ type: 'setRevision', id, revision: { ...revision, quiz } })
      },
      (error) => !cancelled && setFailure({ id, message: error.message }),
    )
    return () => {
      cancelled = true
    }
  }, [id, hasSaved, tries]) // eslint-disable-line react-hooks/exhaustive-deps

  // With no item there is no id, and no failure either: `failure?.id === id` would call that a match.
  const failed = failure && failure.id === id ? failure.message : null
  return {
    questions: saved ?? (failed ? fallbackQuiz(item.chat) : null),
    failed,
    retry: () => setTries((n) => n + 1),
  }
}

const VERDICTS = {
  correct: { label: 'Correct', tone: 'text-[var(--marker-green)]' },
  partial: { label: 'Partly right', tone: 'text-[var(--marker-red)]' },
  wrong: { label: 'Not quite', tone: 'text-[var(--marker-red)]' },
}

/** One question: an answer from memory, a hint and a second try after a miss, then the answer. */
function Question({ item, selection, isLast, onDone }) {
  const [text, setText] = useState('')
  const [hinted, setHinted] = useState(false)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  // `verdict` is null when the answer could not be checked, and the learner marks it instead.
  const [outcome, setOutcome] = useState(null)
  const field = useRef(null)
  const answered = text.trim() !== ''

  useEffect(() => {
    if (hinted) field.current?.focus()
  }, [hinted])

  function offerHint(feedback) {
    setHinted(true)
    setNote(feedback)
  }

  async function check() {
    setBusy(true)
    let reply
    try {
      reply = await postJson('/api/revision/check', { question: item.question, reference: item.answer, answer: text, ...selection })
    } catch (error) {
      reply = { verdict: null, feedback: `Your answer couldn't be checked: ${error.message}` }
    }
    setBusy(false)
    if (reply.verdict === null || reply.verdict === 'correct' || hinted || !item.hint) setOutcome(reply)
    else offerHint(reply.feedback)
  }

  function giveUp() {
    if (item.hint && !hinted) offerHint(null)
    else setOutcome({ verdict: 'wrong', feedback: 'Read the answer, then say it back without looking.' })
  }

  const question = <p className={BOARD_TEXT}>{item.question}</p>

  if (outcome) {
    const verdict = VERDICTS[outcome.verdict]
    const next = isLast ? 'See how you did' : 'Next question'
    return (
      <div className="flex flex-col gap-5">
        {question}
        {answered && (
          <p className="border-l-2 pl-3 text-sm whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{text}</p>
        )}
        <p role="status" className="text-sm">
          {verdict && answered && <span className={cn('font-medium', verdict.tone)}>{verdict.label}. </span>}
          {outcome.feedback}
        </p>
        <div className="max-h-80 overflow-auto rounded-lg border bg-card p-4 text-sm [overflow-wrap:anywhere]" tabIndex={0}>
          <Streamdown mode="static" rehypePlugins={BOARD_REHYPE_PLUGINS}>{item.answer}</Streamdown>
        </div>
        {verdict ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button autoFocus onClick={() => onDone(scoreOf(outcome.verdict, hinted))}>
              {next}
              <ArrowRight aria-hidden="true" />
            </Button>
            {outcome.verdict !== 'correct' && answered && (
              <Button variant="ghost" onClick={() => onDone(scoreOf('correct', hinted))}>
                I had it right
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Compare it yourself:</span>
            <Button variant="outline" onClick={() => onDone(scoreOf('correct', hinted))}>I had it</Button>
            <Button variant="outline" onClick={() => onDone(0)}>I missed it</Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (answered && !busy) check()
      }}
    >
      {question}
      {hinted && (
        <div role="status" className="flex flex-col gap-1.5 border-l-2 border-[var(--marker-blue)] pl-3 text-sm">
          {note && <p>{note}</p>}
          <p>
            <span className="font-medium text-[var(--marker-blue)]">Hint: </span>
            {item.hint}
          </p>
        </div>
      )}
      <textarea
        ref={field}
        autoFocus
        rows={4}
        aria-label="Your answer"
        placeholder="Answer from memory, in your own words"
        className="block w-full resize-y rounded-lg border bg-background p-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
        value={text}
        readOnly={busy}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) event.currentTarget.form.requestSubmit()
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={!answered || busy}>
          {busy ? 'Checking…' : hinted ? 'Check again' : 'Check answer'}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={giveUp}>
          {item.hint && !hinted ? "I don't remember" : 'Show the answer'}
        </Button>
      </div>
    </form>
  )
}

/**
 * Today's topics one after another, a few questions each. Finishing a topic's questions rates it and
 * sets its next date. `items` are the scheduled topics to go through, kept current by the parent.
 */
export function RevisionSession({ items, today, dispatch, onExit, onOpenChat }) {
  const { selection } = useContext(ChatSelectionContext)
  const [topic, setTopic] = useState(0)
  const [scores, setScores] = useState([])
  const [result, setResult] = useState(null)
  const latest = useRef({ items, dispatch })
  useEffect(() => {
    latest.current = { items, dispatch }
  })

  const current = items[topic]
  const following = items[topic + 1]
  // A finished topic has given its questions up; asking again would write new ones for a review weeks away.
  const quiz = useQuiz(result ? null : current, selection, latest)
  // The next topic's questions are written while this one is answered.
  useQuiz(result || quiz.questions ? following : null, selection, latest)

  function answered(score) {
    const all = [...scores, score]
    if (all.length < quiz.questions.length) return setScores(all)
    const revision = completeRevision(current.chat.revision, ratingFor(all), today)
    dispatch({ type: 'setRevision', id: current.chat.id, revision })
    setResult({ recalled: recalledCount(all), total: all.length, nextDate: revision.nextDate })
    setScores([])
  }

  function nextTopic() {
    if (!following) return onExit()
    setTopic(topic + 1)
    setResult(null)
    setScores([])
  }

  const total = result?.total ?? quiz.questions?.length ?? 0
  const done = result ? total : scores.length

  let body
  if (result) {
    const comesBack = diffDays(today, result.nextDate) === 1 ? 'tomorrow' : `on ${formatFullDate(result.nextDate)}`
    body = (
      <div className="flex flex-col gap-5">
        <p className={BOARD_TEXT}>
          {result.recalled === result.total
            ? 'All of it came back.'
            : `You recalled ${result.recalled} of ${result.total}.`}
        </p>
        <p className="text-sm text-muted-foreground">
          This topic comes back {comesBack}.{!following && ' That was the last one for now.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button autoFocus onClick={nextTopic}>
            {following ? `Next topic: ${following.title}` : 'Finish'}
            {following && <ArrowRight aria-hidden="true" />}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChat(current.chat.id)}>
            <BookOpen aria-hidden="true" />
            Reread the lesson
          </Button>
        </div>
      </div>
    )
  } else if (!quiz.questions) {
    body = (
      <div role="status" className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">Writing new questions from your lesson. This takes a few seconds.</p>
        <Skeleton className="h-7 w-11/12" />
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="mt-2 h-28 w-full" />
      </div>
    )
  } else if (quiz.questions.length === 0) {
    body = (
      <div className="flex flex-col gap-4 text-sm">
        <p>This topic has no written explanation to ask about. Open it to look it over.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => onOpenChat(current.chat.id)}>
            <BookOpen aria-hidden="true" />
            Open topic
          </Button>
          <Button variant="ghost" onClick={nextTopic}>{following ? 'Skip it' : 'Finish'}</Button>
        </div>
      </div>
    )
  } else {
    body = (
      <>
        {quiz.failed && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>New questions couldn't be written: {quiz.failed} These are your own questions from the lesson.</span>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setScores([])
                quiz.retry()
              }}
            >
              Try again
            </Button>
          </p>
        )}
        <Question
          key={`${current.chat.id}:${scores.length}:${quiz.failed ? 'own' : 'new'}`}
          item={quiz.questions[scores.length]}
          selection={selection}
          isLast={scores.length + 1 === quiz.questions.length}
          onDone={answered}
        />
      </>
    )
  }

  return (
    <div data-slot="revision-session" className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={onExit}>
          <ArrowLeft aria-hidden="true" />
          Stop for now
        </Button>
        <p className="text-sm text-muted-foreground tabular-nums">Topic {topic + 1} of {items.length}</p>
      </div>
      <header className="flex flex-col gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{current.projectName}</p>
          <h2 className="text-xl font-semibold tracking-tight text-foreground text-balance">{current.title}</h2>
        </div>
        {total > 0 && (
          <div
            role="progressbar"
            aria-label="Questions answered"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            className="flex gap-1.5"
          >
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < done ? 'bg-[var(--marker-green)]' : 'bg-muted')} />
            ))}
          </div>
        )}
      </header>
      {body}
    </div>
  )
}
