import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  Copy,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { toast } from 'sonner'

import { exportTextbookCsv } from '@/api/endpoints/textbooks'
import type {
  CampaignStage,
  MemberOrder,
  TextbookBook,
  TextbookCampaignDetail,
} from '@/api/schemas/textbook'
import { errMsg } from '../../hooks/keys'
import {
  useDeleteBook,
  useDeleteCampaign,
  useUpdateCampaign,
} from '../../hooks/useTextbooks'
import { BookCoverThumb } from './BookCoverThumb'
import {
  copyText,
  formatDateTime,
  formatYuan,
  fromDatetimeLocalValue,
  ORDER_MODE_LABELS,
  STAGE_META,
  STAGE_ORDER,
  toDatetimeLocalValue,
} from './helpers'
import type { LightboxImage } from './ImageLightbox'
import { MemberOrderOverrideDialog } from './MemberOrderOverrideDialog'
import { ScriptCatBridgeCard } from './ScriptCatBridgeCard'

type Props = {
  campaign: TextbookCampaignDetail
  onPreview: (img: LightboxImage) => void
  onEditCampaign: () => void
  onAddBook: () => void
  onEditBook: (book: TextbookBook) => void
  onOpenBatchPrices: () => void
  onDeletedCampaign: () => void
  syncWatching?: boolean | undefined
  onOpenChangxianggu?: (() => void) | undefined
}

type MatrixFilter = 'all' | 'unresponded' | 'responded' | 'outside_cxg'

