import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'

import { AppShell } from '@app/components/AppShell'
import { AppProviders } from '@app/providers/AppProviders'
import HomePage from '@app/routes/HomePage'
import NewThreadPage from '@app/routes/NewThreadPage'
import {
  AgentsPage,
  GeneralSettingsPage,
  InterfaceSettingsPage,
  ProviderConfigurationPage,
  SettingsIndexPage,
} from '@app/routes/SettingsPages'
import ThreadPage from '@app/routes/ThreadPage'
import { route } from '@/constants/routes'

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'threads/new', element: <NewThreadPage /> },
      { path: 'threads/:threadId', element: <ThreadPage /> },
      { path: 'hub', element: <Navigate to={route.settings.agents} replace /> },
      { path: 'settings', element: <SettingsIndexPage /> },
      { path: 'settings/general', element: <GeneralSettingsPage /> },
      { path: 'settings/llm', element: <ProviderConfigurationPage /> },
      { path: 'settings/interface', element: <InterfaceSettingsPage /> },
      { path: 'settings/shortcuts', element: <Navigate to={route.settings.general} replace /> },
      { path: 'settings/agents', element: <AgentsPage /> },
    ],
  },
])

export default function App() {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  )
}
