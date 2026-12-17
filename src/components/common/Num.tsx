import type { ReactNode } from 'react'
import { cn } from '../../utils/cn'

/** Accent style for amounts, rates, counts, and dates */
export const numClassName =
  'font-semibold tabular-nums text-primary dark:text-green-400'

export function Num({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <span className={cn(numClassName, className)}>{children}</span>
}

/** Highlight digit runs inside plain text (e.g. "252 EMIs · 7,731 days") */
export function NumText({ text }: { text: string }) {
  if (!text) return null
  const parts = text.split(/(\d[\d,]*)/g)
  return (
    <>
      {parts.map((part, i) =>
        /^\d/.test(part) ? (
          <Num key={`${i}-${part}`}>{part}</Num>
        ) : (
          <span key={`${i}-${part}`}>{part}</span>
        ),
      )}
    </>
  )
}