import * as SwitchPrimitive from '@radix-ui/react-switch'
import { cn } from '../../lib/utils'

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={cn(
        'relative h-6 w-10 shrink-0 rounded-[6px] border border-white/[0.1] bg-white/[0.06] transition data-[state=checked]:border-[#ff5a5f]/30 data-[state=checked]:bg-[#ff5a5f] disabled:opacity-40',
        className,
      )}
    >
      <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[20px]" />
    </SwitchPrimitive.Root>
  )
}
