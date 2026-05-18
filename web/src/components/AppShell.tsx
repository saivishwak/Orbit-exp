import { List } from '@phosphor-icons/react'
import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { Sidebar } from '@app/components/Sidebar'
import { SettingsSidebar } from '@app/components/SettingsSidebar'
import { ToolApproval } from '@app/components/ToolApproval'
import { WindowControls } from '@app/components/WindowControls'
import { useIsMobile } from '@app/hooks/use-mobile'
import { useLeftPanel } from '@/hooks/use-left-panel'
import { cn } from '@/lib/utils'

export function AppShell() {
  const location = useLocation()
  const isMobile = useIsMobile()
  const isLeftPanelOpen = useLeftPanel((state) => state.open)
  const setLeftPanel = useLeftPanel((state) => state.setLeftPanel)
  const isSettingsView = location.pathname.startsWith('/settings')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      requestAnimationFrame(() => {
        document.body.classList.add('loaded')
        const loader = document.getElementById('initial-loader')
        if (loader) {
          window.setTimeout(() => loader.remove(), 400)
        }
      })
    }, 200)

    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="liquid-shell flex h-screen w-screen overflow-hidden bg-zinc-950 light:bg-[var(--theme-bg-primary)]">
      {!IS_MACOS && !isMobile ? <WindowControls /> : null}
      <div className="fixed top-0 z-20 h-3 w-full" data-tauri-drag-region />

      {isMobile ? (
        <div className="fixed left-0 right-0 top-0 z-20 flex h-16 items-center justify-between bg-[var(--theme-bg-sidebar)] px-4 py-2 text-slate-200 shadow-lg light:bg-[var(--theme-bg-sidebar)]">
          <button
            type="button"
            onClick={() => setLeftPanel(true)}
            className="flex items-center justify-center rounded-md p-2 text-[var(--theme-text-secondary)]"
            aria-label="Open sidebar"
          >
            <List size={24} weight="bold" />
          </button>
          <div className="w-12" />
        </div>
      ) : null}

      {isMobile && isLeftPanelOpen ? (
        <button type="button" className="absolute inset-0 z-30 bg-black/75" onClick={() => setLeftPanel(false)} aria-label="Close sidebar" />
      ) : null}

      <aside
        className={cn(
          'liquid-sidebar-frame z-40 shrink-0 transition-all duration-500 ease-out md:translate-x-0',
          isMobile
            ? cn(
                'absolute inset-y-0 left-0 h-screen w-[80vw] max-w-[18.5rem]',
                isLeftPanelOpen ? 'translate-x-0' : '-translate-x-full',
              )
            : 'relative w-[292px]',
        )}
      >
        {isSettingsView ? (
          <SettingsSidebar onNavigate={() => isMobile && setLeftPanel(false)} />
        ) : (
          <Sidebar onNavigate={() => isMobile && setLeftPanel(false)} />
        )}
      </aside>

      <main className="liquid-page flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pt-16 md:pt-0">
        <Outlet />
      </main>

      <ToolApproval />
    </div>
  )
}
