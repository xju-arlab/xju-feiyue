import { ApiError, getApiBase, isMockMode, request } from '../client'
import { classAuthHeaders, triggerBlobDownload } from './classes'
import { NoContentSchema } from '../schemas/material'
import {
  TextbookCampaignDetailSchema,
  TextbookCampaignListSchema,
  type BatchBookPricesIn,
  type PaymentVerifyIn,
  type PickupUpdateIn,
  type StudentOrderUpsertIn,
  type TextbookBookCreateIn,
  type TextbookBookUpdateIn,
  type TextbookCampaignCreateIn,
  type TextbookCampaignDetail,
  type TextbookCampaignList,
  type TextbookCampaignUpdateIn,
  type TextbookExportKind,
} from '../schemas/textbook'

const BASE = '/classes/me/textbooks'

export function listTextbookCampaigns(): Promise<TextbookCampaignList> {
  return request({
    method: 'GET',
    path: BASE,
    schema: TextbookCampaignListSchema,
    headers: classAuthHeaders(),
  })
}

export function createTextbookCampaign(
  body: TextbookCampaignCreateIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'POST',
    path: BASE,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function getTextbookCampaign(campaignId: string): Promise<TextbookCampaignDetail> {
  return request({
    method: 'GET',
    path: `${BASE}/${encodeURIComponent(campaignId)}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
  })
}

export function updateTextbookCampaign(
  campaignId: string,
  body: TextbookCampaignUpdateIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PATCH',
    path: `${BASE}/${encodeURIComponent(campaignId)}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function deleteTextbookCampaign(campaignId: string): Promise<null> {
  return request({
    method: 'DELETE',
    path: `${BASE}/${encodeURIComponent(campaignId)}`,
    schema: NoContentSchema,
    headers: classAuthHeaders(),
  })
}

export function addTextbookBook(
  campaignId: string,
  body: TextbookBookCreateIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'POST',
    path: `${BASE}/${encodeURIComponent(campaignId)}/books`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function updateTextbookBook(
  campaignId: string,
  bookId: string,
  body: TextbookBookUpdateIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PATCH',
    path: `${BASE}/${encodeURIComponent(campaignId)}/books/${encodeURIComponent(bookId)}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function batchUpdateTextbookPrices(
  campaignId: string,
  body: BatchBookPricesIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'POST',
    path: `${BASE}/${encodeURIComponent(campaignId)}/books/batch-prices`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function deleteTextbookBook(
  campaignId: string,
  bookId: string,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'DELETE',
    path: `${BASE}/${encodeURIComponent(campaignId)}/books/${encodeURIComponent(bookId)}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
  })
}

export function uploadBookActualCover(
  campaignId: string,
  bookId: string,
  file: File,
): Promise<TextbookCampaignDetail> {
  const form = new FormData()
  form.append('file', file)
  return request({
    method: 'POST',
    path: `${BASE}/${encodeURIComponent(campaignId)}/books/${encodeURIComponent(bookId)}/actual-cover`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body: form,
  })
}

export function uploadCampaignQr(
  campaignId: string,
  channel: 'wechat' | 'alipay',
  file: File,
): Promise<TextbookCampaignDetail> {
  const form = new FormData()
  form.append('file', file)
  return request({
    method: 'POST',
    path: `${BASE}/${encodeURIComponent(campaignId)}/qr/${channel}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body: form,
  })
}

export function putMyTextbookOrder(
  campaignId: string,
  body: StudentOrderUpsertIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PUT',
    path: `${BASE}/${encodeURIComponent(campaignId)}/my-order`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function putMemberTextbookOrder(
  campaignId: string,
  sid: string,
  body: StudentOrderUpsertIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PUT',
    path: `${BASE}/${encodeURIComponent(campaignId)}/orders/${encodeURIComponent(sid)}`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function submitMyTextbookPayment(
  campaignId: string,
  paymentRef: string,
  file: File | null,
): Promise<TextbookCampaignDetail> {
  const form = new FormData()
  form.append('payment_ref', paymentRef)
  if (file) {
    form.append('file', file)
  }
  return request({
    method: 'POST',
    path: `${BASE}/${encodeURIComponent(campaignId)}/my-payment`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body: form,
  })
}

export function verifyMemberPayment(
  campaignId: string,
  sid: string,
  body: PaymentVerifyIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PATCH',
    path: `${BASE}/${encodeURIComponent(campaignId)}/orders/${encodeURIComponent(sid)}/payment`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

export function updateMemberPickup(
  campaignId: string,
  sid: string,
  body: PickupUpdateIn,
): Promise<TextbookCampaignDetail> {
  return request({
    method: 'PATCH',
    path: `${BASE}/${encodeURIComponent(campaignId)}/orders/${encodeURIComponent(sid)}/pickup`,
    schema: TextbookCampaignDetailSchema,
    headers: classAuthHeaders(),
    body,
  })
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1])
    } catch {
      /* fallback */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1] ?? fallback
}

const EXPORT_FALLBACK_NAMES: Record<TextbookExportKind, string> = {
  selection: '选书签字确认表.csv',
  payment: '收款对账表.csv',
  pickup: '发书核对表.csv',
}

export async function exportTextbookCsv(
  campaignId: string,
  kind: TextbookExportKind,
): Promise<void> {
  if (isMockMode()) {
    throw new Error('演示环境没有真实后端数据，请连接后端后导出')
  }
  const path = `${BASE}/${encodeURIComponent(campaignId)}/export?kind=${kind}`
  const url = new URL(`${getApiBase()}${path}`, window.location.origin)
  const res = await fetch(url, { headers: classAuthHeaders() })
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { detail?: unknown } | null
      if (body && typeof body.detail === 'string' && body.detail.length > 0) {
        message = body.detail
      }
    } catch {
      /* keep fallback */
    }
    throw new ApiError(message, res.status, path)
  }
  const blob = await res.blob()
  const filename = filenameFromDisposition(
    res.headers.get('Content-Disposition'),
    EXPORT_FALLBACK_NAMES[kind],
  )
  triggerBlobDownload(blob, filename)
}
