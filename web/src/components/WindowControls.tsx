import { Minus, Square, X } from '@phosphor-icons/react'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'

export function WindowControls() {
  if (typeof window === 'undefined' || !(window as typeof window & { __TAURI__?: unknown }).__TAURI__) {
    return null
  }

  const appWindow = getCurrentWebviewWindow()

  return (
    <div className="absolute right-0 top-0 z-50 flex h-8 items-center">
      <button
        type="button"
        onClick={() => appWindow.minimize()}
        aria-label="Minimize"
        className="flex h-8 w-12 items-center justify-center text-discord-text-muted transition-colors hover:bg-[var(--theme-sidebar-item-hover)] hover:text-discord-text"
      >
        <Minus size={14} weight="bold" />
      </button>
      <button
        type="button"
        onClick={() => appWindow.toggleMaximize()}
        aria-label="Maximize"
        className="flex h-8 w-12 items-center justify-center text-discord-text-muted transition-colors hover:bg-[var(--theme-sidebar-item-hover)] hover:text-discord-text"
      >
        <Square size={12} weight="bold" />
      </button>
      <button
        type="button"
        onClick={() => appWindow.close()}
        aria-label="Close"
        className="flex h-8 w-12 items-center justify-center text-discord-text-muted transition-colors hover:bg-red-600 hover:text-white"
      >
        <X size={14} weight="bold" />
      </button>
    </div>
  )
}
