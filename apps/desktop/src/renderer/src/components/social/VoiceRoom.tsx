import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, Headphones, Loader2, Mic, MicOff, Radio, Volume2, Wifi } from 'lucide-react'
import type { VoiceParticipant } from '@shared/types'
import { useAppStore } from '../../store/app-store'
import { Avatar } from '../ui/Avatar'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { getErrorMessage } from '../../lib/utils'
import { playRingCue } from '../../lib/notification-sound'
import { RiftVoiceEndMark, RiftVoiceMark } from '../rift/VoiceGlyph'

interface VoiceRoomProps {
  communityId: string
  channelId: string
  channelName: string
  communityName?: string
}

interface VoiceSignalPayload {
  communityId: string
  channelId: string
  fromUserId: string
  signalType: 'offer' | 'answer' | 'candidate'
  data: unknown
}

interface PeerState {
  pc: RTCPeerConnection
  pending: RTCIceCandidateInit[]
  stream: MediaStream | null
  state: string
}

export function VoiceRoom({ communityId, channelId, channelName, communityName }: VoiceRoomProps) {
  const session = useAppStore((state) => state.session)
  const [participants, setParticipants] = useState<VoiceParticipant[]>([])
  const [joined, setJoined] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [peerStates, setPeerStates] = useState<Record<string, string>>({})
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({})
  const localLevel = useStreamLevel(localStream)
  const localStreamRef = useRef<MediaStream | null>(null)
  const peersRef = useRef<Map<string, PeerState>>(new Map())
  const joinedRef = useRef(false)
  const signalHandlerRef = useRef<(payload: VoiceSignalPayload) => void>(() => undefined)
  const heartbeatsRef = useRef<number | null>(null)
  const joiningRef = useRef(false)

  const selfId = session?.user.id

  const closePeer = useCallback((remoteId: string) => {
    const peer = peersRef.current.get(remoteId)
    if (!peer) return
    peer.pc.onicecandidate = null
    peer.pc.ontrack = null
    peer.pc.close()
    peersRef.current.delete(remoteId)
    setPeerStates((current) => { const next = { ...current }; delete next[remoteId]; return next })
  }, [])

  const closeAllPeers = useCallback(() => {
    for (const id of Array.from(peersRef.current.keys())) closePeer(id)
  }, [closePeer])

  const signal = useCallback(async (toUserId: string, signalType: 'offer' | 'answer' | 'candidate', data: unknown) => {
    await window.riftpilot.voice.signal({ communityId, channelId, toUserId, signalType, data })
  }, [communityId, channelId])

  const ensurePeer = useCallback((remoteId: string): PeerState => {
    const existing = peersRef.current.get(remoteId)
    if (existing) return existing
    const pc = new RTCPeerConnection({ iceServers: [] })
    const state: PeerState = { pc, pending: [], stream: null, state: 'new' }
    peersRef.current.set(remoteId, state)
    localStreamRef.current?.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current!))
    pc.onicecandidate = (event) => {
      if (event.candidate) void signal(remoteId, 'candidate', event.candidate.toJSON()).catch(() => undefined)
    }
    pc.ontrack = (event) => {
      const [stream] = event.streams
      if (!stream) return
      state.stream = stream
      setPeerStates((current) => ({ ...current, [remoteId]: 'track received' }))
    }
    pc.onconnectionstatechange = () => {
      state.state = pc.connectionState
      setPeerStates((current) => ({ ...current, [remoteId]: pc.connectionState }))
      if (pc.connectionState === 'failed') {
        pc.restartIce()
      }
    }
    return state
  }, [signal])

  const createOffer = useCallback(async (remoteId: string) => {
    const peer = ensurePeer(remoteId)
    const offer = await peer.pc.createOffer()
    await peer.pc.setLocalDescription(offer)
    await signal(remoteId, 'offer', offer)
  }, [ensurePeer, signal])

  const handleSignal = useCallback(async (payload: VoiceSignalPayload) => {
    if (!joinedRef.current || payload.channelId !== channelId || payload.fromUserId === selfId) return
    try {
      const peer = ensurePeer(payload.fromUserId)
      if (payload.signalType === 'offer') {
        await peer.pc.setRemoteDescription(payload.data as RTCSessionDescriptionInit)
        for (const candidate of peer.pending.splice(0)) await peer.pc.addIceCandidate(candidate)
        const answer = await peer.pc.createAnswer()
        await peer.pc.setLocalDescription(answer)
        await signal(payload.fromUserId, 'answer', answer)
      } else if (payload.signalType === 'answer') {
        if (peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription(payload.data as RTCSessionDescriptionInit)
          for (const candidate of peer.pending.splice(0)) await peer.pc.addIceCandidate(candidate)
        }
      } else if (payload.signalType === 'candidate') {
        const candidate = payload.data as RTCIceCandidateInit
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(candidate)
        else peer.pending.push(candidate)
      }
    } catch (error) {
      setError(getErrorMessage(error))
    }
  }, [channelId, ensurePeer, selfId, signal])

  signalHandlerRef.current = (payload) => { void handleSignal(payload) }

  useEffect(() => {
    let cancelled = false
    void window.riftpilot.voice.participants(communityId, channelId)
      .then((next) => { if (!cancelled) setParticipants(next) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [communityId, channelId])

  useEffect(() => {
    const unsubscribe = window.riftpilot.realtime.subscribe((raw) => {
      const event = raw as { type?: string; payload?: Record<string, unknown> }
      const payload = event.payload
      if (!payload || payload.channelId !== channelId) return
      if (event.type === 'voice.presence') {
        const next = (payload.participants as VoiceParticipant[] | undefined) ?? []
        setParticipants(next)
        if (joinedRef.current) {
          const present = new Set(next.map((participant) => participant.userId))
          for (const id of Array.from(peersRef.current.keys())) if (!present.has(id)) closePeer(id)
        }
      } else if (event.type === 'voice.signal') {
        signalHandlerRef.current(payload as unknown as VoiceSignalPayload)
      }
    })
    return unsubscribe
  }, [channelId, closePeer])

  useEffect(() => () => {
    if (joinedRef.current) {
      void window.riftpilot.voice.leave(communityId, channelId).catch(() => undefined)
    }
    joinedRef.current = false
    closeAllPeers()
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    if (heartbeatsRef.current) window.clearInterval(heartbeatsRef.current)
  }, [communityId, channelId, closeAllPeers])

  const join = async () => {
    if (joiningRef.current) return
    joiningRef.current = true
    setConnecting(true)
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      stream.getAudioTracks().forEach((track) => { track.enabled = false })
      localStreamRef.current = stream
      setLocalStream(stream)
      const result = await window.riftpilot.voice.join(communityId, channelId)
      joinedRef.current = true
      setJoined(true)
      mutedRef.current = false
      setMuted(false)
      void playRingCue()
      window.setTimeout(() => {
        if (!joinedRef.current || mutedRef.current) return
        localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = true })
      }, 1250)
      setParticipants(result.participants)
      for (const participant of result.participants) {
        if (participant.userId !== selfId) await createOffer(participant.userId)
      }
      heartbeatsRef.current = window.setInterval(() => {
        void window.riftpilot.voice.heartbeat(communityId, channelId).catch(() => undefined)
      }, 15_000)
    } catch (joinError) {
      joinedRef.current = false
      setJoined(false)
      localStreamRef.current?.getTracks().forEach((track) => track.stop())
      localStreamRef.current = null
      setLocalStream(null)
      const message = joinError instanceof Error && ['NotAllowedError', 'PermissionDeniedError', 'NotFoundError'].includes(joinError.name)
        ? 'Microphone access is unavailable. Allow RiftPilot in System Settings → Privacy & Security → Microphone, then try again.'
        : getErrorMessage(joinError)
      setError(message)
    } finally {
      joiningRef.current = false
      setConnecting(false)
    }
  }

  const leave = async () => {
    if (heartbeatsRef.current) window.clearInterval(heartbeatsRef.current)
    heartbeatsRef.current = null
    joinedRef.current = false
    mutedRef.current = false
    setMuted(false)
    setJoined(false)
    closeAllPeers()
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setPeerStates({})
    setSpeaking({})
    try {
      await window.riftpilot.voice.leave(communityId, channelId)
    } catch {
      // Leaving is best-effort; the server expires stale participants.
    }
  }

  const toggleMute = () => {
    const next = !muted
    mutedRef.current = next
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next })
    setMuted(next)
  }

  return (
    <section className="voice-stage flex min-h-[520px] flex-1 flex-col overflow-hidden rounded-[14px] border border-white/[0.08]">
      <header className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="hex-notch flex h-10 w-10 items-center justify-center bg-[#ff5a5f]/12 text-[#ff8a8d]"><Volume2 size={18} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><h2 className="truncate font-display text-[16px] font-bold text-white">{channelName}</h2>{joined ? <span className="flex items-center gap-1 rounded-[4px] border border-teal/20 bg-teal/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-teal"><Wifi size={8} /> Connected</span> : null}</div>
          <div className="text-[10px] text-[#7d869d]">{participants.length ? `${participants.length} in voice` : communityName ?? 'Voice channel'}</div>
        </div>
        <div className={joined ? 'flex items-center gap-1 text-[9px] text-teal' : 'flex items-center gap-1 text-[9px] text-[#7d869d]'}><span className={joined ? 'h-1.5 w-1.5 animate-pulse rounded-[2px] bg-teal' : 'h-1.5 w-1.5 rounded-[2px] bg-[#5c6580]'} /> {joined ? 'Live' : 'Idle'}</div>
      </header>

      {!joined ? (
        <div className="voice-idle">
          <div className="voice-idle-radar" aria-hidden="true"><i /><i /><i /><span><Volume2 size={26} /></span></div>
          <div className="signal-label"><span className="signal-dot mint" /> Voice room</div>
          <h3>{participants.length ? 'Join the room.' : 'Start the room.'}</h3>
          <p>{participants.length ? 'People are already here. Join the conversation.' : 'The room is quiet. Open a call and your circle can follow.'}</p>
          {participants.length ? (
            <div className="mt-4 flex items-center">{participants.slice(0, 5).map((participant, index) => <div key={participant.userId} className={index ? '-ml-2' : ''}><Avatar name={participant.displayName} avatarUrl={participant.avatarUrl} color="violet" size="md" showHoverCard={false} /></div>)}<span className="ml-2 text-[10px] text-[#7d869d]">{participants.map((participant) => participant.displayName).slice(0, 2).join(', ')}{participants.length > 2 ? ` +${participants.length - 2}` : ''}</span></div>
          ) : null}
          <Button variant="primary" className="mt-5 min-w-40" onClick={() => void join()} disabled={connecting}>{connecting ? <Loader2 size={14} className="animate-spin" /> : <RiftVoiceMark className="h-4 w-4" />} Join voice</Button>
          <div className="mt-3 flex items-center gap-1.5 text-[9px] text-[#667389]"><Headphones size={11} /> Mute or leave at any time.</div>
          {error ? <div className="mt-4 rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/[0.06] px-3 py-2 text-[10px] text-[#ff9d9f]">{error}</div> : null}
        </div>
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center px-5 py-6">
            <div className="grid w-full max-w-2xl grid-cols-3 gap-3 max-lg:grid-cols-2">
              {participants.map((participant) => {
                const isSelf = participant.userId === selfId
                const isSpeaking = isSelf ? localLevel > 0.035 : Boolean(speaking[participant.userId])
                return (
                  <div key={participant.userId} className={`voice-tile flex flex-col items-center rounded-[14px] border px-3 py-5 transition ${isSpeaking ? 'voice-tile-speaking border-teal/35 bg-teal/[0.055]' : isSelf ? 'border-[#ff5a5f]/20 bg-[#ff5a5f]/[0.035]' : 'border-white/[0.065] bg-white/[0.018]'}`}>
                    <div className={isSpeaking ? 'speaking-ring rounded-[18px]' : ''}><Avatar name={participant.displayName} avatarUrl={participant.avatarUrl} color="violet" size="xl" /></div>
                    <div className="mt-3 max-w-full truncate text-[12px] font-bold text-white">{participant.displayName}{isSelf ? ' · you' : ''}</div>
                    <div className="mt-1 flex items-center gap-1 text-[9px] text-[#7d869d]">{isSelf ? (muted ? <><MicOff size={9} /> muted</> : <><Mic size={9} /> live</>) : <><Radio size={9} /> {peerStates[participant.userId] ?? 'connecting'}</>}</div>
                    {isSelf ? <div className="mt-2 flex h-3 items-end gap-0.5">{[0.3, 0.9, 0.6, 1, 0.45, 0.75].map((weight, index) => <span key={index} className="w-0.5 rounded-[1px] bg-teal/70 transition-all" style={{ height: `${Math.max(3, Math.min(12, (isSelf ? localLevel : 0.03) * 80 * weight + 3))}px` }} />)}</div> : null}
                  </div>
                )
              })}
              {!participants.length ? <div className="col-span-3 py-10 text-center text-[11px] text-[#7d869d]">No one here yet.</div> : null}
            </div>
            {Object.entries(peerStates).map(([remoteId]) => { const stream = peersRef.current.get(remoteId)?.stream; return stream ? <RemoteAudio key={remoteId} stream={stream} onSpeaking={(value) => setSpeaking((current) => current[remoteId] === value ? current : { ...current, [remoteId]: value })} /> : null })}
            {error ? <div className="mt-4 rounded-[6px] border border-[#ff5a5f]/20 bg-[#ff5a5f]/[0.06] px-3 py-2 text-[10px] text-[#ff9d9f]">{error}</div> : null}
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.06] bg-black/20 px-5 py-3">
            <div className="flex items-center gap-2 text-[10px] text-[#7d869d]"><Headphones size={13} className="text-[#57e2c2]" /> {muted ? 'Microphone muted' : 'Microphone live'}</div>
            <div className="flex gap-2">
              <Button variant={muted ? 'primary' : 'secondary'} size="sm" onClick={toggleMute}>{muted ? <MicOff size={13} /> : <Mic size={13} />} {muted ? 'Unmute' : 'Mute'}</Button>
              <Button variant="danger" size="sm" onClick={() => void leave()}><RiftVoiceEndMark className="h-4 w-4" /> Leave</Button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function useStreamLevel(stream: MediaStream | null): number {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    if (!stream) { setLevel(0); return }
    let context: AudioContext | null = null
    try {
      context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      const timer = window.setInterval(() => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const value of data) { const normalized = (value - 128) / 128; sum += normalized * normalized }
        setLevel(Math.sqrt(sum / data.length))
      }, 120)
      return () => { window.clearInterval(timer); void context?.close() }
    } catch {
      setLevel(0)
      return () => { void context?.close() }
    }
  }, [stream])
  return level
}

function useSpeaking(stream: MediaStream): boolean {
  const [speaking, setSpeaking] = useState(false)
  const speakingRef = useRef(false)
  useEffect(() => {
    if (!stream) { setSpeaking(false); return }
    let context: AudioContext | null = null
    try {
      context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      const timer = window.setInterval(() => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const value of data) { const normalized = (value - 128) / 128; sum += normalized * normalized }
        const next = Math.sqrt(sum / data.length) > 0.035
        if (next !== speakingRef.current) { speakingRef.current = next; setSpeaking(next) }
      }, 160)
      return () => { window.clearInterval(timer); void context?.close() }
    } catch { setSpeaking(false); return () => { void context?.close() } }
  }, [stream])
  return speaking
}

function RemoteAudio({ stream, onSpeaking }: { stream: MediaStream; onSpeaking: (value: boolean) => void }) {
  const ref = useRef<HTMLAudioElement>(null)
  const speaking = useSpeaking(stream)
  useEffect(() => { onSpeaking(speaking) }, [speaking, onSpeaking])
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <audio ref={ref} autoPlay playsInline className="hidden" />
}
