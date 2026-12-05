import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export function DialogContent({
  children,
  className,
  title,
  description,
  hideClose,
}: {
  children: ReactNode
  className?: string
  title: string
  description?: string
  hideClose?: boolean
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in data-[state=closed]:fade-out" />
      <DialogPrimitive.Content
        className={cn(
          'rift-dialog fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto scrollbar-thin rounded-[8px] border border-white/[0.12] bg-[#0d1422] p-6 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in data-[state=open]:zoom-in-95',
          className,
        )}
      >
        <div className="pr-8">
          <DialogPrimitive.Title className="font-display text-xl font-extrabold tracking-[-0.03em] text-white">
            {title}
          </DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="mt-1.5 text-sm leading-relaxed text-ghost">
              {description}
            </DialogPrimitive.Description>
          ) : null}
        </div>
        {hideClose ? null : (
          <DialogPrimitive.Close className="absolute right-4 top-4 rounded-lg p-2 text-ghost transition hover:bg-white/[0.07] hover:text-white">
            <X size={16} />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
        <div className="mt-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
