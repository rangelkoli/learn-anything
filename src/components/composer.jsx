import { useContext, useRef, useState } from 'react'
import { ArrowUp, Compass, Brain, Network, CalendarDays, CornerDownLeft, CornerDownRight, Square, Zap } from 'lucide-react'
import { useCopilotChatConfiguration } from '@copilotkit/react-core/v2'
import { cn } from 'cn'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CHAT_AGENTS, findChatModel, resolveChatSelection } from '@/lib/chat-agents'
import { ChatSelectionContext } from '@/lib/chat-agent-context'
import { COMPOSER_ACTIONS, getComposerMode, shouldSubmitOnKeyDown } from '@/lib/composer-state'

const starters = [
  { label: 'Explore a concept', prompt: 'Explain ', icon: Compass, color: 'text-violet-700 dark:text-violet-300 bg-violet-400/12' },
  { label: 'Quiz me', prompt: 'Quiz me on ', icon: Brain, color: 'text-amber-700 dark:text-amber-300 bg-amber-400/12' },
  { label: 'Visualize a topic', prompt: 'Draw a diagram of ', icon: Network, color: 'text-sky-700 dark:text-sky-300 bg-sky-400/12' },
  { label: 'Create a study plan', prompt: 'Create a study plan for ', icon: CalendarDays, color: 'text-emerald-700 dark:text-emerald-300 bg-emerald-400/12' },
]

const ACTION_BUTTON_STYLES = {
  idle: 'bg-foreground/[0.08] text-muted-foreground/50 dark:bg-white/[0.08] dark:text-white/30 cursor-default',
  ready: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 active:scale-95 cursor-pointer',
  busy: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 active:scale-95 cursor-pointer',
}

const ACTION_ICONS = {
  idle: <ArrowUp aria-hidden="true" className="size-[18px]" strokeWidth={2.25} />,
  ready: <ArrowUp aria-hidden="true" className="size-[18px]" strokeWidth={2.25} />,
  busy: <Square aria-hidden="true" className="size-3 rounded-[2px] fill-current" />,
}

const KBD_CLASS =
  'inline-flex h-5 items-center rounded-[6px] border border-border bg-foreground/[0.04] px-1.5 font-sans text-[11px] font-medium text-muted-foreground dark:bg-white/[0.06]'

const NEW_LINE_HINT = (
  <span
    aria-hidden="true"
    className="hidden items-center gap-1.5 text-xs text-muted-foreground opacity-0 transition-opacity duration-200 select-none group-focus-within/composer:opacity-100 sm:inline-flex"
  >
    <kbd className={KBD_CLASS}>Shift</kbd>
    <kbd className={KBD_CLASS}>
      <CornerDownLeft className="size-3" />
    </kbd>
    <span>for a new line</span>
  </span>
)

const STATUS = {
  idle: NEW_LINE_HINT,
  ready: NEW_LINE_HINT,
  busy: (
    <span role="status" className="inline-flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground select-none">
      <span
        className="size-1.5 shrink-0 rounded-full bg-foreground/60 animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="truncate max-sm:sr-only">Generating response…</span>
    </span>
  ),
}

// Switching to a model without fast mode drops the speed back to standard.
function pick(next) {
  const { chatModel, chatSpeed } = resolveChatSelection(next)
  return { chatModel, chatSpeed }
}

const REPLY_CONTEXT_CLASS =
  'mx-2 mt-2 flex items-center gap-2 rounded-2xl bg-foreground/[0.045] px-3 py-2 text-left text-[13px] leading-5 text-muted-foreground dark:bg-white/[0.06]'

