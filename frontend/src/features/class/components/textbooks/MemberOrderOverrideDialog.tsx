import { useMemo, useState, type FormEvent } from 'react'
import { Lock } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { MemberOrder, OrderMode, TextbookBook } from '@/api/schemas/textbook'
import { usePutMemberOrder } from '../../hooks/useTextbooks'
import { ORDER_MODE_LABELS } from './helpers'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaignId: string
  member: MemberOrder
  books: TextbookBook[]
}

const MODES: readonly OrderMode[] = ['all', 'partial', 'none']

export function MemberOrderOverrideDialog({
  open,
  onOpenChange,
  campaignId,
  member,
  books,
}: Props) {
  const mut = usePutMemberOrder(campaignId)
  const mandatoryIds = useMemo(() => new Set(books.filter((b) => b.mandatory).map((b) => b.id)), [books])

  const [mode, setMode] = useState<OrderMode>(member.mode ?? 'all')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const base = new Set(member.bookIds)
    for (const id of mandatoryIds) base.add(id)
    return base
  })
  const [note, setNote] = useState(member.studentNote)

  function effectiveChecked(bookId: string): boolean {
    if (mandatoryIds.has(bookId)) return true
    if (mode === 'all') return true
    if (mode === 'none') return false
    return selectedIds.has(bookId)
  }

  function toggleBook(bookId: string) {
    if (mandatoryIds.has(bookId)) return
    if (mode !== 'partial') setMode('partial')
    setSelectedIds((prev) => {
      const next = new Set(mode === 'all' ? books.map((b) => b.id) : mode === 'none' ? mandatoryIds : prev)
      if (next.has(bookId)) next.delete(bookId)
      else next.add(bookId)
      return next
    })
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mut.isPending) return
    const finalIds = books.filter((b) => effectiveChecked(b.id)).map((b) => b.id)
    try {
      await mut.mutateAsync({
        sid: member.sid,
        body: {
          mode,
          bookIds: finalIds,
          studentNote: note.trim(),
        },
      })
      onOpenChange(false)
    } catch {
      // toast handled by mutation
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !mut.isPending && onOpenChange(v)}>
      <DialogContent className="tb-dialog tb-dialog-wide" aria-describedby={undefined}>
        <DialogTitle>
          代为修改选书 · {member.name}
          <span className="tb-title-sid">{member.sid}</span>
        </DialogTitle>

        <form className="tb-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="tb-mode-group tb-mode-group-compact" role="radiogroup" aria-label="选书模式">
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                className={`tb-mode-card ${mode === m ? 'is-active' : ''}`}
                onClick={() => setMode(m)}
              >
                <strong>{ORDER_MODE_LABELS[m]}</strong>
              </button>
            ))}
          </div>

          <div className="tb-override-list">
            {books.map((b) => {
              const checked = effectiveChecked(b.id)
              const locked = b.mandatory
              return (
                <label
                  key={b.id}
                  className={`tb-override-row ${checked ? 'is-checked' : ''} ${locked ? 'is-locked' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={() => toggleBook(b.id)}
                  />
                  <span className="tb-override-book">
                    <strong>{b.title}</strong>
                    <small>{b.courseName}</small>
                  </span>
                  {locked && (
                    <span className="tb-tag tb-tag-amber">
                      <Lock size={11} aria-hidden />
                      必选
                    </span>
                  )}
                </label>
              )
            })}
          </div>

          <label>
            备注说明
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={255}
              placeholder="例如：班委代登记 / 补订"
            />
          </label>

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
              {mut.isPending ? '保存中…' : '保存选书'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
