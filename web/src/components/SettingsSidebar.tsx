import {
  Cpu,
  PaintBrush,
  Robot,
  SlidersHorizontal,
} from '@phosphor-icons/react'
import { Link, useLocation } from 'react-router-dom'

import { SidebarFooter } from '@app/components/SidebarFooter'
import { ODYSSEY_LOGO_URL } from '@/constants/assets'
import { route } from '@/constants/routes'

type SettingsSidebarProps = {
  onNavigate?: () => void
}

const navGroups = [
  {
    label: 'Workspace',
    items: [
      { label: 'General', to: route.settings.general, icon: SlidersHorizontal },
      { label: 'Provider Configuration', to: route.settings.llm, icon: Cpu },
      { label: 'Interface', to: route.settings.interface, icon: PaintBrush },
    ],
  },
  {
    label: 'Admin',
    items: [
      { label: 'Agents', to: route.settings.agents, icon: Robot },
    ],
  },
]

export function SettingsSidebar({ onNavigate }: SettingsSidebarProps) {
  const location = useLocation()

  return (
    <div className="h-full">
      <div className="flex h-full flex-col overflow-hidden px-4 py-4">
        <div className="theme-sidebar-panel relative flex min-h-0 flex-1 flex-col overflow-hidden p-[10px] transition-all duration-500">
          <div className="flex shrink-0 items-center px-[6px] py-[8px]">
            <Link to={route.home} className="flex items-center gap-2" onClick={() => onNavigate?.()}>
              <img src={ODYSSEY_LOGO_URL} alt="Logo" className="rounded max-h-[24px] object-contain" />
              <span className="text-base font-bold tracking-tight text-[var(--theme-text-primary)]">Oddyssey</span>
            </Link>
          </div>

          <div className="flex min-h-0 min-w-[235px] flex-1 flex-col overflow-x-hidden">
            <div className="mb-0 ml-2 mt-[4px] text-sm font-medium uppercase text-[var(--theme-text-secondary)]">Settings</div>

            <div className="no-scroll relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto pt-[10px]">
              <div className="sidebar-items flex flex-col gap-y-4 pb-[76px]">
                {navGroups.map((group) => (
                  <div key={group.label} className="flex flex-col gap-y-2">
                    <div className="px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--theme-text-secondary)]">
                      {group.label}
                    </div>

                    <div className="flex flex-col gap-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon
                        const active = location.pathname === item.to

                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            onClick={() => onNavigate?.()}
                            className={`flex items-center gap-3 rounded-[4px] px-3 py-[9px] transition-all duration-[200ms] ${
                              active
                                ? 'bg-[var(--theme-sidebar-subitem-selected)] text-[var(--theme-text-primary)] light:text-[var(--theme-accent-text)]'
                                : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-sidebar-subitem-hover)] hover:text-[var(--theme-text-primary)]'
                            }`}
                          >
                            <Icon size={18} weight="bold" />
                            <span className="text-sm font-semibold">{item.label}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                ))}

                <div className="mx-3 mt-[14px] h-[1.5px] bg-[#3D4147] light:bg-[var(--theme-sidebar-border)]" />
                <Link
                  to={route.home}
                  onClick={() => onNavigate?.()}
                  className="mx-3 text-xs leading-[18px] text-[var(--theme-text-secondary)] transition-colors hover:text-white light:hover:text-[var(--theme-text-primary)]"
                >
                  Return to workspace
                </Link>
                <div className="mx-3 text-[11px] text-[var(--theme-text-secondary)]">
                  Oddyssey {typeof VERSION !== 'undefined' ? VERSION : 'dev'}
                </div>
              </div>
            </div>
          </div>

          <div className="absolute bottom-0 left-0 right-0 z-10 rounded-b-[16px] bg-[var(--theme-bg-sidebar)] pb-3 pt-4">
            <SidebarFooter onNavigate={onNavigate} />
          </div>
        </div>
      </div>
    </div>
  )
}
