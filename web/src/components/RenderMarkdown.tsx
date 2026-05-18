import { Suspense, lazy } from 'react'

const MarkdownRendererContent = lazy(() => import('@app/components/RenderMarkdownContent'))

export function RenderMarkdown({ content }: { content: string }) {
  return (
    <Suspense fallback={<div className="whitespace-pre-wrap break-words">{content}</div>}>
      <MarkdownRendererContent content={content} />
    </Suspense>
  )
}
