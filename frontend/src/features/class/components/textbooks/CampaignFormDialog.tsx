import { useState, type FormEvent } from 'react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { TextbookCampaignDetail } from '@/api/schemas/textbook'
import { useCreateCampaign, useUpdateCampaign } from '../../hooks/useTextbooks'
import { fromDatetimeLocalValue, toDatetimeLocalValue } from './helpers'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** If provided, edits existing campaign; otherwise creates a new one. */
  campaign?: TextbookCampaignDetail | undefined
  onCreated?: ((detail: TextbookCampaignDetail) => void) | undefined
}

const DEFAULT_DISCOUNT_NOTE =
  '除思政类及个别教材无折扣外，其余约 78 折；估定价仅供参考，最终以发书结算价为准。'

export function CampaignFormDialog({ open, onOpenChange, campaign, onCreated }: Props) {
  const isEdit = Boolean(campaign)
  const createMut = useCreateCampaign()
  const updateMut = useUpdateCampaign(campaign?.id ?? '')
  const busy = createMut.isPending || updateMut.isPending

  const [title, setTitle] = useState(campaign?.title ?? '')
  const [semester, setSemester] = useState(campaign?.semester ?? '')
  const [deadline, setDeadline] = useState(toDatetimeLocalValue(campaign?.deadlineAt))
  const [platformDeadline, setPlatformDeadline] = useState(
    toDatetimeLocalValue(campaign?.platformDeadlineAt),
  )
  const [discountNote, setDiscountNote] = useState(
    campaign?.discountNote ?? DEFAULT_DISCOUNT_NOTE,
  )
  const [notice, setNotice] = useState(campaign?.notice ?? '')
  const [paymentNote, setPaymentNote] = useState(campaign?.paymentNote ?? '')
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError('请填写征订批次标题')
      return
    }
    setError('')
    try {
      if (isEdit && campaign) {
        await updateMut.mutateAsync({
          title: trimmedTitle,
          semester: semester.trim(),
          deadlineAt: fromDatetimeLocalValue(deadline),
          platformDeadlineAt: fromDatetimeLocalValue(platformDeadline),
          discountNote: discountNote.trim(),
          notice: notice.trim(),
          paymentNote: paymentNote.trim(),
        })
        onOpenChange(false)
      } else {
        const created = await createMut.mutateAsync({
          title: trimmedTitle,
          semester: semester.trim(),
          deadlineAt: fromDatetimeLocalValue(deadline),
          platformDeadlineAt: fromDatetimeLocalValue(platformDeadline),
          discountNote: discountNote.trim() || null,
          notice: notice.trim(),
        })
        onCreated?.(created)
        onOpenChange(false)
      }
    } catch {
      // handled by mutation toast
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="tb-dialog" aria-describedby={undefined}>
        <DialogTitle>{isEdit ? '编辑征订批次设置' : '新建教材征订批次'}</DialogTitle>
        <form className="tb-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="tb-form-grid-2">
            <label>
              批次标题 *
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：2026年秋季学期教材征订"
                maxLength={160}
                required
              />
            </label>
            <label>
              学期标识
              <input
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                placeholder="如：2026-2027-1"
                maxLength={48}
              />
            </label>
          </div>

          <div className="tb-form-grid-2">
            <label>
              <span className="tb-label-row">
                班内选书截止 <small className="tb-muted">到点锁单</small>
              </span>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
            <label>
              <span className="tb-label-row">
                平台提交截止 <small className="tb-muted">展示提醒</small>
              </span>
              <input
                type="datetime-local"
                value={platformDeadline}
                onChange={(e) => setPlatformDeadline(e.target.value)}
              />
            </label>
          </div>

          <label>
            折扣与价格说明
            <input
              value={discountNote}
              onChange={(e) => setDiscountNote(e.target.value)}
              maxLength={255}
              placeholder="如：除思政类外约 78 折，最终以实际到书价为准"
            />
          </label>

          <label>
            <span className="tb-label-row">
              选书公告 <small className="tb-muted">选填</small>
            </span>
            <textarea
              rows={3}
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
              maxLength={4000}
              placeholder="例如：请核对已有旧书后再勾选；截止后统一提交畅想谷平台不可退订。"
            />
          </label>

          {isEdit && (
            <label>
              <span className="tb-label-row">
                收款说明 <small className="tb-muted">显示在缴费页</small>
              </span>
              <input
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                maxLength={255}
                placeholder="例如：转账时务必备注学号+姓名，收齐后统一交教材科"
              />
            </label>
          )}

          {error && (
            <p className="tb-error-text" role="alert">
              {error}
            </p>
          )}

          <div className="tb-form-footer">
            <button
              type="button"
              className="tb-btn"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              取消
            </button>
            <button type="submit" className="tb-btn tb-btn-primary" disabled={busy}>
              {busy ? '保存中…' : isEdit ? '保存设置' : '创建批次'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
