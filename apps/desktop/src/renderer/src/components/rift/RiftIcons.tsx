import type { SVGProps } from 'react'

type IconProps = { size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, 'width' | 'height'>

function iconProps({ size = 18, strokeWidth = 1.7, ...props }: IconProps) {
  return { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...props }
}

export function RiftHomeIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="M4 10.4 12 4l8 6.4V19H4v-8.6Z" /><path d="M9.4 19v-5h5.2v5" /></svg>
}

export function RiftFriendsIcon(props: IconProps) {
  return <svg {...iconProps(props)}><circle cx="8.2" cy="9" r="2.5" /><path d="M3.8 18.5c.4-3 2.2-4.6 4.4-4.6 1.4 0 2.5.6 3.3 1.7" /><circle cx="16.6" cy="7.7" r="2.1" /><path d="M13.2 17.1c.5-2.5 1.7-3.8 3.4-3.8 2 0 3.2 1.5 3.6 4.2" /><path d="m10.6 12.5 3.1-2.3 3 2.5" /></svg>
}

export function RiftMessageIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="M4 5.5h16v10.2H9.5L4 19V5.5Z" /><path d="M7.5 9h9M7.5 12h5.5" opacity=".55" /><path d="m15.2 15.7 2.3 2.6" opacity=".55" /></svg>
}

export function RiftCommunityIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="m12 3 4.8 4.2v7.6L12 19l-4.8-4.2V7.2L12 3Z" /><circle cx="12" cy="10.3" r="2" /><path d="M12 19v2M8 21h8" opacity=".55" /><path d="m4.8 5.2 3.4 2.9M19.2 5.2l-3.4 2.9" opacity=".45" /></svg>
}

export function RiftClientIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="m12 2.8 8 4.1v9.7l-8 4.6-8-4.6V6.9l8-4.1Z" /><path d="M7.7 10.1h3.1v3.1H7.7zM13.2 10.8h3.1M14.8 9.2v3.2" /><path d="M9.2 16.6h5.6" opacity=".55" /></svg>
}

export function RiftSearchIcon(props: IconProps) {
  return <svg {...iconProps(props)}><circle cx="10.6" cy="10.6" r="5.4" /><path d="m14.7 14.7 5.1 5.1" /></svg>
}

export function RiftBellIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="M6.2 17.2h11.6l-1.5-2.2V9.6a4.3 4.3 0 0 0-8.6 0V15l-1.5 2.2Z" /><path d="M10 19.2c.5.8 1.2 1.2 2 1.2s1.5-.4 2-1.2" /></svg>
}

export function RiftCheckIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="m4.2 12.5 4.3 4.2L15 9" /><path d="m10.4 15.9 1.3 1.2 7.3-8.2" opacity=".6" /></svg>
}

export function RiftUserPlusIcon(props: IconProps) {
  return <svg {...iconProps(props)}><circle cx="9" cy="8.3" r="3" /><path d="M3.7 19c.5-3.7 2.6-5.6 5.3-5.6 2.7 0 4.6 1.7 5.2 5" /><path d="M18 5.2v6M15 8.2h6" /><path d="m17.5 15.8 2.8 2.7" opacity=".45" /></svg>
}

export function RiftSettingsIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="M4 7h6M14 7h6M4 12h9M17 12h3M4 17h3M11 17h9" /><circle cx="12" cy="7" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="9" cy="17" r="2" /></svg>
}

export function MessageSquareDotIcon(props: IconProps) {
  return <svg {...iconProps(props)}><path d="M12.7 3H4a2 2 0 0 0-2 2v16.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 19H20a2 2 0 0 0 2-2v-4.7" /><circle cx="19" cy="6" r="3" /></svg>
}
