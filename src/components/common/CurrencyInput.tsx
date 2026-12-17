import { cn } from '../../utils/cn'
import type { InputHTMLAttributes } from 'react'

export function CurrencyInput({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      inputMode="decimal"
      className={cn(
        'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base dark:border-slate-700 dark:bg-slate-950',
        className,
      )}
      {...props}
    />
  )
}