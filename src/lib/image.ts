/**
 * Shrinks a screenshot before it is stored: at most 2560 px on the long side,
 * re-encoded as WebP. Chart screenshots are flat colour and text, so they keep
 * their sharpness while usually getting 5–10× smaller. GIFs (maybe animated)
 * and anything the browser can't decode go through untouched, and so does any
 * image the re-encode would not make smaller.
 */
const MAX_SIDE = 2560
const QUALITY = 0.86

export async function compressImage(file: Blob): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return file
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, w, h)
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', QUALITY))
    // Browsers without WebP encoding hand back PNG; keep whichever is smaller.
    return out && out.size < file.size ? out : file
  } finally {
    bitmap.close()
  }
}
