import { useState } from 'react'
import { Bell, BellOff, Maximize2, Minus, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react'
import { useAppStore } from '../../store/app-store'
import { Wordmark } from '../rift/BrandMark'
import { Button } from '../ui/Button'
import { Switch } from '../ui/Switch'
import { cn } from '../../lib/utils'

export function Titlebar() {
  const appInfo = useAppStore((state) => state.appInfo)
  const session = useAppStore((state) => state.session)
  const updateProfile = useAppStore((state) => state.updateProfile)
  const isMac = appInfo?.platform === 'darwin'
  const [quickOpen, setQuickOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const preferences = session?.user.preferences

  const setPreference = async (patch: { notificationSound?: boolean; desktopNotifications?: boolean }) => {
    if (!preferences || saving) return
    setSaving(true)
    try {
      await updateProfile({ preferences: { ...preferences, ...patch } })
    } finally {
      setSaving(false)
    }
  }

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
        {preferences ? (
          <div className="relative">
            <Button variant="ghost" size="icon-sm" onClick={() => setQuickOpen((open) => !open)} aria-label="Quick settings">
              <SlidersHorizontal size={13} />
            </Button>
            {quickOpen ? (
              <>
                <button className="fixed inset-0 z-40 cursor-default" aria-label="Close quick settings" onClick={() => setQuickOpen(false)} />
                <div className="rift-menu absolute right-0 top-9 z-50 w-64 p-3">
                  <div className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7d869d]">Quick settings</div>
                  <div className="space-y-1">
                    <button disabled={saving} onClick={() => void setPreference({ notificationSound: !preferences.notificationSound })} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/[0.04] disabled:opacity-50">
                      <span className="flex items-center gap-2 text-[11px] text-[#d7dbe8]">{preferences.notificationSound ? <Volume2 size={13} className="text-[#57e2c2]" /> : <VolumeX size={13} className="text-[#7d869d]" />} Notification sound</span>
                      <Switch checked={preferences.notificationSound} onCheckedChange={(value) => void setPreference({ notificationSound: value })} disabled={saving} />
                    </button>
                    <button disabled={saving} onClick={() => void setPreference({ desktopNotifications: !preferences.desktopNotifications })} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/[0.04] disabled:opacity-50">
                      <span className="flex items-center gap-2 text-[11px] text-[#d7dbe8]">{preferences.desktopNotifications ? <Bell size={13} className="text-[#57e2c2]" /> : <BellOff size={13} className="text-[#7d869d]" />} Desktop alerts</span>
                      <Switch checked={preferences.desktopNotifications} onCheckedChange={(value) => void setPreference({ desktopNotifications: value })} disabled={saving} />
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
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
