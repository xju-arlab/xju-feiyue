import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { resolveAssetUrl } from '@/api/client'
import { triggerBlobDownload } from '@/api/endpoints/classes'
import type {
  CampaignStage,
  OrderMode,
  PaymentStatus,
  TextbookBook,
} from '@/api/schemas/textbook'

export const STAGE_META: Record<
  CampaignStage,
  { label: string; short: string; tone: 'blue' | 'amber' | 'green' | 'purple' | 'muted' }
> = {
  collecting: { label: '选书征订中', short: '征订中', tone: 'blue' },
  locked: { label: '已锁单待发书', short: '已锁单', tone: 'amber' },
  paying: { label: '核价收款中', short: '收款中', tone: 'purple' },
  distributing: { label: '发书领取中', short: '发书中', tone: 'green' },
  archived: { label: '已归档', short: '已归档', tone: 'muted' },
}

export const STAGE_ORDER: readonly CampaignStage[] = [
  'collecting',
  'locked',
  'paying',
  'distributing',
  'archived',
]

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; tone: 'muted' | 'amber' | 'green' | 'red' | 'subtle' }
> = {
  unpaid: { label: '未缴费', tone: 'muted' },
  submitted: { label: '待核对', tone: 'amber' },
  verified: { label: '已核销', tone: 'green' },
  issue: { label: '金额异常', tone: 'red' },
  exempt: { label: '无需缴费', tone: 'subtle' },
}

export const ORDER_MODE_LABELS: Record<OrderMode, string> = {
  all: '全部订',
  partial: '部分订',
  none: '全部不订',
}

export const CXG_SCRIPT_URL = '/feiyue-changxianggu.user.js?v=1.0.0'
export const CXG_LOGIN_URL = 'https://www.changxianggu.com/squad_leader/index.html#/login'

export function formatYuan(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `¥${value.toFixed(2)}`
}

export function formatDiscountLabel(rate: number): string {
  if (rate >= 0.999) return '无折扣'
  const pct = Math.round(rate * 100)
  return pct % 10 === 0 ? `${pct / 10} 折` : `${pct} 折`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const m = d.getMonth() + 1
  const day = d.getDate()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${m}月${day}日 ${hh}:${mm}`
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const y = d.getFullYear()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const da = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${y}-${mo}-${da}T${hh}:${mm}`
}

export function fromDatetimeLocalValue(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  const d = new Date(trimmed)
  if (!Number.isFinite(d.getTime())) return null
  return d.toISOString()
}

/** Backend-uploaded asset (/uploads/...) re-based through resolveAssetUrl. */
export function resolveUploadedUrl(url: string | null | undefined): string | null {
  if (!url) return null
  return resolveAssetUrl(url)
}

/**
 * Resolve book cover image:
 * - actualCoverUrl (uploaded to Feiyue backend) -> resolveAssetUrl
 * - officialCoverUrl (external Changxianggu CDN https://oss0-cdn.changxianggu.com/...) -> keep direct!
 */
export function resolveBookCover(book: Pick<TextbookBook, 'actualCoverUrl' | 'officialCoverUrl'>): {
  url: string | null
  isActual: boolean
} {
  if (book.actualCoverUrl) {
    return { url: resolveAssetUrl(book.actualCoverUrl), isActual: true }
  }
  if (book.officialCoverUrl) {
    const u = book.officialCoverUrl
    return {
      url: u.startsWith('/uploads/') ? resolveAssetUrl(u) : u,
      isActual: false,
    }
  }
  return { url: null, isActual: false }
}

export async function copyText(text: string, successMessage: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.left = '-9999px'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    toast.success(successMessage)
    return true
  } catch {
    toast.error('复制失败，请手动长按复制')
    return false
  }
}

export async function downloadImageUrl(url: string, filename: string): Promise<void> {
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    triggerBlobDownload(blob, filename)
    toast.success('图片已开始保存')
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer')
    toast.info('已在新标签页打开图片，请长按或右键保存')
  }
}

declare global {
  interface Window {
    __feiyueCxgBridgeVersion?: string
    __feiyueCxgBridgeReady?: boolean
  }
}

function readBridgeVersion(): string | null {
  if (typeof window === 'undefined') return null
  if (typeof window.__feiyueCxgBridgeVersion === 'string' && window.__feiyueCxgBridgeVersion) {
    return window.__feiyueCxgBridgeVersion
  }
  const attr = document.documentElement.getAttribute('data-feiyue-cxg-bridge-version')
  return attr && attr.trim().length > 0 ? attr.trim() : null
}

export function useCxgBridgeVersion(): string | null {
  const [version, setVersion] = useState<string | null>(() => readBridgeVersion())

  useEffect(() => {
    const check = () => {
      const v = readBridgeVersion()
      if (v) setVersion(v)
    }
    check()
    const onReady = () => check()
    window.addEventListener('feiyue:cxg-bridge-ready', onReady)
    const t = window.setTimeout(check, 800)
    return () => {
      window.removeEventListener('feiyue:cxg-bridge-ready', onReady)
      window.clearTimeout(t)
    }
  }, [])

  return version
}
