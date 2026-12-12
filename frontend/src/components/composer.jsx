import { useRef, useState } from 'react'
import {
  ArrowUp,
  CalendarDays,
  CircleHelp,
  CornerDownLeft,
  CornerDownRight,
  Lightbulb,
  Shapes,
  Square,
} from 'lucide-react'
import { useCopilotChatConfiguration } from '@copilotkit/react-core/v2'
import { cn } from 'cn'
import { ModelPicker } from '@/components/model-picker'
import { COMPOSER_ACTIONS, getComposerMode, shouldSubmitOnKeyDown } from '@/lib/composer-state'

const starters = [
  { label: 'Explain', prompt: 'Explain ', Icon: Lightbulb },
  { label: 'Quiz me', prompt: 'Quiz me on ', Icon: CircleHelp },
  { label: 'Draw a diagram', prompt: 'Draw a diagram of ', Icon: Shapes },
  { label: 'Study plan', prompt: 'Create a study plan for ', Icon: CalendarDays },
]

const ACTION_BUTTON_ON =
  'cursor-pointer bg-[linear-gradient(#3a3a3a,#0f0f0f)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.24),0_0_0_1px_#000,0_2px_4px_rgb(0_0_0/0.3)] active:scale-95 dark:bg-[linear-gradient(#fff,#cfcfcf)] dark:text-[#111] dark:shadow-[inset_0_1px_0_#fff,0_2px_6px_rgb(0_0_0/0.6)]'

const ACTION_BUTTON_STYLES = {
  idle: 'cursor-default bg-foreground/[0.07] text-foreground/[0.32]',
  ready: ACTION_BUTTON_ON,
  busy: ACTION_BUTTON_ON,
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
      <span className="truncate max-sm:sr-only">Answering…</span>
    </span>
  ),
}

const STRIP_ITEM_CLASS = 'flex h-9 items-center gap-1.5 rounded-full sm:h-[30px]'

const STRIP_BUTTON_CLASS =
  'cursor-pointer outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50'

const STRIP_HOVER_CLASS = 'hover:bg-foreground/[0.06] hover:text-foreground'

const REPLY_CONTEXT_CLASS = cn(STRIP_ITEM_CLASS, 'min-w-0 flex-1 px-2.5 text-left')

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
  const activeStarter = starters.find((item) => draft.startsWith(item.prompt))
  const strip = replyingTo ? 'reply' : docked ? null : 'starters'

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
    if (!event.target.closest('button, [role="menu"]')) textareaRef.current?.focus()
  }

  const replyContext = (
    <>
      <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="shrink-0">Asking about</span>
      <span className="min-w-0 truncate text-foreground">{replyingTo}</span>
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
        <div className="rounded-[28px] bg-[color-mix(in_srgb,var(--foreground)_4.5%,var(--background))] p-[5px] ring-1 ring-foreground/[0.07] dark:bg-[color-mix(in_srgb,var(--foreground)_6%,var(--background))]">
          {strip && (
            <div className="flex [scrollbar-width:none] items-center gap-0.5 overflow-x-auto px-1 pt-[3px] pb-[7px] text-[13px] text-muted-foreground [&::-webkit-scrollbar]:hidden">
              {strip === 'starters' &&
                starters.map(({ label, prompt, Icon }) => {
                  const active = activeStarter?.prompt === prompt
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={active}
                      className={cn(
                        STRIP_ITEM_CLASS,
                        STRIP_BUTTON_CLASS,
                        'shrink-0 px-[11px] font-medium whitespace-nowrap',
                        active
                          ? 'bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-foreground/[0.09]'
                          : STRIP_HOVER_CLASS,
                      )}
                      onClick={() => {
                        const topic = draft.slice((activeStarter?.prompt ?? '').length)
                        setDraft(prompt + topic)
                        textareaRef.current?.focus()
                      }}
                    >
                      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                      {label}
                    </button>
                  )
                })}
              {strip === 'reply' &&
                (onShowReplyContext ? (
                  <button
                    type="button"
                    data-slot="composer-reply-context"
                    title="Show it on the board"
                    onClick={onShowReplyContext}
                    className={cn(REPLY_CONTEXT_CLASS, STRIP_BUTTON_CLASS, STRIP_HOVER_CLASS)}
                  >
                    {replyContext}
                  </button>
                ) : (
                  <div data-slot="composer-reply-context" className={REPLY_CONTEXT_CLASS}>
                    {replyContext}
                  </div>
                ))}
            </div>
          )}
          <div
            role="group"
            data-slot="composer"
            data-testid="copilot-chat-input"
            data-mode={mode}
            onClick={handleSurfaceClick}
            className={cn(
              'group/composer relative flex cursor-text flex-col overflow-hidden rounded-[23px] bg-card transition-shadow duration-200 ease-out',
              'shadow-[0_8px_18px_-10px_rgb(0_0_0/0.18)] ring-1 ring-foreground/[0.09] dark:inset-shadow-[0_1px_0_rgb(255_255_255/0.06)] dark:ring-white/10',
              'focus-within:shadow-[0_8px_18px_-10px_rgb(0_0_0/0.18),0_0_0_5px_color-mix(in_srgb,var(--brand)_18%,transparent)] focus-within:ring-[1.5px] focus-within:ring-brand dark:focus-within:ring-brand',
            )}
          >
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
                className="composer-scroll block field-sizing-content max-h-48 min-h-[52px] w-full resize-none bg-transparent px-[18px] pt-4 pb-1 text-[17px] leading-[26px] text-foreground caret-brand outline-none selection:bg-foreground/15 placeholder:text-foreground/[0.38]"
              />
              <div data-slot="composer-toolbar" className="flex items-center justify-between gap-3 px-2.5 pt-2 pb-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <ModelPicker disabled={mode === 'busy'} />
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
                      'inline-flex h-[34px] w-11 shrink-0 items-center justify-center rounded-[11px] transition-[background-color,color,transform,box-shadow] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-reduce:transition-none',
                      ACTION_BUTTON_STYLES[mode],
                    )}
                  >
                    {ACTION_ICONS[mode]}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
