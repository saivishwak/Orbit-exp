import type { PropsWithChildren } from 'react'

export function SettingsLayout({
  title,
  description,
  children,
}: PropsWithChildren<{ title: string; description?: string }>) {
  return (
    <div className="relative h-full w-full overflow-hidden border-none bg-zinc-900 transition-all duration-500 light:border light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-bg-primary)] md:my-[16px] md:ml-[2px] md:mr-[16px] md:h-[calc(100%-32px)] md:rounded-[16px]">
      <div className="h-full overflow-y-auto px-4 py-4 md:px-0 md:py-0">
        <div className="mx-auto flex w-full flex-col px-1 py-12 md:px-6 md:py-6 md:pr-[86px]">
          <div className="flex w-full flex-col gap-y-1 border-b border-white/10 pb-6 light:border-[var(--theme-sidebar-border)]">
            <p className="text-lg font-bold leading-6 text-white light:text-[var(--theme-text-primary)]">{title}</p>
            <p className="max-w-3xl text-xs leading-[18px] text-white/60 light:text-[var(--theme-text-secondary)]">
              {description ?? 'Manage Oddyssey workspace behavior, runtime connectivity, and admin tools.'}
            </p>
          </div>

          <div className="mt-6 min-h-0">{children}</div>
        </div>
      </div>
    </div>
  )
}