export function Composer({
  onSubmitMessage,
  onStop,
  isRunning = false,
  docked = false,
  autoFocus = false,
  replyingTo,
  onShowReplyContext,
}) {
  const [draft, setDraft] = useState('')
  const textareaRef = useRef(null)
  const config = useCopilotChatConfiguration()
  const placeholder = config?.labels?.chatInputPlaceholder ?? 'Ask about any topic'
  const mode = getComposerMode({ isRunning, draft })
  const action = COMPOSER_ACTIONS[mode]
  const { selection, setSelection } = useContext(ChatSelectionContext)
  const { chatModel, chatSpeed } = selection
  const { agent, model } = findChatModel(chatModel)

  function submit() {
    if (mode !== 'ready' || !onSubmitMessage) return
    const trimmed = draft.trim()
    if (!trimmed) return
    onSubmitMessage(trimmed)
    setDraft('')
    // Hand the keys to the board: Space and the arrows walk through the answer.
    textareaRef.current?.blur()
  }

  function handleKeyDown(event) {
    if (!shouldSubmitOnKeyDown(event)) return
    event.preventDefault()
    submit()
  }

  function handleSurfaceClick(event) {
    // The picker's menu is portalled, yet its clicks still bubble here through React.
    if (!event.target.closest('button, [role="listbox"]')) textareaRef.current?.focus()
  }

  const replyContext = (
    <>
      <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="shrink-0">Topic ›</span>
      <span className="min-w-0 truncate text-foreground/85">{replyingTo}</span>
    </>
  )

  return (
    <div
      className={cn(
        'pointer-events-none relative z-20 w-full',
        docked && 'pt-1',
      )}
      style={
        docked
          ? {
              paddingBottom:
                'calc(max(1rem, env(safe-area-inset-bottom)) + var(--copilotkit-license-banner-offset, 0px))',
            }
          : undefined
      }
    >
      <div className="pointer-events-auto mx-auto w-full max-w-3xl px-4">
        <div
          role="group"
          data-slot="composer"
          data-testid="copilot-chat-input"
          data-mode={mode}
          onClick={handleSurfaceClick}
          className={cn(
            'group/composer relative flex flex-col overflow-hidden rounded-[20px] border transition-[border-color,box-shadow,background-color] duration-200 ease-out cursor-text',
            'border-input bg-card shadow-lg shadow-black/10 hover:border-ring/50 focus-within:border-ring',
          )}
        >
          {replyingTo &&
            (onShowReplyContext ? (
              <button
                type="button"
                data-slot="composer-reply-context"
                title="Show it on the board"
                onClick={onShowReplyContext}
                className={cn(
                  REPLY_CONTEXT_CLASS,
                  'w-[calc(100%-1rem)] cursor-pointer transition-colors hover:bg-foreground/[0.07] dark:hover:bg-white/[0.09] outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                )}
              >
                {replyContext}
              </button>
            ) : (
              <div data-slot="composer-reply-context" className={REPLY_CONTEXT_CLASS}>
                {replyContext}
              </div>
            ))}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
            className="flex flex-col"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              aria-label="Message"
              placeholder={placeholder}
              autoFocus={autoFocus}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              className="composer-scroll block field-sizing-content min-h-[56px] max-h-48 w-full resize-none bg-transparent px-5 pt-4 pb-2 text-base leading-6 text-foreground caret-foreground outline-none placeholder:text-muted-foreground selection:bg-foreground/15"
            />
            <div data-slot="composer-toolbar" className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <Select
                  value={chatModel}
                  disabled={mode === 'busy'}
                  onValueChange={(next) => setSelection(pick({ chatModel: next, chatSpeed }))}
                >
                  <SelectTrigger aria-label="Model" />
                  <SelectContent>
                    {CHAT_AGENTS.map((entry) => (
                      <SelectGroup key={entry.id}>
                        <SelectLabel>{entry.label}</SelectLabel>
                        {entry.models.map((option) => (
                          <SelectItem key={option.id} value={option.id}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={chatSpeed}
                  disabled={mode === 'busy'}
                  onValueChange={(next) => setSelection(pick({ chatModel, chatSpeed: next }))}
                >
                  <SelectTrigger aria-label="Speed" className="shrink-0">
                    {chatSpeed === 'fast' && <Zap aria-hidden="true" className="size-3.5 fill-current" />}
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-64">
                    <SelectItem value="standard" description="Normal speed and usage.">
                      Standard
                    </SelectItem>
                    <SelectItem
                      value="fast"
                      disabled={!model.fast}
                      description={model.fast ? agent.fastNote : `Not available for ${model.label}.`}
                    >
                      Fast
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex min-w-0 items-center gap-3">
                {STATUS[mode]}
                <button
                  key={action.key}
                  type={action.type}
                  aria-label={action.label}
                  aria-disabled={action.disabled || undefined}
                  onClick={mode === 'busy' ? onStop : undefined}
                  className={cn(
                    'inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform,box-shadow] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none',
                    ACTION_BUTTON_STYLES[mode],
                  )}
                >
                  {ACTION_ICONS[mode]}
                </button>
              </div>
            </div>
          </form>
        </div>
        {!docked && (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {starters.map(({ label, prompt, icon: Icon, color }) => (
              <button
                key={label}
                className="flex min-h-16 flex-col items-start justify-center gap-2 rounded-2xl border bg-card/65 p-3 text-left text-sm font-medium transition-colors hover:border-ring/60 hover:bg-accent sm:flex-row sm:items-center sm:justify-start sm:gap-3 sm:px-4"
                onClick={() => {
                  const prefix = starters.find((item) => draft.startsWith(item.prompt))?.prompt ?? ''
                  const topic = draft.slice(prefix.length)
                  setDraft(prompt + topic)
                  textareaRef.current?.focus()
                }}
              >
                <span className={cn('grid size-8 place-items-center rounded-xl', color)}><Icon className="size-[18px]" /></span>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
