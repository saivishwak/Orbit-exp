import userDefaultPfp from '@app/assets/user.svg'
import { AgentBrandIcon } from '@app/components/AgentBrandIcon'

export function UserIcon({ role }: { role: 'user' | 'assistant' | 'system' | 'tool' }) {
  if (role === 'user') {
    return (
      <div className="relative h-[35px] w-[35px] shrink-0 overflow-hidden rounded-full">
        <img
          src={userDefaultPfp}
          alt="User profile picture"
          className="h-full w-full rounded-full border-none object-cover"
        />
      </div>
    )
  }

  return (
    <AgentBrandIcon
      className="relative h-[35px] w-[35px]"
      alt="Oddyssey agent"
    />
  )
}
