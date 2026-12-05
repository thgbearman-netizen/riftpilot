import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, MailCheck, ShieldAlert } from 'lucide-react'
import { useAppStore } from '../store/app-store'
import { Button } from '../components/ui/Button'
import { getErrorMessage } from '../lib/utils'

export function InvitePage() {
  const { token } = useParams<{ token: string }>()
  const session = useAppStore((state) => state.session)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [state, setState] = useState<'waiting' | 'accepting' | 'error' | 'done'>('waiting')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token || !session || state !== 'waiting') return
    setState('accepting')
    void window.riftpilot.social.acceptInvite(token).then(async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['communities'] })
      await queryClient.invalidateQueries({ queryKey: ['dms'] })
      setState('done')
      navigate(result.channelId ? `/communities/${result.communityId}/${result.channelId}` : '/communities')
    }).catch((acceptError) => { setError(getErrorMessage(acceptError)); setState('error') })
  }, [token, session, state, navigate, queryClient])

  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="panel-notch w-full max-w-md rounded-[14px] border border-white/[0.08] bg-[#101827] p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/10 text-[#ff8a8d]"><MailCheck size={22} /></div>
        <h1 className="mt-5 font-display text-xl font-extrabold text-white">Channel invite</h1>
        {!session ? <p className="mt-2 text-[12px] leading-relaxed text-[#7d869d]">Sign in to accept this invite. It is single-use and expires after 24 hours.</p> : null}
        {session && state === 'accepting' ? <p className="mt-2 flex items-center justify-center gap-2 text-[12px] text-[#7d869d]"><Loader2 size={13} className="animate-spin" /> Accepting invite…</p> : null}
        {state === 'error' ? <div className="mt-3 rounded-[6px] border border-rose/20 bg-rose/[0.06] p-3 text-left text-[10px] text-[#ff9d9f]"><ShieldAlert size={12} className="mb-1" /> {error}</div> : null}
        {!session ? <Button variant="primary" className="mt-4" onClick={() => window.location.hash = '#/'}>Sign in</Button> : null}
        {state === 'error' ? <Button variant="secondary" className="mt-4" onClick={() => navigate('/communities')}>Back to communities</Button> : null}
      </div>
    </div>
  )
}
