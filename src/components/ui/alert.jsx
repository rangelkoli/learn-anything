import { cn } from 'cn'

function Alert({ className, variant = 'default', ...props }) {
  return (
    <div
      role="alert"
      data-slot="alert"
      className={cn(
        'flex items-start gap-3 rounded-lg border bg-card px-4 py-3 text-sm text-card-foreground',
        variant === 'destructive' && 'border-destructive/30 text-destructive',
        className,
      )}
      {...props}
    />
  )
}

function AlertDescription({ className, ...props }) {
  return (
    <div
      data-slot="alert-description"
      className={cn('min-w-0 flex-1 wrap-break-word', className)}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }) {
  return <div data-slot="alert-action" className={cn('shrink-0', className)} {...props} />
}

export { Alert, AlertAction, AlertDescription }
