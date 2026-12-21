import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  FileText,
  Info,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react'

import type {
  OrderMode,
  TextbookBook,
  TextbookCampaignDetail,
} from '@/api/schemas/textbook'
import { useDeleteBook, usePutMyOrder } from '../../hooks/useTextbooks'
import { BookCoverThumb } from './BookCoverThumb'
import {
  copyText,
  formatDateTime,
  formatDiscountLabel,
  formatYuan,
  ORDER_MODE_LABELS,
} from './helpers'
import type { LightboxImage } from './ImageLightbox'

type Props = {
  campaign: TextbookCampaignDetail
  onPreview: (img: LightboxImage) => void
  onEditBook?: ((book: TextbookBook) => void) | undefined
}

const MODES: readonly { value: OrderMode; label: string; desc: string }[] = [
  { value: 'all', label: '全部订', desc: '本批次所有教材全部订购' },
  { value: 'partial', label: '部分订', desc: '按需单独勾选需要的教材' },
  { value: 'none', label: '全部不订', desc: '已有旧书或自购，不参加统一订购' },
]

export function SelectionPanel({ campaign, onPreview, onEditBook }: Props) {
  const { myOrder, books, isLockedForStudent, canManage } = campaign
  const putOrder = usePutMyOrder(campaign.id)
  const deleteBookMut = useDeleteBook(campaign.id)

  const mandatoryIds = useMemo(
    () => new Set(books.filter((b) => b.mandatory).map((b) => b.id)),
    [books],
  )

  const [mode, setMode] = useState<OrderMode>(() => myOrder.mode ?? 'all')
  const [partialIds, setPartialIds] = useState<Set<string>>(() => {
    const init = new Set(myOrder.bookIds)
    for (const id of mandatoryIds) init.add(id)
    return init
  })
  const [studentNote, setStudentNote] = useState(myOrder.studentNote)

  // Sync draft state when switching campaign or after server update
  useEffect(() => {
    setMode(myOrder.mode ?? 'all')
    const next = new Set(myOrder.bookIds)
    for (const id of mandatoryIds) next.add(id)
    setPartialIds(next)
    setStudentNote(myOrder.studentNote)
  }, [campaign.id, myOrder.submittedAt, myOrder.mode, myOrder.studentNote, myOrder.bookIds, mandatoryIds])

  function isBookChecked(bookId: string): boolean {
    if (mandatoryIds.has(bookId)) return true
    if (mode === 'all') return true
    if (mode === 'none') return false
    return partialIds.has(bookId)
  }

  function handleSelectMode(nextMode: OrderMode) {
    if (isLockedForStudent) return
    if (nextMode === 'partial' && mode === 'all' && !myOrder.responded) {
      setPartialIds(new Set(books.map((b) => b.id)))
    }
    setMode(nextMode)
  }

  function handleToggleBook(bookId: string) {
    if (isLockedForStudent || mandatoryIds.has(bookId)) return
    const currentSet =
      mode === 'all'
        ? new Set(books.map((b) => b.id))
        : mode === 'none'
          ? new Set(mandatoryIds)
          : new Set(partialIds)
    if (currentSet.has(bookId)) {
      currentSet.delete(bookId)
    } else {
      currentSet.add(bookId)
    }
    for (const id of mandatoryIds) currentSet.add(id)
    setPartialIds(currentSet)
    if (mode !== 'partial') {
      setMode('partial')
    }
  }

  const chosenBooks = useMemo(
    () => books.filter((b) => isBookChecked(b.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [books, mode, partialIds, mandatoryIds],
  )

  const summary = useMemo(() => {
    let estTotal = 0
    let hasUnpriced = false
    let allHaveFinal = chosenBooks.length > 0
    let finalTotal = 0
    for (const b of chosenBooks) {
      if (b.estimatedPrice > 0) {
        estTotal += b.estimatedPrice * b.discountRate
      } else {
        hasUnpriced = true
      }
      if (b.finalPrice === null) {
        allHaveFinal = false
      } else {
        finalTotal += b.finalPrice
      }
    }
    return {
      count: chosenBooks.length,
      estTotal,
      hasUnpriced,
      allHaveFinal,
      finalTotal,
    }
  }, [chosenBooks])

  async function handleSubmitOrder() {
    if (isLockedForStudent || putOrder.isPending) return
    await putOrder.mutateAsync({
      mode,
      bookIds: chosenBooks.map((b) => b.id),
      studentNote: studentNote.trim(),
    })
  }

  return (
    <div className="tb-stack">
      {/* Top Disclaimer & Deadlines */}
      <div className="tb-callout tb-callout-info" role="note">
        <Info size={16} className="tb-callout-icon" aria-hidden />
        <div className="tb-callout-body">
          <p className="tb-callout-main">
            选书阶段展示的价格均为<strong>预估参考价</strong>
            ，最终结算金额以实际到书发书单价为准；征订截止锁单后原则上不可退换，请核对已有旧书后再确认提交。
          </p>
          {campaign.discountNote && <p className="tb-callout-sub">{campaign.discountNote}</p>}
          {campaign.notice && <p className="tb-callout-notice">{campaign.notice}</p>}
          {(campaign.deadlineAt || campaign.platformDeadlineAt) && (
            <div className="tb-deadline-row">
              {campaign.deadlineAt && (
                <span className="tb-deadline-chip">
                  <CalendarClock size={13} aria-hidden />
                  班内截止：{formatDateTime(campaign.deadlineAt)}
                </span>
              )}
              {campaign.platformDeadlineAt && (
                <span className="tb-deadline-chip">
                  <CalendarClock size={13} aria-hidden />
                  平台截止：{formatDateTime(campaign.platformDeadlineAt)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lock Banner */}
      {isLockedForStudent && (
        <div className="tb-callout tb-callout-amber" role="status">
          <Lock size={15} className="tb-callout-icon" aria-hidden />
          <div className="tb-callout-body">
            当前征订已锁单或已超过截止时间，无法自助修改选书。如需微调，请联系班委代为处理。
          </div>
        </div>
      )}

      {/* 3 Selection Modes ONLY: all / partial / none */}
      <section className="tb-card tb-mode-section" aria-label="选书方式">
        <div className="tb-mode-header">
          <div>
            <h2 className="tb-section-title">选择你的订购方式</h2>
            <p className="tb-section-sub">
              {myOrder.responded
                ? `已表态（${ORDER_MODE_LABELS[myOrder.mode ?? 'all']} · 共 ${myOrder.bookIds.length} 本）${
                    myOrder.submittedAt ? ` · 更新于 ${formatDateTime(myOrder.submittedAt)}` : ''
                  }`
                : '尚未表态，请选择以下任一方式后点击底部保存'}
            </p>
          </div>
          {mandatoryIds.size > 0 && mode === 'none' && (
            <span className="tb-tag tb-tag-amber">
              含 {mandatoryIds.size} 本统一必订教材将自动保留
            </span>
          )}
        </div>

        <div className="tb-mode-group" role="radiogroup" aria-label="选书模式">
          {MODES.map((opt) => {
            const active = mode === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={isLockedForStudent}
                className={`tb-mode-card ${active ? 'is-active' : ''}`}
                onClick={() => handleSelectMode(opt.value)}
              >
                <span className="tb-mode-top">
                  <strong>{opt.label}</strong>
                  <span className="tb-mode-dot" aria-hidden>
                    {active && <Check size={12} strokeWidth={2.5} />}
                  </span>
                </span>
                <small>{opt.desc}</small>
              </button>
            )
          })}
        </div>
      </section>

      {/* Book List */}
      {books.length === 0 ? (
        <div className="tb-card tb-empty-box">
          <p>当前征订批次还没有教材书目。</p>
          {canManage && (
            <p className="tb-muted">
              班委可在「班委管理」中手动添加教材，或使用畅想谷同步脚本一键导入书单。
            </p>
          )}
        </div>
      ) : (
        <div className="tb-book-list">
          {books.map((book) => {
            const checked = isBookChecked(book.id)
            const isRequiredCourse = book.courseType.includes('必')
            const noDiscount = book.discountRate >= 0.999
            const checkboxDisabled = isLockedForStudent || book.mandatory

            return (
              <article
                key={book.id}
                className={`tb-card tb-book-card ${checked ? 'is-selected' : 'is-unselected'}`}
              >
                <div className="tb-book-check-col">
                  <input
                    type="checkbox"
                    className="tb-checkbox"
                    checked={checked}
                    disabled={checkboxDisabled}
                    onChange={() => handleToggleBook(book.id)}
                    aria-label={`选择教材 ${book.title}`}
                  />
                </div>

                <BookCoverThumb book={book} size="md" onPreview={onPreview} />

                <div className="tb-book-body">
                  <div className="tb-book-course-row">
                    <span className="tb-course-name">{book.courseName}</span>
                    <span
                      className={`tb-tag ${isRequiredCourse ? 'tb-tag-amber' : 'tb-tag-blue'}`}
                    >
                      {book.courseType || '必修'}
                    </span>
                    {book.mandatory && (
                      <span className="tb-tag tb-tag-red">
                        <Lock size={11} aria-hidden />
                        必选·统一订购
                      </span>
                    )}
                    {book.teacher && <span className="tb-book-teacher">任课：{book.teacher}</span>}
                  </div>

                  <h3 className="tb-book-title">
                    {book.title}
                    {book.edition && <span className="tb-book-edition">{book.edition}</span>}
                  </h3>

                  <div className="tb-book-meta">
                    {book.author && <span>作者：{book.author}</span>}
                    {book.publisher && <span>出版社：{book.publisher}</span>}
                    {book.isbn && (
                      <button
                        type="button"
                        className="tb-isbn-btn tb-mono"
                        onClick={() => void copyText(book.isbn, `已复制 ISBN：${book.isbn}`)}
                        title="点击复制 ISBN"
                      >
                        ISBN {book.isbn}
                        <Copy size={11} aria-hidden />
                      </button>
                    )}
                    {book.samplePdfUrl && (
                      <a
                        href={book.samplePdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tb-sample-link"
                      >
                        <FileText size={12} aria-hidden />
                        查看样章 PDF
                      </a>
                    )}
                  </div>

                  {book.editionChangeNote && (
                    <div className="tb-book-edition-note">
                      <AlertTriangle size={13} aria-hidden />
                      <span>{book.editionChangeNote}</span>
                    </div>
                  )}
                </div>

                <div className="tb-book-price-col">
                  {book.finalPrice !== null ? (
                    <div className="tb-price-box">
                      <span className="tb-price-label tb-text-green">实结单价</span>
                      <strong className="tb-price-main tb-text-green tb-mono">
                        {formatYuan(book.finalPrice)}
                      </strong>
                      {book.estimatedPrice > 0 && (
                        <span className="tb-price-sub tb-mono">
                          原估 {formatYuan(book.estimatedPrice)}
                        </span>
                      )}
                    </div>
                  ) : book.estimatedPrice === 0 ? (
                    <div className="tb-price-box">
                      <span className="tb-tag tb-tag-amber">暂未定价（非免费）</span>
                      <span className="tb-price-sub">发书后按实价结算</span>
                    </div>
                  ) : (
                    <div className="tb-price-box">
                      <span className="tb-price-sub tb-mono">
                        估定价 {formatYuan(book.estimatedPrice)}
                      </span>
                      <strong className="tb-price-main tb-mono">
                        {formatYuan(book.estimatedDiscountedPrice)}
                      </strong>
                      <span className={`tb-tag ${noDiscount ? 'tb-tag-muted' : 'tb-tag-green'}`}>
                        {noDiscount ? '无折扣' : `约 ${formatDiscountLabel(book.discountRate)}`}
                      </span>
                    </div>
                  )}

                  {canManage && (
                    <div className="tb-book-manage-mini">
                      <span className="tb-mono tb-muted">已订 {book.selectedCount} 人</span>
                      {onEditBook && (
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="编辑教材"
                          aria-label={`编辑 ${book.title}`}
                          onClick={() => onEditBook(book)}
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="tb-icon-btn tb-icon-btn-danger"
                        title="删除教材"
                        aria-label={`删除 ${book.title}`}
                        disabled={deleteBookMut.isPending}
                        onClick={() => {
                          if (window.confirm(`确认删除教材《${book.title}》吗？`)) {
                            deleteBookMut.mutate(book.id)
                          }
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Bottom Sticky Summary & Submit */}
      {books.length > 0 && (
        <div className="tb-card tb-submit-bar">
          <div className="tb-submit-summary">
            <div className="tb-submit-counts">
              <span>
                当前已选 <strong className="tb-mono">{summary.count}</strong> / {books.length} 本
              </span>
              <span className="tb-dot-sep">·</span>
              {summary.count === 0 ? (
                <span className="tb-muted">无需缴费</span>
              ) : summary.allHaveFinal ? (
                <span>
                  实结应付{' '}
                  <strong className="tb-mono tb-text-green">
                    {formatYuan(summary.finalTotal)}
                  </strong>
                </span>
              ) : (
                <span>
                  预估折后参考{' '}
                  <strong className="tb-mono">{formatYuan(summary.estTotal)}</strong>
                  {summary.hasUnpriced && (
                    <span className="tb-text-amber">（另含暂未定价书目）</span>
                  )}
                </span>
              )}
            </div>

            <input
              type="text"
              className="tb-note-input"
              maxLength={255}
              disabled={isLockedForStudent}
              value={studentNote}
              onChange={(e) => setStudentNote(e.target.value)}
              placeholder="选填备注（如：某课已有旧书 / 转专业补订说明）"
              aria-label="选书备注"
            />
          </div>

          <button
            type="button"
            className="tb-btn tb-btn-primary tb-submit-btn"
            disabled={isLockedForStudent || putOrder.isPending}
            onClick={() => void handleSubmitOrder()}
          >
            {putOrder.isPending
              ? '保存中…'
              : myOrder.responded
                ? '更新我的选书'
                : '确认提交选书'}
          </button>
        </div>
      )}
    </div>
  )
}
