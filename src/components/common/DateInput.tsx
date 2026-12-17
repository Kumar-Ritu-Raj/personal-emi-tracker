import { cn } from '../../utils/cn'
import type { InputHTMLAttributes } from 'react'

export function DateInput({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="date"
      className={cn('field', className)}
      {...props}
    />
  )
}