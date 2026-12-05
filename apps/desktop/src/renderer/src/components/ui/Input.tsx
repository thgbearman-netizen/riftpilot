import { forwardRef } from 'react'
import { cn } from '../../lib/utils'

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-10 w-full rounded-[6px] border border-white/[0.11] bg-black/25 px-3.5 text-sm text-white placeholder:text-[#8b93a8] outline-none transition focus:border-[#ff5a5f]/60 focus:bg-black/35 focus:ring-2 focus:ring-[#ff5a5f]/15 disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-[6px] border border-white/[0.11] bg-black/25 px-3.5 py-3 text-sm text-white placeholder:text-[#8b93a8] outline-none transition focus:border-[#ff5a5f]/60 focus:bg-black/35 focus:ring-2 focus:ring-[#ff5a5f]/15 disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
Textarea.displayName = 'Textarea'

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'h-10 w-full appearance-none rounded-[6px] border border-white/[0.11] bg-black/25 px-3.5 text-sm text-white outline-none transition focus:border-[#ff5a5f]/60 focus:ring-2 focus:ring-[#ff5a5f]/15',
        className,
      )}
      {...props}
    />
  ),
)
Select.displayName = 'Select'