export function ManagePanel({
  campaign,
  onPreview,
  onEditCampaign,
  onAddBook,
  onEditBook,
  onOpenBatchPrices,
  onDeletedCampaign,
  syncWatching,
  onOpenChangxianggu,
}: Props) {
  const updateCampaignMut = useUpdateCampaign(campaign.id)
  const deleteCampaignMut = useDeleteCampaign()
  const deleteBookMut = useDeleteBook(campaign.id)

  const [filter, setFilter] = useState<MatrixFilter>('all')
  const [search, setSearch] = useState('')
  const [exporting, setExporting] = useState(false)
  const [overrideMember, setOverrideMember] = useState<MemberOrder | null>(null)
  const [ddlInput, setDdlInput] = useState(() => toDatetimeLocalValue(campaign.deadlineAt))

  useEffect(() => {
    setDdlInput(toDatetimeLocalValue(campaign.deadlineAt))
  }, [campaign.id, campaign.deadlineAt])

  async function handleSaveDdl() {
    await updateCampaignMut.mutateAsync({ deadlineAt: fromDatetimeLocalValue(ddlInput) })
    toast.success(ddlInput ? '选书截止时间已更新' : '已清除截止时间')
  }

  const members = useMemo(() => campaign.members ?? [], [campaign.members])
  const unrespondedMembers = useMemo(() => members.filter((m) => !m.responded), [members])
  const outsideCxgCount = useMemo(
    () => members.filter((m) => m.inCxgRoster === false).length,
    [members],
  )

  const filteredMembers = useMemo(() => {
    const kw = search.trim().toLowerCase()
    return members.filter((m) => {
      if (filter === 'unresponded' && m.responded) return false
      if (filter === 'responded' && !m.responded) return false
      if (filter === 'outside_cxg' && m.inCxgRoster !== false) return false
      if (kw && !m.name.toLowerCase().includes(kw) && !m.sid.toLowerCase().includes(kw)) {
        return false
      }
      return true
    })
  }, [members, filter, search])

  function handleStageChange(nextStage: CampaignStage) {
    if (nextStage === campaign.stage) return
    updateCampaignMut.mutate({ stage: nextStage })
  }

  async function handleCopyUnresponded() {
    if (unrespondedMembers.length === 0) {
      toast.info('全班已全部填报，没有未填报同学')
      return
    }
    const text = `【${campaign.title}】尚未完成选书填报的同学（共 ${unrespondedMembers.length} 人）：\n${unrespondedMembers
      .map((m) => `${m.name}（${m.sid}）`)
      .join('、')}`
    await copyText(text, `已复制 ${unrespondedMembers.length} 位未填报同学名单`)
  }

  async function handleExportSelection() {
    if (exporting) return
    setExporting(true)
    try {
      await exportTextbookCsv(campaign.id, 'selection')
    } catch (e) {
      toast.error(errMsg(e, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  async function handleDeleteCampaign() {
    if (!window.confirm(`确定删除征订批次「${campaign.title}」吗？该操作会清除本批次全部书目、选书与收款记录，不可撤销。`)) {
      return
    }
    await deleteCampaignMut.mutateAsync(campaign.id)
    onDeletedCampaign()
  }

  return (
    <div className="tb-stack">
      {/* ScriptCat Bridge Status Card */}
      <ScriptCatBridgeCard
        cxgAccount={campaign.cxgAccount}
        cxgRosterCount={campaign.cxgRosterCount}
        syncWatching={syncWatching}
        onOpenChangxianggu={onOpenChangxianggu}
      />

      {/* Campaign Stage & Settings */}
      <section className="tb-card tb-console-section" aria-label="批次阶段与设置">
        <div className="tb-console-head">
          <div className="tb-inline-head">
            <h2 className="tb-section-title">流程阶段控制</h2>
            <span className="tb-inline-meta">
              {campaign.semester ? `${campaign.semester} · ` : ''}
              {campaign.deadlineAt
                ? `班内截止 ${formatDateTime(campaign.deadlineAt)}`
                : '未设截止'}
              {campaign.platformDeadlineAt
                ? ` · 平台截止 ${formatDateTime(campaign.platformDeadlineAt)}`
                : ''}
            </span>
          </div>
          <div className="tb-console-actions">
            <button type="button" className="tb-btn tb-btn-sm" onClick={onEditCampaign}>
              <Settings2 size={13} aria-hidden />
              编辑批次设置
            </button>
            <button
              type="button"
              className="tb-btn tb-btn-sm tb-btn-danger"
              disabled={deleteCampaignMut.isPending}
              onClick={() => void handleDeleteCampaign()}
            >
              <Trash2 size={13} aria-hidden />
              删除批次
            </button>
          </div>
        </div>

        <div className="tb-stage-stepper" role="group" aria-label="切换当前阶段">
          <span
            className="tb-stage-slider"
            aria-hidden
            style={{
              transform: `translateX(${Math.max(0, STAGE_ORDER.indexOf(campaign.stage)) * 100}%)`,
            }}
          />
          {STAGE_ORDER.map((stage, idx) => {
            const meta = STAGE_META[stage]
            const active = campaign.stage === stage
            return (
              <button
                key={stage}
                type="button"
                aria-pressed={active}
                className={`tb-stage-step ${active ? 'is-active' : ''}`}
                onClick={() => handleStageChange(stage)}
              >
                <span className="tb-stage-num tb-mono">{idx + 1}</span>
                <span>{meta.label}</span>
              </button>
            )
          })}
        </div>

        <div className="tb-ddl-inline-editor">
          <span className="tb-ddl-inline-label">
            <CalendarClock size={13} aria-hidden />
            班内选书截止（北京时间）
          </span>
          <input
            type="datetime-local"
            className="tb-ddl-inline-input"
            value={ddlInput}
            onChange={(e) => setDdlInput(e.target.value)}
            aria-label="班内选书截止时间"
          />
          <button
            type="button"
            className="tb-btn tb-btn-sm"
            disabled={updateCampaignMut.isPending}
            onClick={() => void handleSaveDdl()}
          >
            保存 DDL
          </button>
          {campaign.deadlineAt && (
            <button
              type="button"
              className="tb-btn tb-btn-sm tb-btn-ghost"
              disabled={updateCampaignMut.isPending}
              onClick={() => {
                setDdlInput('')
                void updateCampaignMut.mutateAsync({ deadlineAt: null }).then(() => {
                  toast.success('已清除截止时间')
                })
              }}
            >
              清除
            </button>
          )}
        </div>
      </section>

      {/* Book Catalog Management */}
      <section className="tb-card tb-console-section" aria-label="书目管理">
        <div className="tb-console-head">
          <h2 className="tb-section-title">
            教材书目（<span className="tb-mono">{campaign.books.length}</span> 本）
          </h2>
          <div className="tb-console-actions">
            <button type="button" className="tb-btn tb-btn-sm" onClick={onOpenBatchPrices}>
              批量录入最终单价
            </button>
            <button type="button" className="tb-btn tb-btn-sm tb-btn-primary" onClick={onAddBook}>
              <Plus size={13} aria-hidden />
              添加教材
            </button>
          </div>
        </div>

        <div className="tb-table-scroll">
          <table className="tb-table">
            <thead>
              <tr>
                <th>封面</th>
                <th>课程 / 教材</th>
                <th>估定价 / 实结</th>
                <th>订购人数</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {campaign.books.map((book) => (
                <tr key={book.id}>
                  <td>
                    <BookCoverThumb book={book} size="sm" onPreview={onPreview} />
                  </td>
                  <td>
                    <div className="tb-cell-title">
                      {book.title}
                      {book.mandatory && (
                        <span className="tb-tag tb-tag-red tb-ml-2">必选</span>
                      )}
                    </div>
                    <div className="tb-cell-sub">
                      {book.courseName} · {book.courseType}
                      {book.isbn ? ` · ${book.isbn}` : ''}
                    </div>
                  </td>
                  <td className="tb-mono">
                    {book.finalPrice !== null ? (
                      <span className="tb-text-green">实结 {formatYuan(book.finalPrice)}</span>
                    ) : book.estimatedPrice > 0 ? (
                      <span>
                        {formatYuan(book.estimatedPrice)} → {formatYuan(book.estimatedDiscountedPrice)}
                      </span>
                    ) : (
                      <span className="tb-text-amber">暂未定价</span>
                    )}
                  </td>
                  <td className="tb-mono">{book.selectedCount} 人</td>
                  <td>
                    <div className="tb-row-actions">
                      <button
                        type="button"
                        className="tb-btn tb-btn-xs"
                        onClick={() => onEditBook(book)}
                      >
                        <Pencil size={12} aria-hidden />
                        编辑
                      </button>
                      <button
                        type="button"
                        className="tb-btn tb-btn-xs tb-btn-ghost"
                        disabled={deleteBookMut.isPending}
                        onClick={() => {
                          if (window.confirm(`确认删除教材《${book.title}》吗？`)) {
                            deleteBookMut.mutate(book.id)
                          }
                        }}
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {campaign.books.length === 0 && (
                <tr>
                  <td colSpan={5} className="tb-table-empty">
                    暂无教材，点击右上角「添加教材」或使用畅想谷脚本同步
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full Member Selection Matrix */}
      <section className="tb-card tb-console-section" aria-label="全班选书意愿总表">
        <div className="tb-console-head">
          <div className="tb-inline-head">
            <h2 className="tb-section-title">全班选书矩阵</h2>
            <span className="tb-inline-meta tb-mono">
              已填报 {campaign.selectionStats.respondedCount}/{campaign.selectionStats.totalMembers}{' '}
              · 全部订 {campaign.selectionStats.allCount} · 部分订{' '}
              {campaign.selectionStats.partialCount} · 不订 {campaign.selectionStats.noneCount} ·
              未填报 {campaign.selectionStats.unrespondedCount}
            </span>
          </div>
          <div className="tb-console-actions">
            <button
              type="button"
              className="tb-btn tb-btn-sm"
              onClick={() => void handleCopyUnresponded()}
            >
              <Copy size={13} aria-hidden />
              复制未填报名单 ({unrespondedMembers.length})
            </button>
            <button
              type="button"
              className="tb-btn tb-btn-sm"
              disabled={exporting}
              onClick={() => void handleExportSelection()}
            >
              <FileSpreadsheet size={13} aria-hidden />
              {exporting ? '导出中…' : '导出选书签字表 CSV'}
            </button>
          </div>
        </div>

        <div className="tb-toolbar">
          <div className="tb-filter-pills">
            {(
              [
                ['all', `全部 (${members.length})`],
                ['unresponded', `未填报 (${campaign.selectionStats.unrespondedCount})`],
                ['responded', `已填报 (${campaign.selectionStats.respondedCount})`],
                ['outside_cxg', `畅想谷名单外 (${outsideCxgCount})`],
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

        <div className="tb-table-scroll">
          <table className="tb-table tb-matrix-table">
            <thead>
              <tr>
                <th className="tb-sticky-col">同学</th>
                <th>状态</th>
                <th>本数</th>
                {campaign.books.map((b, i) => (
                  <th key={b.id} title={`${b.courseName} - ${b.title}`} className="tb-matrix-book-th">
                    <span className="tb-mono">#{i + 1}</span>
                    <span>{b.courseName.slice(0, 6)}</span>
                  </th>
                ))}
                <th>备注</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.map((m) => {
                const ordered = new Set(m.bookIds)
                return (
                  <tr key={m.sid}>
                    <td className="tb-sticky-col">
                      <div className="tb-cell-title">
                        {m.name}
                        {m.inCxgRoster === false && (
                          <span className="tb-tag tb-tag-red tb-ml-2" title="不在畅想谷同步的班级名单中">
                            名单外
                          </span>
                        )}
                      </div>
                      <div className="tb-cell-sub tb-mono">{m.sid}</div>
                    </td>
                    <td>
                      {m.responded && m.mode ? (
                        <span
                          className={`tb-tag ${
                            m.mode === 'all'
                              ? 'tb-tag-green'
                              : m.mode === 'partial'
                                ? 'tb-tag-blue'
                                : 'tb-tag-muted'
                          }`}
                        >
                          {ORDER_MODE_LABELS[m.mode]}
                        </span>
                      ) : (
                        <span className="tb-tag tb-tag-amber">未填报</span>
                      )}
                    </td>
                    <td className="tb-mono">{m.bookIds.length}</td>
                    {campaign.books.map((b) => (
                      <td key={b.id} className="tb-matrix-cell">
                        {ordered.has(b.id) ? (
                          <span className="tb-matrix-yes" aria-label="已订">
                            ✓
                          </span>
                        ) : (
                          <span className="tb-matrix-no" aria-label="未订">
                            ·
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="tb-cell-sub tb-note-col" title={m.studentNote}>
                      {m.studentNote || '—'}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="tb-btn tb-btn-xs"
                        onClick={() => setOverrideMember(m)}
                      >
                        <UserCheck size={12} aria-hidden />
                        代修改
                      </button>
                    </td>
                  </tr>
                )
              })}
              {filteredMembers.length === 0 && (
                <tr>
                  <td colSpan={campaign.books.length + 5} className="tb-table-empty">
                    没有符合条件的同学
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {overrideMember && (
        <MemberOrderOverrideDialog
          key={overrideMember.sid}
          open={Boolean(overrideMember)}
          onOpenChange={(open) => !open && setOverrideMember(null)}
          campaignId={campaign.id}
          member={overrideMember}
          books={campaign.books}
        />
      )}
    </div>
  )
}
