import { useEffect, useState } from 'react'
import { BookOpen, ZoomIn } from 'lucide-react'

import type { TextbookBook } from '@/api/schemas/textbook'
import { resolveBookCover } from './helpers'
import type { LightboxImage } from './ImageLightbox'

type Props = {
  book: Pick<TextbookBook, 'title' | 'courseName' | 'edition' | 'actualCoverUrl' | 'officialCoverUrl'>
  size?: 'sm' | 'md' | 'lg' | undefined
  showSourceBadge?: boolean | undefined
  onPreview: (img: LightboxImage) => void
}

export function BookCoverThumb({
  book,
  size = 'md',
  showSourceBadge = false,
  onPreview,
}: Props) {
  const { url, thumbUrl, isActual } = resolveBookCover(book)
  const [useFullFallback, setUseFullFallback] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setUseFullFallback(false)
    setLoaded(false)
    setFailed(false)
  }, [url, thumbUrl])

  const displaySrc = useFullFallback ? url : (thumbUrl ?? url)
  const hasImage = Boolean(displaySrc && url) && !failed

  if (!hasImage || !url || !displaySrc) {
    return (
      <div
        className={`tb-cover-thumb tb-cover-${size} tb-cover-placeholder`}
        title={`${book.title}（暂无封面）`}
      >
        <BookOpen size={size === 'sm' ? 16 : 20} strokeWidth={1.6} aria-hidden />
        <span className="tb-cover-placeholder-text">{book.courseName.slice(0, 4)}</span>
      </div>
    )
  }

  const badgeText = isActual ? '实拍封面' : '官方封面'

  return (
    <button
      type="button"
      className={`tb-cover-thumb tb-cover-${size} tb-cover-btn ${loaded ? '' : 'is-loading'}`}
      onClick={(e) => {
        e.stopPropagation()
        onPreview({
          url,
          thumbUrl: thumbUrl ?? undefined,
          title: book.title,
          badge: badgeText,
          downloadName: `${book.title}-封面.webp`,
        })
      }}
      title={`查看大图（${badgeText}）`}
      aria-label={`查看 ${book.title} 封面大图`}
    >
      <img
        src={displaySrc}
        alt={book.title}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!useFullFallback && thumbUrl && thumbUrl !== url) {
            setUseFullFallback(true)
          } else {
            setFailed(true)
          }
        }}
        className={`tb-cover-img ${loaded ? 'is-loaded' : ''}`}
      />
      <span className="tb-cover-zoom" aria-hidden>
        <ZoomIn size={13} />
      </span>
      {showSourceBadge && (
        <span className={`tb-cover-badge ${isActual ? 'tb-cover-badge-actual' : 'tb-cover-badge-official'}`}>
          {isActual ? '实拍' : '官方'}
        </span>
      )}
    </button>
  )
}
