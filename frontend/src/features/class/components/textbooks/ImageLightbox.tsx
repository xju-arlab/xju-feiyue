import { Download, ExternalLink } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { downloadImageUrl } from './helpers'

export type LightboxImage = {
  url: string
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
            <div className="tb-lightbox-stage">
              <img src={image.url} alt={image.title} className="tb-lightbox-img" />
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
