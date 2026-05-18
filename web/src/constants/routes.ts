export const route = {
  home: '/',
  threadsNew: '/threads/new',
  threadsDetail: '/threads/$threadId',
  settings: {
    index: '/settings',
    general: '/settings/general',
    llm: '/settings/llm',
    interface: '/settings/interface',
    agents: '/settings/agents',
  },
  hub: {
    index: '/hub',
    agent: '/hub/$agentId',
  },
}

export const threadPath = (threadId: string) => `/threads/${threadId}`
