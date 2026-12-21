import { useMemo, useState, type FormEvent } from 'react'
import { Check, Lock } from 'lucide-react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { MemberOrder, OrderMode, TextbookBook } from '@/api/schemas/textbook'
import { usePutMemberOrder } from '../../hooks/useTextbooks'
import { formatYuan, ORDER_MODE_LABELS } from './helpers'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaignId: string
  member: MemberOrder
  books: TextbookBook[]
}

const MODES: readonly OrderMode[] = ['all', 'partial', 'none']

function isElectiveBook(b: Pick<TextbookBook, 'courseType' | 'courseName'>): boolean {
  return b.courseType.includes('选') || /选修|限选|任选/.test(b.courseName)
}

function cleanCourseName(name: string): string {
  return name.replace(/\s*[（(]\s*(必修|选修|限选|任选)\s*[)）]\s*$/u, '').trim() || name
}

export function MemberOrderOverrideDialog({
  open,
  onOpenChange,
  campaignId,
  member,
  books,
}: Props) {
  const mut = usePutMemberOrder(campaignId)
  const mandatoryIds = useMemo(
    () => new Set(books.filter((b) => b.mandatory).map((b) => b.id)),
    [books],
  )
  const requiredIds = useMemo(
    () => new Set(books.filter((b) => b.mandatory || !isElectiveBook(b)).map((b) => b.id)),
    [books],
  )
  const hasElectives = useMemo(() => books.some((b) => isElectiveBook(b)), [books])

  const [mode, setMode] = useState<OrderMode>(
    member.mode ?? (hasElectives ? 'partial' : 'all'),
  )
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const base = member.responded ? new Set(member.bookIds) : new Set(requiredIds)
    for (const id of mandatoryIds) base.add(id)
    return base
  })

  function effectiveChecked(bookId: string): boolean {
    if (mandatoryIds.has(bookId)) return true
    if (mode === 'all') return true
    if (mode === 'none') return false
    return selectedIds.has(bookId)
  }

  function handleSelectMode(nextMode: OrderMode) {
    if (nextMode === 'partial' && mode !== 'partial' && selectedIds.size === mandatoryIds.size) {
      setSelectedIds(new Set(requiredIds))
    }
    setMode(nextMode)
  }

  function toggleBook(bookId: string) {
    if (mandatoryIds.has(bookId)) return
    const next = new Set(
      mode === 'all' ? books.map((b) => b.id) : mode === 'none' ? mandatoryIds : selectedIds,
    )
    if (next.has(bookId)) next.delete(bookId)
    else next.add(bookId)
    for (const id of mandatoryIds) next.add(id)
    setSelectedIds(next)
    if (mode !== 'partial') setMode('partial')
  }

  const chosenCount = books.filter((b) => effectiveChecked(b.id)).length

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
          studentNote: member.studentNote,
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
        <DialogTitle className="tb-override-title">
          <span>代为修改选书 · {member.name}</span>
          <span className="tb-title-sid">{member.sid}</span>
        </DialogTitle>

        <form className="tb-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="tb-override-bar">
            <span className="tb-inline-meta">
              已选 <strong className="tb-mono">{chosenCount}</strong> / {books.length} 本
            </span>
            <div className="tb-mode-seg" role="radiogroup" aria-label="选书模式">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  className={`tb-mode-seg-btn ${mode === m ? 'is-active' : ''}`}
                  onClick={() => handleSelectMode(m)}
                >
                  {ORDER_MODE_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="tb-override-list">
            {books.map((b) => {
              const checked = effectiveChecked(b.id)
              const locked = b.mandatory
              const elective = isElectiveBook(b)
              const displayPrice =
                b.finalPrice !== null
                  ? formatYuan(b.finalPrice)
                  : b.estimatedPrice > 0
                    ? formatYuan(b.estimatedDiscountedPrice)
                    : '待定价'
              return (
                <div
                  key={b.id}
                  role="checkbox"
                  aria-checked={checked}
                  aria-disabled={locked || undefined}
                  tabIndex={locked ? -1 : 0}
                  className={`tb-override-row ${checked ? 'is-checked' : 'is-unchecked'} ${
                    locked ? 'is-locked' : ''
                  }`}
                  onClick={() => toggleBook(b.id)}
                  onKeyDown={(e) => {
                    if (locked) return
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault()
                      toggleBook(b.id)
                    }
                  }}
                >
                  <span
                    className={`tb-book-check-dot ${checked ? 'is-checked' : ''} ${
                      locked ? 'is-locked' : ''
                    }`}
                    aria-hidden
                  >
                    {locked ? (
                      <Lock size={10} strokeWidth={2.2} />
                    ) : checked ? (
                      <Check size={11} strokeWidth={2.8} />
                    ) : null}
                  </span>
                  <div className="tb-override-book">
                    <div className="tb-override-book-top">
                      <strong>{b.title}</strong>
                      <span className={`tb-tag ${elective ? 'tb-tag-blue' : 'tb-tag-amber'}`}>
                        {elective ? '选修' : '必修'}
                      </span>
                      {locked && (
                        <span className="tb-tag tb-tag-red">
                          <Lock size={10} aria-hidden />
                          必选
                        </span>
                      )}
                    </div>
                    <small>{cleanCourseName(b.courseName)}</small>
                  </div>
                  <span className="tb-override-price tb-mono">{displayPrice}</span>
                </div>
              )
            })}
          </div>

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
