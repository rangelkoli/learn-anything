import { cn } from 'cn'
import { Popover as Primitive } from 'radix-ui'

export const Popover = Primitive.Root
export const PopoverTrigger = Primitive.Trigger

export function PopoverContent({ align = 'center', sideOffset = 4, className, ...props }) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn('z-50 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md outline-none', className)}
        {...props}
      />
    </Primitive.Portal>
  )
}
