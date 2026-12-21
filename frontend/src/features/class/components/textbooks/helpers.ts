import { useCallback, useEffect, useRef, useState } from 'react'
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
  { label: string; tone: 'muted' | 'amber' | 'green' | 'red' | 'blue' | 'subtle' }
> = {
  unpaid: { label: '未缴费', tone: 'muted' },
  submitted: { label: '待核对', tone: 'amber' },
  verified: { label: '已核销', tone: 'green' },
  issue: { label: '金额异常', tone: 'red' },
  exempt: { label: '无需缴费', tone: 'blue' },
}

export const ORDER_MODE_LABELS: Record<OrderMode, string> = {
  all: '全部订',
  partial: '部分订',
  none: '全部不订',
}

export const CXG_SCRIPT_VERSION = '1.0.3'
export const CXG_SCRIPT_URL = `/feiyue-changxianggu.user.js?v=${CXG_SCRIPT_VERSION}`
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

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000

/** 始终按北京时间 (UTC+8) 格式化展示，不受用户设备本地时区影响。 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const raw = new Date(iso)
  if (!Number.isFinite(raw.getTime())) return ''
  const bj = new Date(raw.getTime() + BEIJING_OFFSET_MS)
  const m = bj.getUTCMonth() + 1
  const day = bj.getUTCDate()
  const hh = String(bj.getUTCHours()).padStart(2, '0')
  const mm = String(bj.getUTCMinutes()).padStart(2, '0')
  return `${m}月${day}日 ${hh}:${mm}`
}

/** 将服务端 UTC 时间转成北京时间 (UTC+8) 的 datetime-local 字符串。 */
export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const raw = new Date(iso)
  if (!Number.isFinite(raw.getTime())) return ''
  const bj = new Date(raw.getTime() + BEIJING_OFFSET_MS)
  const y = bj.getUTCFullYear()
  const mo = String(bj.getUTCMonth() + 1).padStart(2, '0')
  const da = String(bj.getUTCDate()).padStart(2, '0')
  const hh = String(bj.getUTCHours()).padStart(2, '0')
  const mm = String(bj.getUTCMinutes()).padStart(2, '0')
  return `${y}-${mo}-${da}T${hh}:${mm}`
}

/** 将 datetime-local 输入严格按北京时间 (+08:00) 解析为 ISO UTC 时间。 */
export function fromDatetimeLocalValue(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  const withTz = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed) ? trimmed : `${trimmed}+08:00`
  const d = new Date(withTz)
  if (!Number.isFinite(d.getTime())) return null
  return d.toISOString()
}

/** Backend-uploaded asset (/uploads/...) re-based through resolveAssetUrl. */
export function resolveUploadedUrl(url: string | null | undefined): string | null {
  if (!url) return null
  return resolveAssetUrl(url)
}

function deriveThumbUrl(resolvedUrl: string): string {
  if (
    resolvedUrl.includes('/uploads/textbooks/') &&
    /\.webp($|\?)/i.test(resolvedUrl) &&
    !/_thumb\.webp($|\?)/i.test(resolvedUrl)
  ) {
    return resolvedUrl.replace(/\.webp($|\?)/i, '_thumb.webp$1')
  }
  return resolvedUrl
}

/**
 * Resolve book cover image:
 * - actualCoverUrl / cached officialCoverUrl (/uploads/textbooks/...) -> resolveAssetUrl + WebP thumb
 * - legacy external Changxianggu CDN -> upgrade http:// to https://
 */
export function resolveBookCover(book: Pick<TextbookBook, 'actualCoverUrl' | 'officialCoverUrl'>): {
  url: string | null
  thumbUrl: string | null
  isActual: boolean
} {
  if (book.actualCoverUrl) {
    const full = resolveAssetUrl(book.actualCoverUrl)
    return { url: full, thumbUrl: deriveThumbUrl(full), isActual: true }
  }
  if (book.officialCoverUrl) {
    const raw = book.officialCoverUrl
    if (raw.includes('/uploads/textbooks/')) {
      const full = resolveAssetUrl(raw)
      return { url: full, thumbUrl: deriveThumbUrl(full), isActual: false }
    }
    const safeUrl = raw.startsWith('http://') ? `https://${raw.slice(7)}` : raw
    return { url: safeUrl, thumbUrl: safeUrl, isActual: false }
  }
  return { url: null, thumbUrl: null, isActual: false }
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

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da - db
  }
  return 0
}

function readBridgeVersion(): string | null {
  if (typeof window === 'undefined') return null
  if (typeof window.__feiyueCxgBridgeVersion === 'string' && window.__feiyueCxgBridgeVersion) {
    return window.__feiyueCxgBridgeVersion
  }
  const attr = document.documentElement.getAttribute('data-feiyue-cxg-bridge-version')
  return attr && attr.trim().length > 0 ? attr.trim() : null
}

