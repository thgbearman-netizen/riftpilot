import { useId } from 'react'
import { cn } from '../../lib/utils'

export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={cn('drop-shadow-[0_0_14px_rgba(255,90,95,0.32)]', className)} aria-hidden="true">
      <defs>
        <linearGradient id="rift-mark-coral" x1="4" y1="3" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffd8d6" />
          <stop offset=".46" stopColor="#ff5a5f" />
          <stop offset="1" stopColor="#b42d42" />
        </linearGradient>
        <linearGradient id="rift-mark-mint" x1="23" y1="5" x2="11" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#57e2c2" />
          <stop offset="1" stopColor="#57e2c2" stopOpacity=".14" />
        </linearGradient>
      </defs>
      <path d="M16 1.9 29.4 8.6v14.8L16 30.1 2.6 23.4V8.6L16 1.9Z" fill="#0b101b" stroke="url(#rift-mark-coral)" strokeWidth="1.4" />
      <path d="M16 6.2 25.4 11v10L16 25.8 6.6 21V11L16 6.2Z" fill="url(#rift-mark-coral)" fillOpacity=".08" />
      <path d="m19.7 8.7-7.3 8.1 3.2-.5-2.7 6.7 7.4-8.3-3.3.5 2.7-6.5Z" fill="url(#rift-mark-coral)" />
      <path d="m22.3 10.3 1.2 8.9-4.1 4.8 2.9-13.7Z" fill="url(#rift-mark-mint)" />
      <circle cx="16" cy="16" r="1.35" fill="#fff4f1" />
    </svg>
  )
}

export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  const rawId = useId().replace(/:/g, '')
  const gradient = `rift-word-${rawId}`
  return (
    <svg
      viewBox="0 0 214 42"
      role="img"
      aria-label="RiftPilot"
      className={cn('block h-auto w-[154px] overflow-visible', compact && 'w-[132px]', className)}
      fill="none"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="21" x2="214" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f4f7fb" />
          <stop offset=".42" stopColor="#f4f7fb" />
          <stop offset=".74" stopColor="#ff8a8d" />
          <stop offset="1" stopColor="#57e2c2" />
        </linearGradient>
      </defs>
      <text x="0" y="31" fill={`url(#${gradient})`} fontFamily="Space Grotesk, system-ui, sans-serif" fontSize="31" fontWeight="700" letterSpacing="-1.2">Rift</text>
      <g className="logo-spin"><text x="57" y="31" fill="#ff8a8d" fontFamily="Space Grotesk, system-ui, sans-serif" fontSize="31" fontWeight="700">P</text></g>
      <text x="78" y="31" fill="url(#${gradient})" fontFamily="Space Grotesk, system-ui, sans-serif" fontSize="31" fontWeight="700" letterSpacing="-1.2">ilot</text>
    </svg>
  )
}
