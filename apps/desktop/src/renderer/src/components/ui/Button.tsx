import { forwardRef } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-[6px] text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a5f]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070b14] disabled:pointer-events-none disabled:opacity-45 select-none active:scale-[0.985]',
  {
    variants: {
      variant: {
        primary:
          'border border-[#ff8a8d]/30 bg-[#ff5a5f] text-white shadow-[0_8px_24px_-14px_rgba(255,90,95,0.8)] hover:bg-[#ff6b70] active:translate-y-[1px]',
        secondary:
          'border border-white/[0.11] bg-white/[0.035] text-white hover:border-white/[0.2] hover:bg-white/[0.065]',
        ghost: 'text-mist hover:bg-white/[0.055] hover:text-white',
        subtle: 'bg-[#ff5a5f]/10 text-[#ffb1a8] hover:bg-[#ff5a5f]/18',
        danger: 'bg-rose/12 text-rose hover:bg-rose/20 border border-rose/20',
        success: 'bg-teal/12 text-teal hover:bg-teal/20 border border-teal/20',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-10 px-4',
        lg: 'h-12 px-5 text-[15px]',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-7 w-7 p-0',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
)
Button.displayName = 'Button'
