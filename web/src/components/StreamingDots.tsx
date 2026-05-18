import { cn } from '@/lib/utils'

export function StreamingDots({ label, className }: { label?: string; className?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-2 text-sm text-discord-text-muted', className)}>
      <span className="inline-flex items-center gap-1">
        <span className="size-1.5 animate-[pulse-dot_1.4s_ease-in-out_infinite] rounded-full bg-current" />
        <span className="size-1.5 animate-[pulse-dot_1.4s_ease-in-out_0.2s_infinite] rounded-full bg-current" />
        <span className="size-1.5 animate-[pulse-dot_1.4s_ease-in-out_0.4s_infinite] rounded-full bg-current" />
      </span>
      {label ? <span>{label}</span> : null}
    </div>
  )
}
