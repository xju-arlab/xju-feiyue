import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ClipboardList,
  PackageCheck,
  Plus,
  Receipt,
  Settings2,
} from 'lucide-react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/common/EmptyState'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton'
import type { CampaignStage, TextbookBook } from '@/api/schemas/textbook'
import { useTextbookCampaign, useTextbookCampaigns } from '../../hooks/useTextbooks'
import { BatchPricesDialog } from './BatchPricesDialog'
import { BookFormDialog } from './BookFormDialog'
import { CampaignFormDialog } from './CampaignFormDialog'
import { STAGE_META } from './helpers'
import { ImageLightbox, type LightboxImage } from './ImageLightbox'
import { ManagePanel } from './ManagePanel'
import { PaymentPanel } from './PaymentPanel'
import { PickupPanel } from './PickupPanel'
import { ScriptCatBridgeCard } from './ScriptCatBridgeCard'
import { SelectionPanel } from './SelectionPanel'
import './textbooks.css'

type SubView = 'selection' | 'payment' | 'pickup' | 'manage'

function defaultViewForStage(stage: CampaignStage): SubView {
  if (stage === 'paying') return 'payment'
  if (stage === 'distributing') return 'pickup'
  return 'selection'
}

export function TextbooksTab() {
  const [syncWatching, setSyncWatching] = useState(false)
  const syncBaselineRef = useRef<string | null>(null)
  const syncDeadlineRef = useRef(0)

  const watchInterval = syncWatching ? 2500 : false

  const {
    data: listData,
    isPending: listPending,
    isError: listError,
    refetch: refetchList,
  } = useTextbookCampaigns({ refetchInterval: watchInterval })

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [subView, setSubView] = useState<SubView>('selection')
  const [autoSelectedForId, setAutoSelectedForId] = useState<string | null>(null)

  // Modals
  const [creatingCampaign, setCreatingCampaign] = useState(false)
  const [editingCampaign, setEditingCampaign] = useState(false)
  const [addingBook, setAddingBook] = useState(false)
  const [editingBook, setEditingBook] = useState<TextbookBook | null>(null)
  const [batchPricesOpen, setBatchPricesOpen] = useState(false)
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null)

  const campaigns = listData?.items ?? []
  const canManage = listData?.canManage ?? false

  // Pick first active/latest campaign automatically
  const activeId =
    selectedId && campaigns.some((c) => c.id === selectedId)
      ? selectedId
      : (campaigns.find((c) => c.stage !== 'archived')?.id ?? campaigns[0]?.id ?? null)

  const {
    data: detail,
    isPending: detailPending,
    isError: detailError,
    refetch: refetchDetail,
  } = useTextbookCampaign(activeId, { refetchInterval: watchInterval })

  const campaignsFingerprint = campaigns
    .map((c) => `${c.id}:${c.bookCount}:${c.updatedAt}`)
    .join('|')

  const startSyncWatch = useCallback(() => {
    syncBaselineRef.current = campaignsFingerprint
    syncDeadlineRef.current = Date.now() + 180_000
    setSyncWatching(true)
  }, [campaignsFingerprint])

  useEffect(() => {
    if (!syncWatching) return
    if (
      syncBaselineRef.current !== null &&
      campaignsFingerprint !== syncBaselineRef.current &&
      campaigns.length > 0
    ) {
      syncBaselineRef.current = campaignsFingerprint
      setSyncWatching(false)
      const latest = campaigns[0]
      if (latest) setSelectedId(latest.id)
      toast.success('已热同步畅想谷最新征订书单')
      return
    }
    const checkTimeout = window.setInterval(() => {
      if (Date.now() > syncDeadlineRef.current) {
        setSyncWatching(false)
      }
    }, 5000)
    const onReturn = () => {
      if (document.visibilityState === 'hidden') return
      void refetchList()
      if (activeId) void refetchDetail()
    }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.clearInterval(checkTimeout)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [syncWatching, campaignsFingerprint, campaigns, activeId, refetchList, refetchDetail])

  // Set smart default sub-tab once when switching campaign
  useEffect(() => {
    if (detail && autoSelectedForId !== detail.id) {
      setSubView(defaultViewForStage(detail.stage))
      setAutoSelectedForId(detail.id)
    }
  }, [detail, autoSelectedForId])

  if (listPending) {
    return <LoadingSkeleton preset="list" count={3} />
  }

  if (listError || !listData) {
    return (
      <ErrorState
        title="教材征订数据加载失败"
        message="请稍后重试。"
        onRetry={() => void refetchList()}
      />
    )
  }

  // Empty state when no campaign exists yet
  if (campaigns.length === 0) {
    return (
      <section className="tb-workspace" aria-label="教材征订">
        <header className="tb-heading">
          <h1>
            <BookOpen size={21} strokeWidth={1.65} aria-hidden />
            教材征订
          </h1>
          {canManage && (
            <button
              type="button"
              className="tb-btn tb-btn-primary"
              onClick={() => setCreatingCampaign(true)}
            >
              <Plus size={14} aria-hidden />
              新建征订批次
            </button>
          )}
        </header>

        {canManage && (
          <div className="tb-mb-4">
            <ScriptCatBridgeCard
              syncWatching={syncWatching}
              onOpenChangxianggu={startSyncWatch}
            />
          </div>
        )}

        <div className="tb-card tb-empty-box">
          <EmptyState
            icon={BookOpen}
            title="暂无教材征订批次"
            description={
              canManage
                ? '可点击右上角「新建征订批次」手动创建，或安装同步脚本在畅想谷班长端一键导入本学期书单。'
                : '班委尚未发起本学期教材征订，发起后即可在此选书、缴费与核对领书。'
            }
          />
        </div>

        {creatingCampaign && (
          <CampaignFormDialog
            open={creatingCampaign}
            onOpenChange={setCreatingCampaign}
            onCreated={(created) => {
              setSelectedId(created.id)
              setSubView('manage')
              setAutoSelectedForId(created.id)
            }}
          />
        )}
      </section>
    )
  }

  const activeSummary = campaigns.find((c) => c.id === activeId)
  const stageMeta = STAGE_META[detail?.stage ?? activeSummary?.stage ?? 'collecting']
  const effectiveSubView: SubView = !canManage && subView === 'manage' ? 'selection' : subView

  return (
    <section className="tb-workspace" aria-label="教材征订">
      {/* Top Notion Workspace Header */}
      <header className="tb-heading">
        <div className="tb-heading-left">
          <h1>
            <BookOpen size={21} strokeWidth={1.65} aria-hidden />
            {detail?.title ?? activeSummary?.title ?? '教材征订'}
          </h1>
          <span className={`tb-tag tb-tag-${stageMeta.tone}`}>{stageMeta.label}</span>
        </div>

        <div className="tb-heading-right">
          {campaigns.length > 1 && (
            <select
              className="tb-campaign-select"
              aria-label="切换教材征订批次"
              value={activeId ?? ''}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}（{STAGE_META[c.stage].short}）
                </option>
              ))}
            </select>
          )}
          {canManage && (
            <button
              type="button"
              className="tb-btn tb-btn-sm"
              onClick={() => setCreatingCampaign(true)}
            >
              <Plus size={13} aria-hidden />
              新建批次
            </button>
          )}
        </div>
      </header>

      {/* Sub-navigation bar */}
      <nav className="tb-subtabs" aria-label="教材功能视图">
        <button
          type="button"
          aria-pressed={effectiveSubView === 'selection'}
          onClick={() => setSubView('selection')}
        >
          <ClipboardList size={14} aria-hidden />
          <span>选书征订</span>
          {detail && (
            <span className="tb-subtab-badge tb-mono">
              {detail.selectionStats.respondedCount}/{detail.selectionStats.totalMembers}
            </span>
          )}
        </button>

        <button
          type="button"
          aria-pressed={effectiveSubView === 'payment'}
          onClick={() => setSubView('payment')}
        >
          <Receipt size={14} aria-hidden />
          <span>缴费对账</span>
          {detail && canManage && detail.paymentStats.payersSubmitted > 0 ? (
            <span className="tb-subtab-badge tb-subtab-badge-amber tb-mono">
              {detail.paymentStats.payersSubmitted} 待审
            </span>
          ) : detail && detail.paymentStats.payersTotal > 0 ? (
            <span className="tb-subtab-badge tb-mono">
              {detail.paymentStats.payersVerified}/{detail.paymentStats.payersTotal}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          aria-pressed={effectiveSubView === 'pickup'}
          onClick={() => setSubView('pickup')}
        >
          <PackageCheck size={14} aria-hidden />
          <span>领书清单</span>
          {detail && detail.myOrder.bookIds.length > 0 && (
            <span className="tb-subtab-badge tb-mono">
              {detail.myOrder.pickedUpBookIds.length}/{detail.myOrder.bookIds.length}
            </span>
          )}
        </button>

        {canManage && (
          <button
            type="button"
            aria-pressed={effectiveSubView === 'manage'}
            onClick={() => setSubView('manage')}
          >
            <Settings2 size={14} aria-hidden />
            <span>班委管理</span>
          </button>
        )}
      </nav>

      {/* Active View Body */}
      {detailPending ? (
        <LoadingSkeleton preset="list" count={3} />
      ) : detailError || !detail ? (
        <ErrorState
          title="批次详情加载失败"
          message="请稍后重试。"
          onRetry={() => void refetchDetail()}
        />
      ) : effectiveSubView === 'selection' ? (
        <SelectionPanel
          campaign={detail}
          onPreview={setLightbox}
          onEditBook={canManage ? (book) => setEditingBook(book) : undefined}
          onEditCampaign={canManage ? () => setEditingCampaign(true) : undefined}
        />
      ) : effectiveSubView === 'payment' ? (
        <PaymentPanel
          campaign={detail}
          onPreview={setLightbox}
          onOpenBatchPrices={() => setBatchPricesOpen(true)}
        />
      ) : effectiveSubView === 'pickup' ? (
        <PickupPanel campaign={detail} onPreview={setLightbox} />
      ) : (
        <ManagePanel
          campaign={detail}
          onPreview={setLightbox}
          onEditCampaign={() => setEditingCampaign(true)}
          onAddBook={() => setAddingBook(true)}
          onEditBook={(book) => setEditingBook(book)}
          onOpenBatchPrices={() => setBatchPricesOpen(true)}
          onDeletedCampaign={() => setSelectedId(null)}
          syncWatching={syncWatching}
          onOpenChangxianggu={startSyncWatch}
        />
      )}

      {/* Dialogs & Lightbox */}
      {creatingCampaign && (
        <CampaignFormDialog
          open={creatingCampaign}
          onOpenChange={setCreatingCampaign}
          onCreated={(created) => {
            setSelectedId(created.id)
            setSubView('manage')
            setAutoSelectedForId(created.id)
          }}
        />
      )}

      {editingCampaign && detail && (
        <CampaignFormDialog
          key={`edit-${detail.id}-${detail.updatedAt}`}
          open={editingCampaign}
          onOpenChange={setEditingCampaign}
          campaign={detail}
        />
      )}

      {addingBook && detail && (
        <BookFormDialog
          open={addingBook}
          onOpenChange={setAddingBook}
          campaignId={detail.id}
        />
      )}

      {editingBook && detail && (
        <BookFormDialog
          key={editingBook.id}
          open={Boolean(editingBook)}
          onOpenChange={(open) => !open && setEditingBook(null)}
          campaignId={detail.id}
          book={editingBook}
        />
      )}

      {batchPricesOpen && detail && (
        <BatchPricesDialog
          key={`prices-${detail.id}-${detail.updatedAt}`}
          open={batchPricesOpen}
          onOpenChange={setBatchPricesOpen}
          campaignId={detail.id}
          books={detail.books}
        />
      )}

      <ImageLightbox image={lightbox} onClose={() => setLightbox(null)} />
    </section>
  )
}
