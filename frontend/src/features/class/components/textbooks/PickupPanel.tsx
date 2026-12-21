import { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCheck,
  FileSpreadsheet,
  PackageCheck,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'

import { exportTextbookCsv } from '@/api/endpoints/textbooks'
import type { TextbookCampaignDetail } from '@/api/schemas/textbook'
import { errMsg } from '../../hooks/keys'
import { useUpdatePickup, useUploadActualCover } from '../../hooks/useTextbooks'
import { BookCoverThumb } from './BookCoverThumb'
import { resolveBookCover } from './helpers'
import type { LightboxImage } from './ImageLightbox'

type Props = {
  campaign: TextbookCampaignDetail
  onPreview: (img: LightboxImage) => void
}

type PickupFilter = 'all' | 'pending' | 'done'

export function PickupPanel({ campaign, onPreview }: Props) {
  const { books, myOrder, pickupStats, canManage, members } = campaign
  const uploadCoverMut = useUploadActualCover(campaign.id)
  const updatePickupMut = useUpdatePickup(campaign.id)

  const [filter, setFilter] = useState<PickupFilter>('all')
  const [search, setSearch] = useState('')
  const [exporting, setExporting] = useState(false)
  const [uploadingBookId, setUploadingBookId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])
  const myOrderedBooks = useMemo(
    () => books.filter((b) => myOrder.bookIds.includes(b.id)),
    [books, myOrder.bookIds],
  )
  const myPickedSet = useMemo(() => new Set(myOrder.pickedUpBookIds), [myOrder.pickedUpBookIds])

  const studentsWithBooks = useMemo(() => {
    const list = (members ?? []).filter((m) => m.bookIds.length > 0)
    const kw = search.trim().toLowerCase()
    return list.filter((m) => {
      const done = m.pickedUpBookIds.length >= m.bookIds.length
      if (filter === 'pending' && done) return false
      if (filter === 'done' && !done) return false
      if (kw && !m.name.toLowerCase().includes(kw) && !m.sid.toLowerCase().includes(kw)) {
        return false
      }
      return true
    })
  }, [members, filter, search])

  function triggerCoverUpload(bookId: string) {
    setUploadingBookId(bookId)
    fileInputRef.current?.click()
  }

  async function handleExportPickup() {
    if (exporting) return
    setExporting(true)
    try {
      await exportTextbookCsv(campaign.id, 'pickup')
    } catch (e) {
      toast.error(errMsg(e, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="tb-stack">
      {/* Hidden shared file input for actual cover upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file && uploadingBookId) {
            uploadCoverMut.mutate({ bookId: uploadingBookId, file })
          }
          e.target.value = ''
          setUploadingBookId(null)
        }}
      />

      {/* Student "我的领书单" */}
      <section className="tb-card tb-pickup-mine" aria-label="我的领书单">
        <div
          className={`tb-pickup-head ${myOrderedBooks.length === 0 ? 'is-single-row' : ''}`}
        >
          <div className="tb-inline-head">
            <h2 className="tb-section-title">
              <PackageCheck size={17} aria-hidden />
              我的领书单
            </h2>
            {myOrderedBooks.length === 0 && (
              <span className="tb-inline-meta">暂无需领取教材</span>
            )}
          </div>
          {myOrderedBooks.length > 0 && (
            <div className="tb-pickup-counter tb-mono">
              已领 <strong>{myOrder.pickedUpBookIds.length}</strong> / {myOrderedBooks.length} 本
            </div>
          )}
        </div>

        {myOrderedBooks.length > 0 && (
          <div className="tb-pickup-grid">
            {myOrderedBooks.map((book) => {
              const picked = myPickedSet.has(book.id)
              const { isActual } = resolveBookCover(book)
              return (
                <article
                  key={book.id}
                  className={`tb-pickup-book-card ${picked ? 'is-picked' : ''}`}
                >
                  <BookCoverThumb book={book} size="lg" showSourceBadge onPreview={onPreview} />
                  <div className="tb-pickup-book-info">
                    <div className="tb-pickup-book-top">
                      <span className={`tb-tag ${picked ? 'tb-tag-green' : 'tb-tag-amber'}`}>
                        {picked ? '已领取' : '待领取'}
                      </span>
                      <span className={`tb-tag ${isActual ? 'tb-tag-green' : 'tb-tag-subtle'}`}>
                        {isActual ? '实拍封面' : '官方封面'}
                      </span>
                    </div>
                    <h3 className="tb-book-title">{book.title}</h3>
                    <p className="tb-cell-sub">
                      {[
                        book.courseName,
                        book.edition && /^\d+$/.test(book.edition.trim())
                          ? `第${book.edition.trim()}版`
                          : book.edition,
                        book.publisher,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {book.isbn && <p className="tb-cell-sub tb-mono">ISBN {book.isbn}</p>}
                    {book.editionChangeNote && (
                      <div className="tb-book-edition-note">
                        <AlertTriangle size={13} aria-hidden />
                        <span>{book.editionChangeNote}</span>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Committee Distribution Panel */}
      {canManage && (
        <>
          {/* Per-book inventory & actual cover upload */}
          <section className="tb-card tb-console-section" aria-label="书目到书与实拍封面">
            <div className="tb-console-head">
              <div className="tb-inline-head">
                <h2 className="tb-section-title">书目发书进度 & 实拍封面</h2>
                <span className="tb-inline-meta tb-mono">
                  {pickupStats.pickedUpCopies}/{pickupStats.totalCopies} 册已领 ·{' '}
                  {pickupStats.studentsFullyPickedUp}/{pickupStats.studentsWithBooks} 人领齐
                </span>
              </div>
              <button
                type="button"
                className="tb-btn tb-btn-sm"
                disabled={exporting}
                onClick={() => void handleExportPickup()}
              >
                <FileSpreadsheet size={13} aria-hidden />
                {exporting ? '导出中…' : '导出发书核对表 CSV'}
              </button>
            </div>

            <div className="tb-table-scroll">
              <table className="tb-table">
                <thead>
                  <tr>
                    <th>封面</th>
                    <th>教材 / 课程</th>
                    <th>实订</th>
                    <th>已领</th>
                    <th>剩余</th>
                    <th>实拍封面</th>
                  </tr>
                </thead>
                <tbody>
                  {books.map((book) => {
                    const remaining = Math.max(0, book.selectedCount - book.pickedUpCount)
                    const isUploadingThis =
                      uploadCoverMut.isPending && uploadCoverMut.variables?.bookId === book.id
                    return (
                      <tr key={book.id}>
                        <td>
                          <BookCoverThumb
                            book={book}
                            size="sm"
                            showSourceBadge
                            onPreview={onPreview}
                          />
                        </td>
                        <td>
                          <div className="tb-cell-title">{book.title}</div>
                          <div className="tb-cell-sub">
                            {book.courseName}
                            {book.edition
                              ? ` · ${
                                  /^\d+$/.test(book.edition.trim())
                                    ? `第${book.edition.trim()}版`
                                    : book.edition
                                }`
                              : ''}
                          </div>
                        </td>
                        <td className="tb-mono">{book.selectedCount}</td>
                        <td className="tb-mono tb-text-green">{book.pickedUpCount}</td>
                        <td className="tb-mono">
                          <span className={remaining > 0 ? 'tb-text-amber' : 'tb-muted'}>
                            {remaining}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="tb-btn tb-btn-xs"
                            disabled={uploadCoverMut.isPending}
                            onClick={() => triggerCoverUpload(book.id)}
                          >
                            <Camera size={12} aria-hidden />
                            {isUploadingThis
                              ? '上传中…'
                              : book.actualCoverUrl
                                ? '更换实拍封面'
                                : '上传实拍封面'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-student pickup checklist */}
          <section className="tb-card tb-console-section" aria-label="按同学核对发书">
            <div className="tb-console-head">
              <div>
                <h2 className="tb-section-title">按同学发书核对表</h2>
                <p className="tb-section-sub">
                  点击单本书名逐本勾选，或点右侧「全部已领」一键签收整套教材。
                </p>
              </div>
            </div>

            <div className="tb-toolbar">
              <div className="tb-filter-pills">
                {(
                  [
                    ['all', `全部有书 (${pickupStats.studentsWithBooks})`],
                    [
                      'pending',
                      `待领取 (${pickupStats.studentsWithBooks - pickupStats.studentsFullyPickedUp})`,
                    ],
                    ['done', `已领齐 (${pickupStats.studentsFullyPickedUp})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="tb-search-box">
                <Search size={13} aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜姓名 / 学号"
                />
              </label>
            </div>

            <div className="tb-pickup-student-list">
              {studentsWithBooks.map((m) => {
                const pickedSet = new Set(m.pickedUpBookIds)
                const allPicked = m.pickedUpBookIds.length >= m.bookIds.length
                return (
                  <div
                    key={m.sid}
                    className={`tb-pickup-student-row ${allPicked ? 'is-done' : ''}`}
                  >
                    <div className="tb-pickup-student-head">
                      <div className="tb-pickup-student-id">
                        <strong>{m.name}</strong>
                        <span className="tb-mono tb-muted">{m.sid}</span>
                        <span className={`tb-tag tb-mono ${allPicked ? 'tb-tag-green' : 'tb-tag-amber'}`}>
                          {m.pickedUpBookIds.length} / {m.bookIds.length} 本
                        </span>
                      </div>
                      <button
                        type="button"
                        className={`tb-btn tb-btn-xs ${allPicked ? '' : 'tb-btn-confirm'}`}
                        disabled={updatePickupMut.isPending}
                        onClick={() =>
                          updatePickupMut.mutate({
                            sid: m.sid,
                            body: { pickupAll: true, pickedUp: !allPicked },
                          })
                        }
                      >
                        <CheckCheck size={13} aria-hidden />
                        {allPicked ? '取消全领' : '全部已领'}
                      </button>
                    </div>

                    <div className="tb-pickup-chips">
                      {m.bookIds.map((bid) => {
                        const book = booksById.get(bid)
                        if (!book) return null
                        const picked = pickedSet.has(bid)
                        return (
                          <button
                            key={bid}
                            type="button"
                            className={`tb-pickup-chip ${picked ? 'is-picked' : ''}`}
                            disabled={updatePickupMut.isPending}
                            onClick={() =>
                              updatePickupMut.mutate({
                                sid: m.sid,
                                body: { bookId: bid, pickedUp: !picked, pickupAll: false },
                              })
                            }
                          >
                            <span className="tb-pickup-chip-check" aria-hidden>
                              {picked && <Check size={11} strokeWidth={2.6} />}
                            </span>
                            <span className="tb-pickup-chip-title">{book.title}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}

              {studentsWithBooks.length === 0 && (
                <p className="tb-table-empty">没有符合条件的领书记录</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
