import { useState } from 'react'
import { Copy, Download, ExternalLink, ImageOff } from 'lucide-react'
import { toast } from 'sonner'
import type { MessageAttachment } from '@shared/types'
import { Dialog, DialogContent } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { getErrorMessage } from '../../lib/utils'

export function MessageImage({ attachment }: { attachment: MessageAttachment }) {
  const [open, setOpen] = useState(false)
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const safe = /^https?:\/\//i.test(attachment.url) && attachment.contentType.startsWith('image/') && attachment.contentType !== 'image/svg+xml'
  if (!safe || failed) return <div className="flex items-center gap-2 rounded-[6px] border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[9px] text-[#7d869d]"><ImageOff size={12} /> Image unavailable</div>
  const meta = `${attachment.contentType.replace('image/', '').toUpperCase()}${dimensions ? ` · ${dimensions.width}×${dimensions.height}` : ''}`
  const copy = async () => {
    try { await window.riftpilot.clipboard.writeText(attachment.url) } catch (error) { toast.error(getErrorMessage(error)) }
  }
  return (
    <>
      <button type="button" aria-label={`Open image ${attachment.name}`} onClick={() => setOpen(true)} className="group/image relative block max-w-full overflow-hidden rounded-[10px] border border-white/[0.08] bg-black/25 text-left">
        <img src={attachment.url} alt={attachment.name} referrerPolicy="no-referrer" loading="lazy" decoding="async" onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} onError={() => setFailed(true)} className="max-h-80 w-auto max-w-full object-contain" />
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-6 text-[8px] font-medium text-white/70 opacity-0 transition group-hover/image:opacity-100"><span>{meta}</span><span>Open</span></span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={attachment.name} description={meta} className="max-w-5xl">
          <div className="flex items-center justify-center rounded-[10px] border border-white/[0.06] bg-black/35 p-3">
            <img src={attachment.url} alt={attachment.name} referrerPolicy="no-referrer" className="max-h-[70vh] max-w-full object-contain" onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => void copy()}><Copy size={12} /> Copy link</Button>
            <a href={attachment.url} target="_blank" rel="noreferrer"><Button variant="secondary" size="sm"><ExternalLink size={12} /> Open original</Button></a>
            <a href={attachment.url} download={attachment.name}><Button variant="primary" size="sm"><Download size={12} /> Download</Button></a>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
