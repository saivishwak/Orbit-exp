import useEmblaCarousel from 'embla-carousel-react'

export function PromptCarousel({
  prompts,
  onSelect,
}: {
  prompts: string[]
  onSelect: (prompt: string) => void
}) {
  const [emblaRef] = useEmblaCarousel({
    align: 'start',
    dragFree: true,
  })

  return (
    <div className="overflow-hidden" ref={emblaRef}>
      <div className="flex gap-3">
        {prompts.map((prompt) => (
          <div key={prompt} className="min-w-0 flex-[0_0_82%] sm:flex-[0_0_52%] lg:flex-[0_0_40%]">
            <button
              type="button"
              onClick={() => onSelect(prompt)}
              className="h-full w-full rounded-2xl border border-[var(--theme-home-border)] bg-[var(--theme-home-bg-button)] px-4 py-3 text-left text-sm text-[var(--theme-home-text)] transition-colors hover:bg-[var(--theme-home-button-secondary-hover)] hover:text-[var(--theme-home-button-secondary-hover-text)]"
            >
              {prompt}
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
