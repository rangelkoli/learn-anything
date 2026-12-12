import { useMemo, useState } from 'react'
import { Streamdown } from 'streamdown'
import { Button } from '@/components/ui/button'
import { BOARD_REHYPE_PLUGINS } from '@/lib/markdown'
import { revisionCards } from '@/lib/revision-lesson'

export function RevisionLesson({ chat, children }) {
  const cards = useMemo(() => revisionCards(chat), [chat])
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [phase, setPhase] = useState('recall')
  const card = cards[index]

  function recall(next) {
    setIndex(next)
    setAnswer('')
    setPhase('recall')
  }

  if (!card) return (
    <div className="space-y-2 text-sm">
      <p>Open the topic to review it. There’s no saved explanation to show here.</p>
      {children}
    </div>
  )

  return (
    <section aria-label="Recall practice" className="min-w-0 space-y-3 rounded-lg bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
      <p className="text-xs font-medium text-muted-foreground" aria-live="polite">Question {index + 1} of {cards.length}</p>
      <p className="font-medium">{card.question}</p>
      {phase === 'recall' ? (
        <>
          <label className="block space-y-2">
            <span>Explain it from memory. Can you give an example?</span>
            <textarea rows={3} className="block w-full rounded-md border bg-background p-2" placeholder="Write here or answer out loud" value={answer} onChange={event => setAnswer(event.target.value)} />
          </label>
          <Button size="sm" onClick={() => setPhase('compare')}>Show explanation</Button>
        </>
      ) : (
        <>
          {answer.trim() && <p className="whitespace-pre-wrap border-l-2 pl-2">{answer}</p>}
          <p className="text-xs font-medium text-muted-foreground">From your lesson</p>
          <div className="max-h-72 overflow-auto rounded-md border bg-background p-3" tabIndex={0}>
            <Streamdown mode="static" rehypePlugins={BOARD_REHYPE_PLUGINS}>{card.explanation}</Streamdown>
          </div>
          <p>What did you miss? Try explaining it again without looking.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => recall(index)}>Try again</Button>
            {index + 1 < cards.length && <Button size="sm" onClick={() => recall(index + 1)}>Next question</Button>}
          </div>
          {index + 1 === cards.length && children}
        </>
      )}
    </section>
  )
}
