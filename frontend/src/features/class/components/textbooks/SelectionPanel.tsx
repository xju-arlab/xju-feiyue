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
  onEditCampaign?: (() => void) | undefined
}

const MODES: readonly { value: OrderMode; label: string }[] = [
  { value: 'all', label: '全部订' },
  { value: 'partial', label: '部分订' },
  { value: 'none', label: '全部不订' },
]

function isElectiveBook(book: Pick<TextbookBook, 'courseType' | 'courseName'>): boolean {
  return book.courseType.includes('选') || /选修|限选|任选/.test(book.courseName)
}

function formatDdlCountdown(iso: string): { text: string; expired: boolean } {
  const diffMs = new Date(iso).getTime() - Date.now()
  if (!Number.isFinite(diffMs)) return { text: '', expired: false }
  if (diffMs <= 0) return { text: '已截止', expired: true }
  const mins = Math.floor(diffMs / 60_000)
  const days = Math.floor(mins / (60 * 24))
  const hours = Math.floor((mins % (60 * 24)) / 60)
  const remMins = mins % 60
  if (days > 0) return { text: `剩 ${days} 天 ${hours} 小时`, expired: false }
  if (hours > 0) return { text: `剩 ${hours} 小时 ${remMins} 分`, expired: false }
  return { text: `剩 ${Math.max(1, remMins)} 分钟`, expired: false }
}

function cleanCourseName(name: string): string {
  return name.replace(/\s*[（(]\s*(必修|选修|限选|任选)\s*[)）]\s*$/u, '').trim() || name
}

function formatEdition(edition: string): string {
  const trimmed = edition.trim()
  if (!trimmed) return ''
  return /^\d+$/.test(trimmed) ? `第${trimmed}版` : trimmed
}

