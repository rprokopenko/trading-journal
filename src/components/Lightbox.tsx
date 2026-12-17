import { useEffect } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export default function Lightbox({ urls, index, onIndex, onClose }: { urls: string[]; index: number; onIndex(i: number): void; onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onIndex((index + 1) % urls.length)
      if (e.key === 'ArrowLeft') onIndex((index - 1 + urls.length) % urls.length)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [index, urls.length, onIndex, onClose])

  return (
    <div className="anim-fade fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-6" onClick={onClose}>
      <img src={urls[index]} alt="" className="max-h-full max-w-full rounded-md object-contain" onClick={(e) => e.stopPropagation()} />
      <button className="absolute top-4 right-4 grid size-9 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
        <X size={18} />
      </button>
      {urls.length > 1 && (
        <>
          <button
            className="absolute left-4 grid size-10 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            onClick={(e) => (e.stopPropagation(), onIndex((index - 1 + urls.length) % urls.length))}
            aria-label="Previous"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            className="absolute right-4 grid size-10 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            onClick={(e) => (e.stopPropagation(), onIndex((index + 1) % urls.length))}
            aria-label="Next"
          >
            <ChevronRight size={20} />
          </button>
          <div className="num absolute bottom-5 text-[12px] text-white/60">
            {index + 1} / {urls.length}
          </div>
        </>
      )}
    </div>
  )
}
