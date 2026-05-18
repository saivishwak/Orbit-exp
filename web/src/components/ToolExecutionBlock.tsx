import { CaretRight, Check, SpinnerGap, Wrench, X } from '@phosphor-icons/react'
import { useState } from 'react'

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@app/components/ui'
import { cn } from '@/lib/utils'
import type { ToolCallRecord } from '@/types/chat'

function StatusIcon({ status }: { status: ToolCallRecord['status'] }) {
  switch (status) {
    case 'running':
    case 'pending':
      return <SpinnerGap size={14} className="animate-spin text-primary" />
    case 'complete':
      return <Check size={14} className="text-emerald-500" weight="bold" />
    case 'error':
      return <X size={14} className="text-destructive" weight="bold" />
    default:
      return <Wrench size={14} className="text-muted-foreground" />
  }
}

function formatDuration(start?: string, end?: string): string | null {
  if (!start) return null
  const startMs = new Date(start).getTime()
  const endMs = end ? new Date(end).getTime() : Date.now()
  const diff = endMs - startMs
  if (diff < 1000) return `${diff}ms`
  return `${(diff / 1000).toFixed(1)}s`
}

export function ToolExecutionBlock({ toolCall, content }: { toolCall: ToolCallRecord; content?: string }) {
  const [open, setOpen] = useState(false)
  const duration = formatDuration(toolCall.startedAt, toolCall.completedAt)

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="overflow-hidden rounded-lg border border-border/50 bg-card" data-tool-call-block>
        <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm transition-colors hover:bg-muted/30">
          <CaretRight
            size={12}
            className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
          />
          <StatusIcon status={toolCall.status} />
          <span className="truncate font-medium text-foreground/85">{toolCall.name}</span>
          {duration ? <span className="ml-auto text-[10px] tabular-nums text-muted-foreground/60">{duration}</span> : null}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-2.5 border-t border-border/40 px-3 py-2.5">
            {toolCall.input != null ? (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">Input</div>
                <pre className="overflow-x-auto rounded-md bg-muted/30 p-2.5 text-xs leading-relaxed">
                  {typeof toolCall.input === 'string' ? toolCall.input : JSON.stringify(toolCall.input, null, 2)}
                </pre>
              </div>
            ) : null}
            {toolCall.output != null ? (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">Output</div>
                <pre className="max-h-64 overflow-auto rounded-md bg-muted/30 p-2.5 text-xs leading-relaxed">
                  {typeof toolCall.output === 'string' ? toolCall.output : JSON.stringify(toolCall.output, null, 2)}
                </pre>
              </div>
            ) : null}
            {content ? (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">Result</div>
                <pre className="max-h-64 overflow-auto rounded-md bg-muted/30 p-2.5 text-xs leading-relaxed">{content}</pre>
              </div>
            ) : null}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}
