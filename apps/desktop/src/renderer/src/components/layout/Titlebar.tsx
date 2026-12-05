import { Maximize2, Minus, X } from 'lucide-react'
import { useAppStore } from '../../store/app-store'
import { Wordmark } from '../rift/BrandMark'
import { Button } from '../ui/Button'
import { cn } from '../../lib/utils'

export function Titlebar() {
  const appInfo = useAppStore((state) => state.appInfo)
  const isMac = appInfo?.platform === 'darwin'

  return (
    <div
      className={cn(
        'app-drag relative z-40 flex h-10 shrink-0 items-center border-b border-white/[0.05] bg-[#080d1b]/94 backdrop-blur-xl',
        isMac ? 'pl-[88px]' : 'pl-3',
        !isMac && 'pr-[138px]',
      )}
    >
      <Wordmark compact className="hidden scale-[0.92] origin-left min-[900px]:flex" />
      <div className="flex-1" />
      <div className="app-no-drag mr-3 flex items-center gap-2">
        {!isMac ? (
          <div className="ml-1 flex items-center">
            <Button variant="ghost" size="icon-sm" onClick={() => window.riftpilot.window.minimize()} aria-label="Minimize"><Minus size={13} /></Button>
            <Button variant="ghost" size="icon-sm" onClick={() => window.riftpilot.window.toggleMaximize()} aria-label="Maximize"><Maximize2 size={12} /></Button>
            <Button variant="ghost" size="icon-sm" onClick={() => window.riftpilot.window.close()} aria-label="Close"><X size={13} /></Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
