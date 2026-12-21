import { useEffect, useState } from 'react'
import { Download, ExternalLink, Loader2 } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { downloadImageUrl } from './helpers'

export type LightboxImage = {
  url: string
  thumbUrl?: string | undefined
  title: string
  badge?: string | undefined
  subtitle?: string | undefined
  downloadName?: string | undefined
}

type Props = {
  image: LightboxImage | null
  onClose: () => void
}

export function ImageLightbox({ image, onClose }: Props) {
  const [loaded, setLoaded] = useState(false)
  const [errored, setErrored] = useState(false)

  useEffect(() => {
    setLoaded(false)
    setErrored(false)
  }, [image?.url])

  return (
    <Dialog open={Boolean(image)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="tb-lightbox-dialog" aria-describedby={undefined}>
        {image && (
          <>
            <div className="tb-lightbox-head">
              <div className="tb-lightbox-titles">
                <DialogTitle className="tb-lightbox-title">{image.title}</DialogTitle>
                {image.subtitle && <p className="tb-lightbox-sub">{image.subtitle}</p>}
              </div>
              {image.badge && <span className="tb-tag tb-tag-subtle">{image.badge}</span>}
            </div>
            <div className={`tb-lightbox-stage ${loaded ? 'is-loaded' : 'is-loading'}`}>
              {!loaded && !errored && (
                <div className="tb-lightbox-loader" aria-label="图片加载中">
                  {image.thumbUrl ? (
                    <img
                      src={image.thumbUrl}
                      alt=""
                      aria-hidden
                      className="tb-lightbox-preview-blur"
                    />
                  ) : (
                    <div className="tb-lightbox-skeleton" aria-hidden />
                  )}
                  <span className="tb-lightbox-spinner">
                    <Loader2 size={18} className="animate-spin" aria-hidden />
                  </span>
                </div>
              )}
              {errored ? (
                <p className="tb-muted">图片加载失败，可点击下方「新标签页打开」重试</p>
              ) : (
                <img
                  key={image.url}
                  src={image.url}
                  alt={image.title}
                  onLoad={() => setLoaded(true)}
                  onError={() => setErrored(true)}
                  className={`tb-lightbox-img ${loaded ? 'is-loaded' : ''}`}
                />
              )}
            </div>
            <div className="tb-lightbox-foot">
              <a
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tb-btn tb-btn-ghost"
              >
                <ExternalLink size={14} aria-hidden />
                新标签页打开
              </a>
              <button
                type="button"
                className="tb-btn"
                onClick={() =>
                  void downloadImageUrl(image.url, image.downloadName ?? `${image.title}.png`)
                }
              >
                <Download size={14} aria-hidden />
                保存图片
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