/**
 * 实时探测畅想谷脚本安装状态：
 * - 支持直接读取当前页面注入标志；
 * - 用户点击「安装/更新脚本」后，通过隐藏同源探针 iframe（/cxg-probe.html）
 *   触发脚本管理器向新文档注入，从而在不刷新当前页面的情况下实时热更新状态并同步登录态。
 */
export function useCxgBridge() {
  const [version, setVersion] = useState<string | null>(() => readBridgeVersion())
  const [watching, setWatching] = useState(false)
  const watchingRef = useRef(false)
  const probeFrameRef = useRef<HTMLIFrameElement | null>(null)
  const watchUntilRef = useRef(0)

  const isOutdated = version !== null && compareSemver(version, CXG_SCRIPT_VERSION) < 0

  const cleanupProbe = useCallback(() => {
    if (probeFrameRef.current) {
      probeFrameRef.current.remove()
      probeFrameRef.current = null
    }
  }, [])

  const applyVersion = useCallback(
    (nextVersion: string) => {
      const v = nextVersion.trim()
      if (!v) return
      window.__feiyueCxgBridgeReady = true
      window.__feiyueCxgBridgeVersion = v
      document.documentElement.setAttribute('data-feiyue-cxg-bridge', 'userscript')
      document.documentElement.setAttribute('data-feiyue-cxg-bridge-version', v)

      setVersion((prev) => {
        const upgraded = prev !== v && compareSemver(v, CXG_SCRIPT_VERSION) >= 0
        if (watchingRef.current && upgraded) {
          toast.success(`已检测到畅想谷同步脚本 v${v}`)
        }
        return v
      })

      if (compareSemver(v, CXG_SCRIPT_VERSION) >= 0) {
        watchingRef.current = false
        setWatching(false)
        cleanupProbe()
      }
    },
    [cleanupProbe],
  )

  const probeOnce = useCallback(() => {
    if (typeof document === 'undefined') return
    const local = readBridgeVersion()
    if (local && compareSemver(local, CXG_SCRIPT_VERSION) >= 0) {
      applyVersion(local)
      return
    }
    cleanupProbe()
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.cssText =
      'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0;left:-9999px;top:-9999px;'
    iframe.src = `/cxg-probe.html?t=${Date.now()}`
    probeFrameRef.current = iframe
    document.body.appendChild(iframe)
  }, [applyVersion, cleanupProbe])

  const startWatching = useCallback(() => {
    watchingRef.current = true
    watchUntilRef.current = Date.now() + 120_000
    setWatching(true)
  }, [])

  useEffect(() => {
    const checkLocal = () => {
      const v = readBridgeVersion()
      if (v) applyVersion(v)
    }
    checkLocal()

    const onReady = () => checkLocal()
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return
      const data = ev.data as { type?: unknown; version?: unknown } | null
      if (data?.type === 'feiyue:cxg-bridge-ready' && typeof data.version === 'string') {
        applyVersion(data.version)
      }
    }

    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('feiyue-cxg-bridge')
        bc.onmessage = (ev: MessageEvent) => {
          const data = ev.data as { type?: unknown; version?: unknown } | null
          if (data?.type === 'feiyue:cxg-bridge-ready' && typeof data.version === 'string') {
            applyVersion(data.version)
          }
        }
      } catch {
        bc = null
      }
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return
      checkLocal()
      const cur = readBridgeVersion()
      if (watchingRef.current || !cur || compareSemver(cur, CXG_SCRIPT_VERSION) < 0) {
        probeOnce()
      }
    }

    window.addEventListener('feiyue:cxg-bridge-ready', onReady)
    window.addEventListener('message', onMessage)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)

    const initialTimer = window.setTimeout(() => {
      if (!readBridgeVersion()) probeOnce()
    }, 800)

    const pollTimer = window.setInterval(() => {
      if (!watchingRef.current) return
      if (Date.now() > watchUntilRef.current) {
        watchingRef.current = false
        setWatching(false)
        cleanupProbe()
        return
      }
      if (document.visibilityState !== 'hidden') {
        probeOnce()
      }
    }, 1800)

    return () => {
      window.removeEventListener('feiyue:cxg-bridge-ready', onReady)
      window.removeEventListener('message', onMessage)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      window.clearTimeout(initialTimer)
      window.clearInterval(pollTimer)
      bc?.close()
      cleanupProbe()
    }
  }, [applyVersion, cleanupProbe, probeOnce])

  return { version, isOutdated, watching, startWatching, probeOnce }
}
