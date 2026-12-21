import { useState, type FormEvent } from 'react'
import { Sparkles } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { TextbookBook } from '@/api/schemas/textbook'
import { useBatchUpdatePrices } from '../../hooks/useTextbooks'
import { formatDiscountLabel, formatYuan } from './helpers'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaignId: string
  books: TextbookBook[]
}

type DraftRow = {
  finalPrice: string
  discountRate: string
  editionChangeNote: string
}

export function BatchPricesDialog({ open, onOpenChange, campaignId, books }: Props) {
  const mut = useBatchUpdatePrices(campaignId)
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>(() => {
    const init: Record<string, DraftRow> = {}
    for (const b of books) {
      init[b.id] = {
        finalPrice: b.finalPrice !== null ? String(b.finalPrice) : '',
        discountRate: String(b.discountRate),
        editionChangeNote: b.editionChangeNote,
      }
    }
    return init
  })
  const [error, setError] = useState('')

  function updateField(bookId: string, field: keyof DraftRow, value: string) {
    setDrafts((prev) => {
      const cur = prev[bookId] ?? { finalPrice: '', discountRate: '0.78', editionChangeNote: '' }
      return { ...prev, [bookId]: { ...cur, [field]: value } }
    })
  }

  function fillFromEstimated() {
    setDrafts((prev) => {
      const next = { ...prev }
      for (const b of books) {
        const cur = next[b.id] ?? {
          finalPrice: '',
          discountRate: String(b.discountRate),
          editionChangeNote: b.editionChangeNote,
        }
        if (cur.finalPrice.trim() === '' && b.estimatedDiscountedPrice !== null) {
          next[b.id] = { ...cur, finalPrice: b.estimatedDiscountedPrice.toFixed(2) }
        }
      }
      return next
    })
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mut.isPending || books.length === 0) return

    const items = []
    for (const b of books) {
      const row = drafts[b.id]
      if (!row) continue
      const fpStr = row.finalPrice.trim()
      let fp: number | null = null
      if (fpStr !== '') {
        const n = Number(fpStr)
        if (!Number.isFinite(n) || n < 0) {
          setError(`《${b.title}》的最终单价无效`)
          return
        }
        fp = n
      }
      const dr = Number(row.discountRate)
      if (!Number.isFinite(dr) || dr <= 0 || dr > 1) {
        setError(`《${b.title}》的折扣率须在 (0, 1] 之间`)
        return
      }
      items.push({
        bookId: b.id,
        finalPrice: fp,
        discountRate: dr,
        editionChangeNote: row.editionChangeNote.trim(),
      })
    }

    setError('')
    try {
      await mut.mutateAsync({ items })
      onOpenChange(false)
    } catch {
      // handled by toast
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !mut.isPending && onOpenChange(v)}>
      <DialogContent className="tb-dialog tb-dialog-xl" aria-describedby={undefined}>
        <div className="tb-dialog-head-row">
          <DialogTitle>批量录入最终结算单价</DialogTitle>
          <button
            type="button"
            className="tb-btn tb-btn-sm"
            onClick={fillFromEstimated}
            title="将留空的最终单价填充为预估折后价"
          >
            <Sparkles size={13} aria-hidden />
            空项按预估折后价填充
          </button>
        </div>

        <p className="tb-dialog-desc">
          录入各书实付结算单价后，系统会自动计算每位同学的精确应付总额与全班应收合计。留空表示该书暂未核价。
        </p>

        <form className="tb-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="tb-table-scroll">
            <table className="tb-table tb-batch-price-table">
              <thead>
                <tr>
                  <th>课程 / 教材</th>
                  <th>实订</th>
                  <th>估定价 / 预估折后</th>
                  <th>折扣率</th>
                  <th>最终结算单价 (元)</th>
                  <th>换版 / 到书备注</th>
                </tr>
              </thead>
              <tbody>
                {books.map((b) => {
                  const row = drafts[b.id] ?? {
                    finalPrice: '',
                    discountRate: String(b.discountRate),
                    editionChangeNote: b.editionChangeNote,
                  }
                  return (
                    <tr key={b.id}>
                      <td>
                        <div className="tb-cell-title">{b.title}</div>
                        <div className="tb-cell-sub">{b.courseName}</div>
                      </td>
                      <td className="tb-mono">{b.selectedCount}</td>
                      <td className="tb-mono">
                        {b.estimatedPrice > 0 ? (
                          <div>
                            <div>{formatYuan(b.estimatedPrice)}</div>
                            <div className="tb-cell-sub">
                              折后 {formatYuan(b.estimatedDiscountedPrice)} ·{' '}
                              {formatDiscountLabel(b.discountRate)}
                            </div>
                          </div>
                        ) : (
                          <span className="tb-text-amber">暂未定价</span>
                        )}
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="1"
                          className="tb-inline-input tb-w-20"
                          value={row.discountRate}
                          onChange={(e) => updateField(b.id, 'discountRate', e.target.value)}
                          aria-label={`${b.title} 折扣率`}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="待核价"
                          className="tb-inline-input tb-w-28 tb-mono"
                          value={row.finalPrice}
                          onChange={(e) => updateField(b.id, 'finalPrice', e.target.value)}
                          aria-label={`${b.title} 最终单价`}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          maxLength={255}
                          placeholder="选填换版说明"
                          className="tb-inline-input tb-w-44"
                          value={row.editionChangeNote}
                          onChange={(e) => updateField(b.id, 'editionChangeNote', e.target.value)}
                          aria-label={`${b.title} 换版备注`}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {error && (
            <p className="tb-error-text" role="alert">
              {error}
            </p>
          )}

          <div className="tb-form-footer">
            <button
              type="button"
              className="tb-btn"
              disabled={mut.isPending}
              onClick={() => onOpenChange(false)}
            >
              取消
            </button>
            <button type="submit" className="tb-btn tb-btn-primary" disabled={mut.isPending}>
              {mut.isPending ? '保存中…' : '保存全部单价'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
