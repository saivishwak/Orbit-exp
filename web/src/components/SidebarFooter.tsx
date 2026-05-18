import {
  ArrowUUpLeft,
  HouseLine,
  Robot,
  Wrench,
} from '@phosphor-icons/react'
import { Link, useLocation } from 'react-router-dom'

import { Tooltip } from '@app/components/ui'
import { route } from '@/constants/routes'

const footerItems = [
  { to: route.home, label: 'Home', icon: HouseLine },
  { to: route.settings.agents, label: 'Agents', icon: Robot },
]

export function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  const location = useLocation()
  const isInSettings = location.pathname.startsWith('/settings')

  const settingsItem = isInSettings
    ? { to: route.home, label: 'Back to workspaces', icon: ArrowUUpLeft }
    : { to: route.settings.general, label: 'Settings', icon: Wrench }
  const SettingsIcon = settingsItem.icon

  return (
    <div className="flex justify-center pb-2">
      <div className="flex space-x-4">
        {footerItems.map((item) => {
          const Icon = item.icon

          return (
            <Tooltip key={item.to} content={item.label}>
              <Link
                to={item.to}
                onClick={() => onNavigate?.()}
                className="rounded-full bg-[var(--theme-sidebar-footer-icon)] p-2 transition-all duration-300 hover:bg-[var(--theme-sidebar-footer-icon-hover)]"
                aria-label={item.label}
              >
                <Icon weight="fill" className="h-5 w-5 text-[var(--theme-text-primary)]" />
              </Link>
            </Tooltip>
          )
        })}

        <Tooltip content={settingsItem.label}>
          <Link
            to={settingsItem.to}
            onClick={() => onNavigate?.()}
            className="rounded-full bg-[var(--theme-sidebar-footer-icon)] p-2 transition-all duration-300 hover:bg-[var(--theme-sidebar-footer-icon-hover)]"
            aria-label={settingsItem.label}
          >
            <SettingsIcon weight="fill" className="h-5 w-5 text-[var(--theme-text-primary)]" />
          </Link>
        </Tooltip>
      </div>
    </div>
  )
}
