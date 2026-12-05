import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Loader2, MessagesSquare, RefreshCw, ShieldCheck, Sparkles, Users, Zap } from 'lucide-react'
import type { ServerConfig } from '@shared/server-api'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { BrandMark, Wordmark } from '../components/rift/BrandMark'
import { useAppStore } from '../store/app-store'
import { getErrorMessage } from '../lib/utils'

export function AuthPage() {
  const appInfo = useAppStore((state) => state.appInfo)
  const server = useAppStore((state) => state.server)
  const googleSignIn = useAppStore((state) => state.googleSignIn)
  const signingIn = useAppStore((state) => state.signingIn)
  const pendingRegistration = useAppStore((state) => state.pendingRegistration)
  const verifyRegistration = useAppStore((state) => state.verifyRegistration)
  const resendRegistration = useAppStore((state) => state.resendRegistration)
  const cancelRegistration = useAppStore((state) => state.cancelRegistration)
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [config, setConfig] = useState<ServerConfig | null>(server)
  const [activationCode, setActivationCode] = useState('')
  const [activationError, setActivationError] = useState<string | null>(null)
  const [resendAt, setResendAt] = useState(0)
  const [pendingExpiry, setPendingExpiry] = useState<string | null>(null)

  useEffect(() => {
    if (!pendingRegistration) return
    setPendingExpiry(pendingRegistration.expiresAt)
  }, [pendingRegistration])

  useEffect(() => {
    if (!resendAt) return
    const timer = window.setInterval(() => setResendAt((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [resendAt])

  const googleReady = config?.googleEnabled ?? appInfo?.googleConfigured ?? false

  const retry = async () => {
    setChecking(true)
    setError(null)
    try {
      const next = await window.riftpilot.app.serverConfig()
      setConfig(next)
    } catch (retryError) {
      setError(getErrorMessage(retryError))
    } finally {
      setChecking(false)
    }
  }

  const signIn = async () => {
    setError(null)
    try {
      await googleSignIn()
    } catch (signInError) {
      setError(getErrorMessage(signInError))
    }
  }

  if (pendingRegistration) {
    const verify = async () => {
      setActivationError(null)
      try { await verifyRegistration(pendingRegistration.id, activationCode.trim()) } catch (error) { setActivationError(getErrorMessage(error)) }
    }
    const resend = async () => {
      setActivationError(null)
      try { const result = await resendRegistration(pendingRegistration.id); setPendingExpiry(result.expiresAt); setResendAt(60); setActivationCode('') } catch (error) { setActivationError(getErrorMessage(error)) }
    }
    return (
      <div className="app-canvas flex h-full min-h-[700px] items-center justify-center bg-[#070b14] px-6">
        <div className="w-full max-w-[420px] rounded-[14px] border border-white/[0.09] bg-[#101827] p-7 shadow-[0_40px_100px_-46px_rgba(0,0,0,0.95)]">
          <div className="flex h-11 w-11 items-center justify-center rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/10"><BrandMark size={24} /></div>
          <h1 className="mt-5 font-display text-[26px] font-extrabold tracking-[-0.05em] text-white">Confirm your email</h1>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#a7aec1]">We sent a 6-digit code to <strong className="text-white">{pendingRegistration.email}</strong>. It expires at {new Date(pendingExpiry ?? pendingRegistration.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>
          <div className="mt-6 space-y-3">
            <Input value={activationCode} onChange={(event) => setActivationCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" inputMode="numeric" autoComplete="one-time-code" aria-label="Activation code" className="h-12 text-center font-mono text-[20px] tracking-[0.35em]" />
            {activationError ? <p className="text-[11px] leading-relaxed text-[#ff8a8d]">{activationError}</p> : null}
            <Button className="w-full" variant="primary" disabled={signingIn || activationCode.length !== 6} onClick={() => void verify()}>{signingIn ? <Loader2 size={15} className="animate-spin" /> : null} Verify and continue</Button>
            <Button className="w-full" variant="ghost" disabled={resendAt > 0} onClick={() => void resend()}>{resendAt > 0 ? `Resend code in ${resendAt}s` : 'Resend code'}</Button>
            <button type="button" onClick={cancelRegistration} className="w-full text-center text-[10px] text-[#7d869d] hover:text-[#ff8a8d]">Use a different Google account</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-canvas relative flex h-full min-h-[700px] flex-col overflow-hidden bg-[#070b14]">
      <div className="app-drag absolute inset-x-0 top-0 z-30 flex h-12 items-center justify-between px-6">
        <Wordmark compact className="opacity-90" />
        <span className="text-[9px] font-medium text-[#7d869d]">v{appInfo?.version ?? '0.2.0'}</span>
      </div>

      <div className="relative z-10 grid flex-1 grid-cols-[1.08fr_0.92fr] max-lg:grid-cols-1">
        <section className="relative hidden flex-col justify-center px-14 pb-16 pt-24 lg:flex xl:px-20">
          <div className="auth-orbit pointer-events-none absolute -left-24 top-24 h-[440px] w-[440px]" aria-hidden="true">
            <span className="auth-ring auth-ring-a" />
            <span className="auth-ring auth-ring-b" />
            <span className="auth-ring auth-ring-c" />
            <span className="auth-hex" />
          </div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }} className="max-w-[580px]">
            <div className="mb-6 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#ff8a8d]"><Sparkles size={12} /> Social, without the noise</div>
            <h1 className="font-display text-[clamp(3.4rem,5.2vw,5.4rem)] font-black leading-[0.9] tracking-[-0.07em] text-white">
              Your people.
              <span className="block text-[#ff5a5f]">One place.</span>
            </h1>
            <p className="mt-7 max-w-md text-[15px] leading-relaxed text-[#a7aec1]">
              Friends, conversations, communities, and voice. Sign in with Google and keep your circle close.
            </p>
            <div className="mt-9 flex items-center gap-4 text-[10px] text-[#7d869d]">
              <span className="flex items-center gap-1.5"><ShieldCheck size={12} className="text-[#57e2c2]" /> Google OIDC</span>
              <span className="h-3 w-px bg-white/[0.09]" />
              <span>No password stored</span>
              <span className="h-3 w-px bg-white/[0.09]" />
              <span>Session in OS keychain</span>
            </div>
          </motion.div>
        </section>

        <section className="flex items-center justify-center px-6 py-20 lg:px-12">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} className="w-full max-w-[400px]">
            <div className="mb-8 flex items-center gap-3 lg:hidden"><BrandMark size={36} /><Wordmark /></div>
            <div className="panel-notch rounded-[14px] border border-white/[0.09] bg-[#101827]/95 p-7 shadow-[0_40px_100px_-46px_rgba(0,0,0,0.95)] backdrop-blur-xl">
              <div className="flex h-11 w-11 items-center justify-center rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/10"><BrandMark size={24} /></div>
              <h2 className="mt-5 font-display text-[26px] font-extrabold tracking-[-0.05em] text-white">Sign in</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[#a7aec1]">Use your Google account. A RiftPilot profile is created the first time.</p>

              <button
                type="button"
                onClick={() => void signIn()}
                disabled={signingIn || !googleReady}
                className="mt-6 flex h-11 w-full items-center justify-center gap-3 rounded-[6px] border border-white/15 bg-white text-[12px] font-semibold text-[#1b1f2c] transition hover:bg-[#f4f2ee] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a5f]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#101827] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {signingIn ? <Loader2 size={16} className="animate-spin" /> : <GoogleGlyph />}
                <span>{signingIn ? 'Opening Google…' : 'Continue with Google'}</span>
              </button>

              {!googleReady ? (
                <div className="mt-3 rounded-[6px] border border-white/[0.08] bg-white/[0.02] p-3 text-[10px] text-[#a7aec1]">
                  Sign-in is unavailable.
                  <button onClick={() => void retry()} disabled={checking} className="ml-2 inline-flex items-center gap-1 font-semibold text-[#ff8a8d] disabled:opacity-50">{checking ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />} Retry</button>
                </div>
              ) : null}
              {error ? <div className="mt-3 rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/[0.06] px-3 py-2 text-[10px] leading-relaxed text-[#ff9d9f]">{error}</div> : null}

              <div className="mt-5 flex items-center gap-2 text-[9px] text-[#7d869d]"><ShieldCheck size={11} className="text-[#57e2c2]" /> No game password is requested.</div>
            </div>
            <div className="mt-4 flex items-center justify-between px-1 text-[9px] text-[#5c6580]"><span>RiftPilot</span><span>v{appInfo?.version ?? '0.2.0'}</span></div>
          </motion.div>
        </section>
      </div>
    </div>
  )
}

function GoogleGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.56 2.69-3.86 2.69-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.8.54-1.84.86-3.05.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.96 10.71A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  )
}
