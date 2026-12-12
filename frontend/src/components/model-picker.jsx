import { useContext } from 'react'
import { Check, ChevronDown, Zap } from 'lucide-react'
import { DropdownMenu as Primitive } from 'radix-ui'
import { CHAT_AGENTS, findChatModel, resolveChatSelection } from '@/lib/chat-agents'
import { ChatSelectionContext } from '@/lib/chat-agent-context'

// Switching to a model without fast mode drops the speed back to standard.
function pick(next) {
  const { chatModel, chatSpeed } = resolveChatSelection(next)
  return { chatModel, chatSpeed }
}

/** One trigger, one menu: the model list plus the Fast switch that depends on the model. */
export function ModelPicker({ disabled }) {
  const { selection, setSelection } = useContext(ChatSelectionContext)
  const { chatModel, chatSpeed } = selection
  const { agent, model } = findChatModel(chatModel)
  const fast = chatSpeed === 'fast'

  return (
    <Primitive.Root>
      <Primitive.Trigger
        data-slot="model-picker-trigger"
        disabled={disabled}
        className="group/picker inline-flex h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-[10px] pr-[9px] pl-2.5 text-[13px] font-medium text-foreground/80 ring-1 ring-foreground/[0.11] outline-none transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-foreground/[0.05] data-[state=open]:text-foreground disabled:cursor-default disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full bg-[linear-gradient(135deg,var(--brand),#A18CFF)]"
        />
        <span className="sr-only">Model: </span>
        {fast && (
          <>
            <Zap aria-hidden="true" className="size-3.5 shrink-0 fill-current" />
            <span className="sr-only">Fast </span>
          </>
        )}
        <span className="min-w-0 truncate">{model.label}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/picker:rotate-180 motion-reduce:transition-none"
        />
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          data-slot="model-picker"
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          // Open on the current model, as a select does, not on the first row.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            event.currentTarget.querySelector('[role="menuitemradio"][aria-checked="true"]')?.focus()
          }}
          className="z-50 max-h-(--radix-dropdown-menu-content-available-height) w-80 max-w-[calc(100vw-2rem)] origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto rounded-2xl border border-black/[0.09] bg-popover p-1.5 text-popover-foreground shadow-[0_2px_10px_-2px_oklch(0_0_0/0.06),0_16px_36px_-12px_oklch(0_0_0/0.18)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 motion-reduce:animate-none dark:border-white/[0.11] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.07),0_16px_36px_-10px_oklch(0_0_0/0.7)]"
        >
          <Primitive.RadioGroup
            value={chatModel}
            onValueChange={(next) => setSelection(pick({ chatModel: next, chatSpeed }))}
          >
            {CHAT_AGENTS.map((entry) => (
              <Primitive.Group key={entry.id}>
                <Primitive.Label className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground select-none">
                  {entry.label}
                </Primitive.Label>
                {entry.models.map((option) => (
                  <Primitive.RadioItem
                    key={option.id}
                    value={option.id}
                    textValue={option.label}
                    className="relative flex h-8 cursor-pointer items-center gap-2 rounded-xl pl-2.5 pr-9 text-sm outline-none select-none data-[highlighted]:bg-foreground/[0.06] dark:data-[highlighted]:bg-white/[0.08]"
                  >
                    <span className="shrink-0 font-medium">{option.label}</span>
                    <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground">{option.hint}</span>
                    <Primitive.ItemIndicator className="absolute right-2.5 inline-flex items-center">
                      <Check aria-hidden="true" className="size-4" />
                    </Primitive.ItemIndicator>
                  </Primitive.RadioItem>
                ))}
              </Primitive.Group>
            ))}
          </Primitive.RadioGroup>
          <Primitive.Separator className="mx-1 my-1.5 h-px bg-border" />
          <Primitive.CheckboxItem
            checked={fast}
            disabled={!model.fast}
            onCheckedChange={(on) => setSelection(pick({ chatModel, chatSpeed: on ? 'fast' : 'standard' }))}
            // Toggling keeps the menu open, so the switch is seen to flip.
            onSelect={(event) => event.preventDefault()}
            className="group/fast flex cursor-pointer flex-col gap-0.5 rounded-xl px-2.5 py-2 text-sm outline-none select-none data-[disabled]:cursor-default data-[highlighted]:bg-foreground/[0.06] dark:data-[highlighted]:bg-white/[0.08]"
          >
            <span className="flex items-center gap-2 group-data-[disabled]/fast:opacity-50">
              <Zap aria-hidden="true" className="size-3.5 shrink-0 fill-current" />
              <span className="font-medium">Fast</span>
              <span
                aria-hidden="true"
                className="relative ml-auto h-[18px] w-8 shrink-0 rounded-full bg-foreground/15 transition-colors group-data-[state=checked]/fast:bg-primary motion-reduce:transition-none"
              >
                <span className="absolute top-0.5 left-0.5 size-3.5 rounded-full bg-background shadow-xs transition-transform group-data-[state=checked]/fast:translate-x-3.5 dark:bg-foreground dark:group-data-[state=checked]/fast:bg-primary-foreground motion-reduce:transition-none" />
              </span>
            </span>
            <span className="text-xs leading-4 text-muted-foreground">
              {model.fast ? agent.fastNote : `Not available for ${model.label}.`}
            </span>
          </Primitive.CheckboxItem>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}
