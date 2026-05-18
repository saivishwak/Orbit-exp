export function HomeSuggestedMessages({
  messages,
  onSelect,
}: {
  messages: string[]
  onSelect: (message: string) => void
}) {
  if (!messages.length) return null

  return (
    <div className="mt-6 flex w-full max-w-[650px] flex-col px-4">
      {messages.map((message, index) => (
        <div key={message}>
          {index > 0 ? <div className="border-t border-zinc-800 light:border-[var(--theme-chat-input-border)]" /> : null}
          <button
            type="button"
            onClick={() => onSelect(message)}
            className="w-full rounded-lg px-3 py-3 text-left text-sm leading-5 font-normal text-[var(--theme-home-button-secondary-text)] transition-colors hover:bg-[var(--theme-home-button-secondary-hover)] hover:text-[var(--theme-home-button-secondary-hover-text)]"
          >
            {message}
          </button>
        </div>
      ))}
    </div>
  )
}
