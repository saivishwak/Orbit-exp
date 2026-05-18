type QuickAction = {
  label: string
  onClick: () => void
  show?: boolean
}

export function HomeQuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      {actions.map((action) => {
        if (action.show === false) return null

        return (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            className="rounded-full bg-[var(--theme-home-button-secondary)] px-4 py-2 text-sm leading-5 font-normal text-[var(--theme-home-button-secondary-text)] transition-colors hover:bg-[var(--theme-home-button-secondary-hover)] hover:text-[var(--theme-home-button-secondary-hover-text)]"
          >
            {action.label}
          </button>
        )
      })}
    </div>
  )
}
