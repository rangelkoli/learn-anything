import { Check, ChevronDown } from 'lucide-react'
import { cn } from 'cn'
import { Select as Primitive } from 'radix-ui'

export const Select = Primitive.Root
export const SelectGroup = Primitive.Group
export const SelectValue = Primitive.Value

/** A pill that shows the current choice. `children` replaces the selected item's own text. */
export function SelectTrigger({ className, children, ...props }) {
  return (
    <Primitive.Trigger
      data-slot="select-trigger"
      className={cn(
        'group/select inline-flex h-8 min-w-0 cursor-pointer items-center gap-1 rounded-full border border-border pl-3 pr-2 text-[13px] font-medium text-foreground/80 outline-none transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-foreground/[0.05] data-[state=open]:text-foreground disabled:cursor-default disabled:opacity-50 dark:hover:bg-white/[0.07] dark:data-[state=open]:bg-white/[0.07]',
        className,
      )}
      {...props}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 truncate">{children ?? <SelectValue />}</span>
      <ChevronDown
        aria-hidden="true"
        className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/select:rotate-180 motion-reduce:transition-none"
      />
    </Primitive.Trigger>
  )
}

export function SelectContent({ className, children, side = 'top', align = 'start', sideOffset = 8, ...props }) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        data-slot="select-content"
        position="popper"
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 min-w-52 origin-(--radix-select-content-transform-origin) rounded-2xl border border-black/[0.09] bg-popover p-1 text-popover-foreground shadow-[0_2px_10px_-2px_oklch(0_0_0/0.06),0_16px_36px_-12px_oklch(0_0_0/0.18)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 motion-reduce:animate-none dark:border-white/[0.11] dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.07),0_16px_36px_-10px_oklch(0_0_0/0.7)]',
          className,
        )}
        {...props}
      >
        <Primitive.Viewport>{children}</Primitive.Viewport>
      </Primitive.Content>
    </Primitive.Portal>
  )
}

export function SelectLabel({ className, ...props }) {
  return (
    <Primitive.Label
      className={cn('px-2.5 pt-2 pb-1 text-xs text-muted-foreground select-none', className)}
      {...props}
    />
  )
}

/** `description` sits under the label. */
export function SelectItem({ className, children, description, ...props }) {
  return (
    <Primitive.Item
      data-slot="select-item"
      className={cn(
        'relative flex min-h-9 cursor-pointer items-center gap-2 rounded-xl py-1.5 pl-2.5 pr-9 text-sm outline-none select-none data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:bg-foreground/[0.06] dark:data-[highlighted]:bg-white/[0.08]',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <Primitive.ItemText>{children}</Primitive.ItemText>
        {description && <span className="text-xs leading-4 text-muted-foreground">{description}</span>}
      </span>
      <Primitive.ItemIndicator className="absolute right-2.5 inline-flex items-center">
        <Check aria-hidden="true" className="size-4" />
      </Primitive.ItemIndicator>
    </Primitive.Item>
  )
}
