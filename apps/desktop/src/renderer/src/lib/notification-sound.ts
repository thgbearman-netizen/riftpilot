import cue from '../assets/notification-incoming.mp3'
import ring from '../assets/call-ring.mp3'

let player: HTMLAudioElement | null = null
let ringPlayer: HTMLAudioElement | null = null
let lastPlayedAt = 0
let unlockArmed = false
let pendingPlay = false

function armPlaybackUnlock(): void {
  if (unlockArmed || typeof window === 'undefined') return
  unlockArmed = true
  const retry = () => {
    window.removeEventListener('pointerdown', retry)
    window.removeEventListener('keydown', retry)
    unlockArmed = false
    if (!pendingPlay) return
    pendingPlay = false
    void playNotificationCue()
  }
  window.addEventListener('pointerdown', retry, { once: true })
  window.addEventListener('keydown', retry, { once: true })
}

async function playCue(volume: number): Promise<boolean> {
  if (typeof Audio === 'undefined') return false
  const now = Date.now()
  if (now - lastPlayedAt < 300) return false
  lastPlayedAt = now
  player ??= new Audio(cue)
  player.volume = Math.min(1, Math.max(0, volume))
  try {
    player.currentTime = 0
    await player.play()
    pendingPlay = false
    return true
  } catch {
    pendingPlay = true
    armPlaybackUnlock()
    return false
  }
}

export function playNotificationCue(volume = 0.38): Promise<boolean> {
  return playCue(volume)
}


export function playRingCue(volume = 0.32): Promise<boolean> {
  if (typeof Audio === 'undefined') return Promise.resolve(false)
  ringPlayer ??= new Audio(ring)
  ringPlayer.volume = Math.min(1, Math.max(0, volume))
  try {
    ringPlayer.currentTime = 0
    return ringPlayer.play().then(() => true).catch(() => false)
  } catch {
    return Promise.resolve(false)
  }
}
