export function RiftVoiceMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 2.9 19.7 7v10L12 21.1 4.3 17V7L12 2.9Z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
      <path d="M8.4 9.5c2-2 5.2-2 7.2 0M9.9 11.7c1.2-1.2 3-1.2 4.2 0M11.3 13.9c.4-.4 1-.4 1.4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="16.4" r=".85" fill="currentColor" />
    </svg>
  )
}

export function RiftVoiceEndMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 2.9 19.7 7v10L12 21.1 4.3 17V7L12 2.9Z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" opacity=".65" />
      <path d="M8.4 9.5c2-2 5.2-2 7.2 0M9.9 11.7c1.2-1.2 3-1.2 4.2 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".65" />
      <path d="m7.2 7.2 9.6 9.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
