import logoMarkUrl from '@assets/logo-avatar.png'
import { cn } from '@/lib/utils'

export function AgentBrandIcon({
  className,
  imageClassName,
  alt = 'Oddyssey agent',
}: {
  className?: string
  imageClassName?: string
  alt?: string
}) {
  return (
    <div
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/15 bg-[var(--theme-bg-chat-input)]',
        'light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-bg-chat-input)]',
        className,
      )}
    >
      <img
        src={logoMarkUrl}
        alt={alt}
        className={cn('block h-full w-full object-contain object-center', imageClassName)}
      />
    </div>
  )
}
