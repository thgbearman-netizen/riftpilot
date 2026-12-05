export const STICKERS = [
  { id: 'gg', label: 'GG', text: 'GG', tone: '#ff5a5f', ink: '#fff5f2', shape: 'hex' },
  { id: 'clutch', label: 'Clutch', text: 'CLUTCH', tone: '#ffc94a', ink: '#1b1708', shape: 'slash' },
  { id: 'ez', label: 'EZ', text: 'EZ', tone: '#57e2c2', ink: '#07241f', shape: 'hex' },
  { id: 'ff', label: 'FF', text: 'FF', tone: '#ff7b8a', ink: '#2b0c12', shape: 'slash' },
  { id: 'crown', label: 'Crown', text: 'CROWNED', tone: '#ffc94a', ink: '#201807', shape: 'hex' },
  { id: 'cooked', label: 'Cooked', text: 'COOKED', tone: '#a7aec1', ink: '#111522', shape: 'slash' },
  { id: 'diff', label: 'Diff', text: 'DIFF', tone: '#ff5a5f', ink: '#fff', shape: 'hex' },
  { id: 'wp', label: 'WP', text: 'WP', tone: '#57e2c2', ink: '#05211c', shape: 'slash' },
  { id: 'carry', label: 'Carry', text: 'CARRY', tone: '#7c4dff', ink: '#f6f0ff', shape: 'hex' },
  { id: 'ff15', label: 'FF15', text: 'FF @ 15', tone: '#ff7b8a', ink: '#2b0c12', shape: 'slash' },
] as const

export function StickerArt({ id, className }: { id: string; className?: string }) {
  const sticker = STICKERS.find((item) => item.id === id) ?? STICKERS[0]
  const polygon = sticker.shape === 'hex' ? '24,0 100,0 100,76 76,100 0,100 0,24' : '0,0 100,0 100,86 86,100 0,100 0,0'
  return (
    <svg viewBox="0 0 240 240" role="img" aria-label={`${sticker.label} sticker`} className={className}>
      <defs>
        <linearGradient id={`sticker-${sticker.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={sticker.tone} stopOpacity="0.95" />
          <stop offset="1" stopColor="#101827" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="224" height="224" rx="28" fill={`url(#sticker-${sticker.id})`} />
      <path d="M8 8H232V196L196 232H8Z" fill="#070b14" opacity="0.22" />
      <polygon points={polygon} transform="translate(18 18) scale(1.7)" fill="#070b14" opacity="0.65" />
      <path d="M34 190H168L196 162" fill="none" stroke={sticker.tone} strokeWidth="5" opacity="0.85" />
      <text x="120" y="132" textAnchor="middle" fontFamily="Space Grotesk, Inter, sans-serif" fontWeight="900" fontSize={sticker.text.length > 6 ? 31 : sticker.text.length > 4 ? 43 : 58} letterSpacing="-2" fill={sticker.ink}>{sticker.text}</text>
    </svg>
  )
}
