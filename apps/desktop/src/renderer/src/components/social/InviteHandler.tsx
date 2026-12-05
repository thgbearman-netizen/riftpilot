import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAppStore } from '../../store/app-store'
import { getErrorMessage } from '../../lib/utils'

export function InviteHandler() {
  const session = useAppStore((state) => state.session)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<string | null>(null)

  useEffect(() => window.riftpilot.invites.onToken((token) => setPending(token)), [])

  useEffect(() => {
    if (!pending || !session) return
    const token = pending
    setPending(null)
    void window.riftpilot.social.acceptInvite(token).then(async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      navigate(result.channelId ? `/communities/${result.communityId}/${result.channelId}` : '/communities')
    }).catch((error) => toast.error(getErrorMessage(error)))
  }, [pending, session, navigate, queryClient])

  return null
}