export function SelectionPanel({ campaign, onPreview, onEditBook, onEditCampaign }: Props) {
  const { myOrder, books, isLockedForStudent, canManage } = campaign
  const putOrder = usePutMyOrder(campaign.id)
  const deleteBookMut = useDeleteBook(campaign.id)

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
    () => myOrder.mode ?? (hasElectives ? 'partial' : 'all'),
  )
  const [partialIds, setPartialIds] = useState<Set<string>>(() => {
    const init = myOrder.responded ? new Set(myOrder.bookIds) : new Set(requiredIds)
    for (const id of mandatoryIds) init.add(id)
    return init
  })

  // Sync draft state when switching campaign or after server update
  useEffect(() => {
    setMode(myOrder.mode ?? (hasElectives ? 'partial' : 'all'))
    const next = myOrder.responded ? new Set(myOrder.bookIds) : new Set(requiredIds)
    for (const id of mandatoryIds) next.add(id)
    setPartialIds(next)
  }, [
    campaign.id,
    myOrder.responded,
    myOrder.submittedAt,
    myOrder.mode,
    myOrder.bookIds,
    mandatoryIds,
    requiredIds,
    hasElectives,
  ])

  function isBookChecked(bookId: string): boolean {
    if (mandatoryIds.has(bookId)) return true
    if (mode === 'all') return true
    if (mode === 'none') return false
    return partialIds.has(bookId)
  }

  function handleSelectMode(nextMode: OrderMode) {
    if (isLockedForStudent) return
    if (nextMode === 'all' && hasElectives) return
    if (nextMode === 'partial' && mode !== 'partial' && partialIds.size === mandatoryIds.size) {
      setPartialIds(new Set(requiredIds))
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
      studentNote: '',
    })
  }

  const ddlInfo = campaign.deadlineAt ? formatDdlCountdown(campaign.deadlineAt) : null

  return (
    <div className="tb-selection-wrap">
      {/* Quiet Single-line Notice (left) + DDL Badge right above Mode Segmented Control (right) */}
      <div className="tb-quiet-bar" role="note">
        <div className="tb-quiet-note">
          <Info size={13} className="tb-quiet-note-icon" aria-hidden />
          <span>价格仅供参考（除思政外约 78 折），以发书实际结算为准；截止后原则上不可退换。</span>
        </div>

        <div className="tb-ddl-slot">
          {campaign.deadlineAt ? (
            <span
              className={`tb-ddl-badge tb-mono ${ddlInfo?.expired ? 'is-expired' : ''}`}
              title={
                campaign.platformDeadlineAt
                  ? `畅想谷平台截止：${formatDateTime(campaign.platformDeadlineAt)}`
                  : undefined
              }
            >
              <CalendarClock size={12} aria-hidden />
              <span>截止 {formatDateTime(campaign.deadlineAt)}</span>
              {ddlInfo?.text && <span className="tb-ddl-countdown">· {ddlInfo.text}</span>}
            </span>
          ) : campaign.platformDeadlineAt ? (
            <span className="tb-ddl-badge tb-mono">
              <CalendarClock size={12} aria-hidden />
              <span>平台截止 {formatDateTime(campaign.platformDeadlineAt)}</span>
            </span>
          ) : canManage && onEditCampaign ? (
            <button type="button" className="tb-ddl-set-btn" onClick={onEditCampaign}>
              <CalendarClock size={12} aria-hidden />
              设置截止 DDL
            </button>
          ) : null}
        </div>
      </div>

      {campaign.notice && <p className="tb-quiet-extra-notice">{campaign.notice}</p>}

      {/* Lock Banner */}
      {isLockedForStudent && (
        <div className="tb-callout tb-callout-amber" role="status">
          <Lock size={14} className="tb-callout-icon" aria-hidden />
          <div className="tb-callout-body">当前已锁单，如需修改请联系班委。</div>
        </div>
      )}

      {/* Flat Notion Mode Toolbar */}
      <div className="tb-mode-bar" aria-label="选书方式">
        <div className="tb-mode-bar-left">
          <span className="tb-mode-bar-title">订购方式</span>
          {myOrder.responded ? (
            <span className="tb-tag tb-tag-green">
              {ORDER_MODE_LABELS[myOrder.mode ?? 'partial']} · {myOrder.bookIds.length} 本
            </span>
          ) : (
            <span className="tb-tag tb-tag-muted">未填报</span>
          )}
          {hasElectives && <span className="tb-tag tb-tag-subtle">含选修 · 禁用全订</span>}
          {mandatoryIds.size > 0 && mode === 'none' && (
            <span className="tb-tag tb-tag-amber">含 {mandatoryIds.size} 本统一必订</span>
          )}
        </div>

        <div className="tb-mode-seg" role="radiogroup" aria-label="选书模式">
          {MODES.map((opt) => {
            const active = mode === opt.value
            const disabled = isLockedForStudent || (opt.value === 'all' && hasElectives)
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                title={
                  opt.value === 'all' && hasElectives
                    ? '本批次含选修教材，已禁用「全部订」以防误买'
                    : undefined
                }
                className={`tb-mode-seg-btn ${active ? 'is-active' : ''}`}
                onClick={() => handleSelectMode(opt.value)}
              >
                <span>{opt.label}</span>
              </button>
            )
          })}
        </div>
      </div>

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
            const isElective = isElectiveBook(book)
            const noDiscount = book.discountRate >= 0.999
            const cardDisabled = isLockedForStudent || book.mandatory
            const displayCourse = cleanCourseName(book.courseName)
            const displayEdition = formatEdition(book.edition)
            const pubParts = [book.author, book.publisher].filter(Boolean)

            return (
              <article
                key={book.id}
                role="checkbox"
                aria-checked={checked}
                aria-disabled={cardDisabled || undefined}
                tabIndex={cardDisabled ? -1 : 0}
                className={`tb-book-card ${checked ? 'is-selected' : 'is-unselected'} ${
                  cardDisabled ? 'is-disabled' : ''
                }`}
                onClick={() => {
                  if (!cardDisabled) handleToggleBook(book.id)
                }}
                onKeyDown={(e) => {
                  if (cardDisabled) return
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    handleToggleBook(book.id)
                  }
                }}
              >
                <div className="tb-book-check-wrap" aria-hidden>
                  <span
                    className={`tb-book-check-dot ${checked ? 'is-checked' : ''} ${
                      book.mandatory ? 'is-locked' : ''
                    }`}
                  >
                    {book.mandatory ? (
                      <Lock size={10} strokeWidth={2.2} />
                    ) : checked ? (
                      <Check size={11} strokeWidth={2.8} />
                    ) : null}
                  </span>
                </div>

                <BookCoverThumb book={book} size="md" onPreview={onPreview} />

                <div className="tb-book-body">
                  <div className="tb-book-title-row">
                    <h3 className="tb-book-title">{book.title}</h3>
                    {displayEdition && <span className="tb-book-edition">{displayEdition}</span>}
                  </div>

                  <div className="tb-book-course-row">
                    <span className="tb-course-name">{displayCourse}</span>
                    <span
                      className={`tb-tag ${isElective ? 'tb-tag-blue' : 'tb-tag-amber'}`}
                    >
                      {isElective ? '选修' : book.courseType || '必修'}
                    </span>
                    {book.mandatory && (
                      <span className="tb-tag tb-tag-red">
                        <Lock size={11} aria-hidden />
                        必选
                      </span>
                    )}
                    {book.teacher && <span className="tb-book-teacher">{book.teacher}</span>}
                  </div>

                  <div className="tb-book-meta">
                    {pubParts.length > 0 && <span>{pubParts.join(' · ')}</span>}
                    {book.isbn && (
                      <button
                        type="button"
                        className="tb-isbn-btn tb-mono"
                        onClick={(e) => {
                          e.stopPropagation()
                          void copyText(book.isbn, `已复制 ISBN：${book.isbn}`)
                        }}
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
                        onClick={(e) => e.stopPropagation()}
                      >
                        <FileText size={12} aria-hidden />
                        样章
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

                <div className="tb-book-aside">
                  {book.finalPrice !== null ? (
                    <div className="tb-price-box">
                      <strong className="tb-price-main tb-text-green tb-mono">
                        {formatYuan(book.finalPrice)}
                      </strong>
                      <span className="tb-price-sub tb-mono">
                        实结{book.estimatedPrice > 0 ? ` · 原 ${formatYuan(book.estimatedPrice)}` : ''}
                      </span>
                    </div>
                  ) : book.estimatedPrice === 0 ? (
                    <div className="tb-price-box">
                      <span className="tb-tag tb-tag-amber">暂未定价</span>
                      <span className="tb-price-sub">非免费 · 实价结算</span>
                    </div>
                  ) : (
                    <div className="tb-price-box">
                      <strong className="tb-price-main tb-mono">
                        {formatYuan(book.estimatedDiscountedPrice)}
                      </strong>
                      <span className="tb-price-sub tb-mono">
                        原 {formatYuan(book.estimatedPrice)} ·{' '}
                        <span className={noDiscount ? '' : 'tb-text-green'}>
                          {noDiscount ? '无折扣' : formatDiscountLabel(book.discountRate)}
                        </span>
                      </span>
                    </div>
                  )}

                  {canManage && (
                    <div className="tb-book-manage-mini" onClick={(e) => e.stopPropagation()}>
                      <span className="tb-mono tb-muted">已订 {book.selectedCount} 人</span>
                      {onEditBook && (
                        <button
                          type="button"
                          className="tb-icon-btn"
                          title="编辑教材"
                          aria-label={`编辑 ${book.title}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onEditBook(book)
                          }}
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
                        onClick={(e) => {
                          e.stopPropagation()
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

      {/* Flush Notion Sticky Footer */}
      {books.length > 0 && (
        <div className="tb-submit-bar">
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
                    <span className="tb-text-amber">（含暂未定价）</span>
                  )}
                </span>
              )}
            </div>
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
