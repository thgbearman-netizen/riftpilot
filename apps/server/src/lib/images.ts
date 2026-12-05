import sharp from 'sharp'
import { badRequest } from './errors.ts'

export function sniffRaster(buffer: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null {
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  const gif = buffer.subarray(0, 6).toString('ascii')
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif'
  return null
}

export async function normalizeRaster(buffer: Buffer, options: { size?: number } = {}): Promise<{ buffer: Buffer; width: number; height: number }> {
  try {
    let image = sharp(buffer, { animated: true, pages: 40, limitInputPixels: 20_000_000, failOn: 'error' }).rotate()
    if (options.size) image = image.resize(options.size, options.size, { fit: 'cover', position: 'centre' })
    const output = await image.webp({ quality: 88, effort: 4 }).toBuffer({ resolveWithObject: true })
    return { buffer: output.data, width: output.info.width, height: output.info.height }
  } catch {
    throw badRequest('Unsupported or unsafe image.', 'unsupported_image')
  }
}
