import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { QueryKey } from '@tanstack/react-query'
import { useAppStore } from '../store/app-store'

const LEGACY_PREFIX = 'riftpilot.cache.v2.'
const ALLOWED = new Set(['friends', 'dms', 'communities', 'conversation', 'messages', 'unread-count', 'friend-requests', 'outgoing-requests', 'community', 'community-members'])

function legacyKey(userId: string): string {
  return `${LEGACY_PREFIX}${userId}`
}

function allowedKey(key: QueryKey): boolean {
  return typeof key[0] === 'string' && ALLOWED.has(key[0])
}

export async function clearSessionCache(userId?: string): Promise<void> {
  if (userId) localStorage.removeItem(legacyKey(userId))
  else for (const key of Object.keys(localStorage)) if (key.startsWith(LEGACY_PREFIX)) localStorage.removeItem(key)
  await window.riftpilot.cache.clear(userId).catch(() => undefined)
}

export function SessionCache() {
  const queryClient = useQueryClient()
  const session = useAppStore((state) => state.session)
  const lastUser = useRef<string | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const userId = session?.user.id ?? null
    if (lastUser.current === userId) return
    lastUser.current = userId
    queryClient.clear()
    if (!userId) return
    // Remove plaintext caches written by older builds after one successful load.
    localStorage.removeItem(legacyKey(userId))
    let cancelled = false
    void window.riftpilot.cache.load(userId).then((raw) => {
      if (cancelled || !raw) return
      try {
        const parsed = JSON.parse(raw) as { queries?: Array<[QueryKey, unknown]> }
        for (const entry of parsed.queries ?? []) {
          if (Array.isArray(entry) && allowedKey(entry[0])) queryClient.setQueryData(entry[0], entry[1])
        }
      } catch {
        // A corrupt encrypted cache is ignored and replaced by fresh server data.
      }
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [queryClient, session?.user.id])

  useEffect(() => {
    const userId = session?.user.id
    if (!userId) return
    const save = () => {
      const queries: Array<[QueryKey, unknown]> = []
      for (const query of queryClient.getQueryCache().getAll()) {
        if (query.state.status !== 'success' || !allowedKey(query.queryKey)) continue
        queries.push([query.queryKey, query.state.data])
      }
      const payload = JSON.stringify({ savedAt: new Date().toISOString(), queries })
      void window.riftpilot.cache.save(userId, payload).catch(() => undefined)
    }
    const unsubscribe = queryClient.getQueryCache().subscribe(() => {
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(save, 500)
    })
    return () => {
      unsubscribe()
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [queryClient, session?.user.id])

  return null
}
