import { Shield } from '@phosphor-icons/react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@app/components/ui'
import { useApprovalStore } from '@/stores/approval-store'

export function ToolApproval() {
  const open = useApprovalStore((state) => state.open)
  const current = useApprovalStore((state) => state.current)
  const dismiss = useApprovalStore((state) => state.dismiss)
  const resolve = useApprovalStore((state) => state.resolve)

  if (!current) return null

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && dismiss()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15">
              <Shield size={16} className="text-primary" weight="bold" />
            </div>
            <div>
              <DialogTitle>Tool approval required</DialogTitle>
              <DialogDescription className="mt-1">
                @{current.agentId} requested permission to run <span className="font-semibold">{current.action}</span>.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="overflow-hidden rounded-lg border bg-background">
          <div className="border-b bg-muted/50 px-3 py-1.5">
            <h4 className="text-xs font-medium text-muted-foreground">Request details</h4>
          </div>
          <div className="p-3">
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-md bg-muted/30 p-2.5 font-mono text-xs">
              {JSON.stringify(current.request, null, 2)}
            </pre>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 p-2">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Approving allows this agent to continue the current thread run.
          </p>
        </div>

        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <Button variant="destructive" size="sm" onClick={() => void resolve('deny')}>
            Deny
          </Button>
          <div className="flex flex-col items-center gap-2 sm:flex-row">
            <Button variant="outline" size="sm" onClick={() => void resolve('allow_once')}>
              Allow once
            </Button>
            <Button variant="default" size="sm" onClick={() => void resolve('allow_always')}>
              Always allow
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
