import { getApiBase } from '@/api/client'
import type { SelectionSnapshot } from '../types'

/** 后端中转端点（挂在已被代理的 /notes 下）。 */
const STASH_PATH = '/notes/transcript-stash'
const TOKEN_KEY = 'labnotes.auth.token'

export type StashedTranscriptBundle = {
  file: File
  selection: SelectionSnapshot | null
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i)
  }
  return bytes
}

function normalizeSelection(raw: unknown): SelectionSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.courses)) return null
  return {
    currentSemester:
      typeof obj.currentSemester === 'string' ? obj.currentSemester : '',
    nj: typeof obj.nj === 'string' ? obj.nj : '',
    zydm: typeof obj.zydm === 'string' ? obj.zydm : '',
    zymc: typeof obj.zymc === 'string' ? obj.zymc : '',
    courses: obj.courses.filter(
      (c): c is SelectionSnapshot['courses'][number] =>
        Boolean(c && typeof c === 'object' && typeof (c as Record<string, unknown>).course === 'string'),
    ),
  }
}

/**
 * 取回后端暂存的成绩单 PDF（及可选的选课结果快照）；仅本人可取、取后即删；无暂存件返回 null。
 * 优先请求 `?format=bundle`（JSON 含 pdf_base64 + selection），同时兼容旧版后端直接返回 `application/pdf`。
 */
export async function fetchStashedTranscript(): Promise<StashedTranscriptBundle | null> {
  const token = localStorage.getItem(TOKEN_KEY)
  const res = await fetch(`${getApiBase()}${STASH_PATH}?format=bundle`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  })
  if (res.status !== 200) return null

  const ct = res.headers.get('content-type') ?? ''
  if (ct.includes('application/json')) {
    const body = (await res.json()) as {
      pdf_base64?: string
      selection?: unknown
    }
    if (!body.pdf_base64) return null
    const bytes = base64ToBytes(body.pdf_base64)
    return {
      file: new File([bytes], '查看成绩.pdf', { type: 'application/pdf' }),
      selection: normalizeSelection(body.selection),
    }
  }

  const buf = await res.arrayBuffer()
  return {
    file: new File([buf], '查看成绩.pdf', { type: 'application/pdf' }),
    selection: null,
  }
}
