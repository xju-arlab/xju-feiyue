import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  QrCode,
  Receipt,
  Search,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'

import { exportTextbookCsv } from '@/api/endpoints/textbooks'
import type {
  MemberOrder,
  PaymentStatus,
  TextbookCampaignDetail,
} from '@/api/schemas/textbook'
import { errMsg } from '../../hooks/keys'
import {
  useSubmitMyPayment,
  useUploadQr,
  useVerifyPayment,
} from '../../hooks/useTextbooks'
import {
  copyText,
  downloadImageUrl,
  formatDateTime,
  formatYuan,
  PAYMENT_STATUS_META,
  resolveUploadedUrl,
} from './helpers'
import type { LightboxImage } from './ImageLightbox'

type Props = {
  campaign: TextbookCampaignDetail
  onPreview: (img: LightboxImage) => void
  onOpenBatchPrices: () => void
}

type PayFilter = 'all' | 'submitted' | 'unpaid' | 'verified' | 'issue' | 'exempt' | 'unresponded'

export function PaymentPanel({ campaign, onPreview, onOpenBatchPrices }: Props) {
  const { myOrder, paymentStats, canManage, members } = campaign
  const submitMut = useSubmitMyPayment(campaign.id)
  const verifyMut = useVerifyPayment(campaign.id)
  const uploadQrMut = useUploadQr(campaign.id)

  // Student proof form state
  const [paymentRef, setPaymentRef] = useState(myOrder.paymentRef)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofPreview, setProofPreview] = useState<string | null>(null)
  const proofInputRef = useRef<HTMLInputElement | null>(null)

  // Committee filter & inline edits
  const [filter, setFilter] = useState<PayFilter>('all')
  const [search, setSearch] = useState('')
  const [exporting, setExporting] = useState(false)
  const [rowDrafts, setRowDrafts] = useState<Record<string, { paid: string; note: string }>>({})
  const wechatQrInputRef = useRef<HTMLInputElement | null>(null)
  const alipayQrInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setPaymentRef(myOrder.paymentRef)
  }, [campaign.id, myOrder.paymentRef])

  useEffect(() => {
    if (!proofFile) {
      setProofPreview(null)
      return
    }
    const url = URL.createObjectURL(proofFile)
    setProofPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [proofFile])

  const wechatQr = resolveUploadedUrl(campaign.wechatQrUrl)
  const alipayQr = resolveUploadedUrl(campaign.alipayQrUrl)
  const existingProofUrl = resolveUploadedUrl(myOrder.paymentProofUrl)
  const remarkText = `${myOrder.sid}-${myOrder.name}-教材费`

  const verifiedPct =
    paymentStats.totalReceivable > 0
      ? Math.min(100, Math.round((paymentStats.totalReceived / paymentStats.totalReceivable) * 100))
      : 0
  const pendingPct =
    paymentStats.totalReceivable > 0
      ? Math.min(
          100 - verifiedPct,
          Math.round((paymentStats.totalPendingReview / paymentStats.totalReceivable) * 100),
        )
      : 0

  async function handleCopyAndOpenWechat() {
    const copyPayload =
      myOrder.payableAmount !== null ? myOrder.payableAmount.toFixed(2) : remarkText
    await copyText(
      copyPayload,
      myOrder.payableAmount !== null
        ? `已复制金额 ¥${copyPayload}，正在尝试调起微信扫一扫…`
        : `已复制备注「${remarkText}」，正在尝试调起微信扫一扫…`,
    )
    window.location.href = 'weixin://scanqrcode'
  }

  function handleOpenAlipay() {
    window.location.href = 'alipays://platformapi/startapp?saId=10000007'
  }

  async function handleSubmitProof() {
    if (submitMut.isPending) return
    if (!proofFile && !existingProofUrl && !paymentRef.trim()) {
      toast.error('请先上传付款截图或填写转账说明/单号')
      return
    }
    await submitMut.mutateAsync({
      paymentRef: paymentRef.trim(),
      file: proofFile,
    })
    setProofFile(null)
    if (proofInputRef.current) proofInputRef.current.value = ''
  }

  async function handleExportPayment() {
    if (exporting) return
    setExporting(true)
    try {
      await exportTextbookCsv(campaign.id, 'payment')
    } catch (e) {
      toast.error(errMsg(e, '导出失败'))
    } finally {
      setExporting(false)
    }
  }

  function getRowDraft(m: MemberOrder): { paid: string; note: string } {
    const existing = rowDrafts[m.sid]
    if (existing) return existing
    const defaultPaid =
      m.paidAmount !== null
        ? String(m.paidAmount)
        : m.payableAmount !== null
          ? m.payableAmount.toFixed(2)
          : ''
    return { paid: defaultPaid, note: m.paymentNote }
  }

  function setRowField(m: MemberOrder, field: 'paid' | 'note', value: string) {
    const cur = getRowDraft(m)
    setRowDrafts((prev) => ({
      ...prev,
      [m.sid]: { ...cur, [field]: value },
    }))
  }

  async function handleVerifyAction(m: MemberOrder, status: PaymentStatus) {
    const draft = getRowDraft(m)
    let paidAmount: number | null = null
    if (status === 'verified') {
      const raw = draft.paid.trim()
      if (raw !== '') {
        const parsed = Number(raw)
        if (!Number.isFinite(parsed) || parsed < 0) {
          toast.error('实收金额必须为非负数字')
          return
        }
        paidAmount = parsed
      } else if (m.payableAmount !== null) {
        paidAmount = m.payableAmount
      }
    } else if (draft.paid.trim() !== '') {
      const parsed = Number(draft.paid.trim())
      if (Number.isFinite(parsed) && parsed >= 0) {
        paidAmount = parsed
      }
    }

    await verifyMut.mutateAsync({
      sid: m.sid,
      body: {
        paymentStatus: status,
        paidAmount,
        paymentNote: draft.note.trim(),
      },
    })
    toast.success(
      status === 'verified'
        ? `已确认 ${m.name} 收款`
        : status === 'issue'
          ? `已标记 ${m.name} 为金额异常`
          : `已更新 ${m.name} 状态`,
    )
  }

  const { exemptCount, unrespondedCount } = useMemo(() => {
    let exempt = 0
    let unresp = 0
    for (const m of members ?? []) {
      if (m.bookIds.length === 0) {
        if (m.responded || m.paymentStatus === 'exempt') exempt++
        else unresp++
      } else if (m.paymentStatus === 'exempt') {
        exempt++
      }
    }
    return { exemptCount: exempt, unrespondedCount: unresp }
  }, [members])

  const filteredMembers = useMemo(() => {
    const list = members ?? []
    const kw = search.trim().toLowerCase()
    return list.filter((m) => {
      const isExemptRow = (m.responded && m.bookIds.length === 0) || m.paymentStatus === 'exempt'
      const isUnrespRow = !m.responded && m.bookIds.length === 0
      if (filter === 'exempt') {
        if (!isExemptRow) return false
      } else if (filter === 'unresponded') {
        if (!isUnrespRow) return false
      } else if (filter !== 'all') {
        if (m.bookIds.length === 0 || m.paymentStatus !== filter) return false
      }
      if (kw && !m.name.toLowerCase().includes(kw) && !m.sid.toLowerCase().includes(kw)) {
        return false
      }
      return true
    })
  }, [members, filter, search])

  const myStatusMeta = PAYMENT_STATUS_META[myOrder.paymentStatus]
  const myIsExempt = (myOrder.responded && myOrder.bookIds.length === 0) || myOrder.paymentStatus === 'exempt'
  const myIsUnresponded = !myOrder.responded && myOrder.bookIds.length === 0

  return (
    <div className="tb-stack">
      {/* Real-time 4-cell Payment Stat Strip + Progress Bar */}
      <section className="tb-card tb-stat-panel" aria-label="班级实时收款统计">
        <div className="tb-stat-grid">
          <div className="tb-stat-cell">
            <span className="tb-stat-label">全班应收总额</span>
            <strong className="tb-stat-value tb-mono">
              {paymentStats.allFinalPricesSet || paymentStats.totalReceivable > 0
                ? formatYuan(paymentStats.totalReceivable)
                : '待核价'}
            </strong>
            <small className="tb-stat-sub tb-mono">
              需缴 {paymentStats.payersTotal} 人 · 预估 {formatYuan(paymentStats.estimatedClassTotal)}
            </small>
          </div>

          <div className="tb-stat-cell tb-stat-cell-highlight">
            <span className="tb-stat-label">目前已收款（实时）</span>
            <strong className="tb-stat-value tb-text-green tb-mono">
              {formatYuan(paymentStats.totalReceived)}
            </strong>
            <small className="tb-stat-sub tb-mono">
              已核销 {paymentStats.payersVerified} / {paymentStats.payersTotal} 人（{verifiedPct}%）
            </small>
          </div>

          <div className="tb-stat-cell">
            <span className="tb-stat-label">待核对金额</span>
            <strong className="tb-stat-value tb-text-amber tb-mono">
              {formatYuan(paymentStats.totalPendingReview)}
            </strong>
            <small className="tb-stat-sub tb-mono">{paymentStats.payersSubmitted} 人已提交凭证</small>
          </div>

          <div className="tb-stat-cell">
            <span className="tb-stat-label">未缴费金额</span>
            <strong className="tb-stat-value tb-mono">
              {formatYuan(paymentStats.totalUnpaid)}
            </strong>
            <small className="tb-stat-sub tb-mono">
              未缴 {paymentStats.payersUnpaid} 人
              {paymentStats.payersIssue > 0 ? ` · 异常 ${paymentStats.payersIssue} 人` : ''}
            </small>
          </div>
        </div>

        <div className="tb-progress-wrap">
          <div className="tb-progress-track" role="progressbar" aria-valuenow={verifiedPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="tb-progress-verified" style={{ width: `${verifiedPct}%` }} />
            <div className="tb-progress-pending" style={{ width: `${pendingPct}%` }} />
          </div>
          <div className="tb-progress-legend">
            <span>
              <i className="tb-legend-dot is-green" />
              已核销 {verifiedPct}%
            </span>
            <span>
              <i className="tb-legend-dot is-amber" />
              待核对 {pendingPct}%
            </span>
          </div>
        </div>
      </section>

      {/* Student Payment Panel */}
      <section
        className={`tb-card tb-student-pay ${myOrder.bookIds.length === 0 ? 'tb-student-pay-compact' : ''}`}
        aria-label="我的缴费"
      >
        <div
          className={`tb-student-pay-head ${myOrder.bookIds.length === 0 ? 'is-single-row' : ''}`}
        >
          <div className="tb-inline-head">
            <h2 className="tb-section-title">
              <Receipt size={16} aria-hidden />
              我的教材费结算
            </h2>
            <span className="tb-inline-meta">
              {myOrder.bookIds.length === 0 ? (
                myIsExempt ? (
                  '已选全部不订 · 应付 ¥0.00 · 无需提交'
                ) : (
                  '尚未填报选书 · 应付 ¥0.00 · 无需提交'
                )
              ) : (
                <>
                  已订 <strong className="tb-mono">{myOrder.bookIds.length}</strong> 本
                  {myOrder.paymentVerifiedAt
                    ? ` · 核销于 ${formatDateTime(myOrder.paymentVerifiedAt)}`
                    : myOrder.paymentSubmittedAt
                      ? ` · 提交于 ${formatDateTime(myOrder.paymentSubmittedAt)}`
                      : ''}
                </>
              )}
            </span>
          </div>
          <span
            className={`tb-tag tb-tag-${
              myIsExempt ? 'blue' : myIsUnresponded ? 'dashed' : myStatusMeta.tone
            }`}
          >
            {myIsExempt ? '无需缴费' : myIsUnresponded ? '未填报' : myStatusMeta.label}
          </span>
        </div>

        {myOrder.bookIds.length > 0 && (
          <div className="tb-pay-grid">
            {/* Left column: amount, copy actions, QR & direct jump */}
            <div className="tb-pay-left">
              <div className="tb-payable-box">
                <span className="tb-stat-label">应付总额</span>
                {myOrder.payableAmount !== null ? (
                  <strong className="tb-payable-amount tb-mono">
                    {formatYuan(myOrder.payableAmount)}
                  </strong>
                ) : (
                  <div className="tb-payable-pending">
                    <strong>等待班委录入最终结算单价</strong>
                    <span className="tb-muted tb-mono">
                      当前预估折后参考：{formatYuan(myOrder.estimatedTotal)}
                      {myOrder.estimatedHasUnpriced ? '（含未定价书目）' : ''}
                    </span>
                  </div>
                )}

                <div className="tb-copy-chips">
                  {myOrder.payableAmount !== null && (
                    <button
                      type="button"
                      className="tb-btn tb-btn-sm"
                      onClick={() =>
                        void copyText(
                          myOrder.payableAmount!.toFixed(2),
                          `已复制应付金额 ${myOrder.payableAmount!.toFixed(2)}`,
                        )
                      }
                    >
                      <Copy size={13} aria-hidden />
                      复制金额
                    </button>
                  )}
                  <button
                    type="button"
                    className="tb-btn tb-btn-sm"
                    onClick={() => void copyText(remarkText, `已复制备注：${remarkText}`)}
                  >
                    <Copy size={13} aria-hidden />
                    复制备注（{remarkText}）
                  </button>
                </div>
              </div>

              {campaign.paymentNote && (
                <div className="tb-callout tb-callout-info">
                  <AlertCircle size={15} className="tb-callout-icon" aria-hidden />
                  <div className="tb-callout-body">{campaign.paymentNote}</div>
                </div>
              )}

              {myOrder.paymentNote && (
                <div
                  className={`tb-callout ${myOrder.paymentStatus === 'issue' ? 'tb-callout-red' : 'tb-callout-amber'}`}
                >
                  <AlertCircle size={15} className="tb-callout-icon" aria-hidden />
                  <div className="tb-callout-body">
                    <strong>班委核对备注：</strong>
                    {myOrder.paymentNote}
                  </div>
                </div>
              )}

              {/* QR Display & Mobile Direct WeChat / Alipay Jump */}
              <div className="tb-qr-block">
                <p className="tb-qr-tip">
                  微信内长按识别二维码；手机浏览器先保存收款码，点下方按钮直跳微信扫一扫
                </p>

                {wechatQr || alipayQr ? (
                  <div className="tb-qr-cards">
                    {wechatQr && (
                      <div className="tb-qr-card">
                        <span className="tb-qr-label">微信收款码</span>
                        <button
                          type="button"
                          className="tb-qr-img-btn"
                          onClick={() =>
                            onPreview({
                              url: wechatQr,
                              title: '微信收款码',
                              badge: '点击右上角或长按保存',
                              downloadName: `${campaign.title}-微信收款码.png`,
                            })
                          }
                        >
                          <img src={wechatQr} alt="微信收款码" className="tb-qr-img" />
                        </button>
                      </div>
                    )}
                    {alipayQr && (
                      <div className="tb-qr-card">
                        <span className="tb-qr-label">支付宝收款码</span>
                        <button
                          type="button"
                          className="tb-qr-img-btn"
                          onClick={() =>
                            onPreview({
                              url: alipayQr,
                              title: '支付宝收款码',
                              badge: '收款码',
                              downloadName: `${campaign.title}-支付宝收款码.png`,
                            })
                          }
                        >
                          <img src={alipayQr} alt="支付宝收款码" className="tb-qr-img" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="tb-qr-empty">
                    <QrCode size={22} aria-hidden />
                    <span>班委尚未上传收款码，请等待上传或按班群通知缴费</span>
                  </div>
                )}

                <div className="tb-pay-jump-actions">
                  <button
                    type="button"
                    className="tb-btn tb-btn-wechat"
                    onClick={() => void handleCopyAndOpenWechat()}
                  >
                    <ExternalLink size={14} aria-hidden />
                    复制金额并打开微信
                  </button>

                  {wechatQr && (
                    <button
                      type="button"
                      className="tb-btn"
                      onClick={() =>
                        void downloadImageUrl(wechatQr, `${campaign.title}-微信收款码.png`)
                      }
                    >
                      <Download size={14} aria-hidden />
                      保存收款码
                    </button>
                  )}

                  {alipayQr && (
                    <>
                      <button
                        type="button"
                        className="tb-btn tb-btn-alipay"
                        onClick={handleOpenAlipay}
                      >
                        <ExternalLink size={14} aria-hidden />
                        打开支付宝扫一扫
                      </button>
                      {!wechatQr && (
                        <button
                          type="button"
                          className="tb-btn"
                          onClick={() =>
                            void downloadImageUrl(alipayQr, `${campaign.title}-支付宝收款码.png`)
                          }
                        >
                          <Download size={14} aria-hidden />
                          保存支付宝收款码
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right column: Upload payment screenshot */}
            <div className="tb-pay-right">
              <h3 className="tb-subsection-title">上传付款凭证</h3>
              <p className="tb-section-sub">
                完成转账后上传付款截图，班委核对无误即会更新为「已核销」。
              </p>

              <input
                ref={proofInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />

              <div className="tb-proof-box">
                {proofPreview || existingProofUrl ? (
                  <div className="tb-proof-preview-wrap">
                    <button
                      type="button"
                      className="tb-proof-thumb-btn"
                      onClick={() => {
                        const url = proofPreview ?? existingProofUrl
                        if (url) {
                          onPreview({
                            url,
                            title: `${myOrder.name} 的付款凭证`,
                            badge: proofPreview ? '待提交预览' : '已上传凭证',
                            downloadName: `${myOrder.sid}-付款凭证.png`,
                          })
                        }
                      }}
                    >
                      <img
                        src={proofPreview ?? existingProofUrl ?? ''}
                        alt="付款凭证预览"
                        className="tb-proof-thumb"
                      />
                    </button>
                    <div className="tb-proof-meta">
                      <span>{proofFile ? proofFile.name : '已上传付款截图'}</span>
                      <button
                        type="button"
                        className="tb-btn tb-btn-sm"
                        onClick={() => proofInputRef.current?.click()}
                      >
                        <Upload size={13} aria-hidden />
                        更换截图
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="tb-proof-drop"
                    onClick={() => proofInputRef.current?.click()}
                  >
                    <ImageIcon size={20} aria-hidden />
                    <span>点击选择付款截图（PNG / JPG / WebP）</span>
                  </button>
                )}
              </div>

              <label className="tb-field">
                <span>转账说明 / 单号（选填）</span>
                <input
                  type="text"
                  maxLength={120}
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="例如：微信转账已备注，尾号 1234"
                />
              </label>

              <button
                type="button"
                className="tb-btn tb-btn-primary tb-w-full"
                disabled={submitMut.isPending}
                onClick={() => void handleSubmitProof()}
              >
                {submitMut.isPending
                  ? '提交中…'
                  : myOrder.paymentStatus === 'submitted' || myOrder.paymentStatus === 'verified'
                    ? '重新提交付款凭证'
                    : '提交付款凭证'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Committee Payment Console */}
      {canManage && (
        <section className="tb-card tb-console-section" aria-label="班委收款对账台">
          <div className="tb-console-head">
            <h2 className="tb-section-title">班委收款对账台</h2>

            <div className="tb-console-actions">
              <input
                ref={wechatQrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) uploadQrMut.mutate({ channel: 'wechat', file })
                  e.target.value = ''
                }}
              />
              <input
                ref={alipayQrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) uploadQrMut.mutate({ channel: 'alipay', file })
                  e.target.value = ''
                }}
              />

              <button
                type="button"
                className="tb-btn tb-btn-sm"
                disabled={uploadQrMut.isPending}
                onClick={() => wechatQrInputRef.current?.click()}
              >
                <QrCode size={13} aria-hidden />
                {wechatQr ? '更新微信码' : '上传微信码'}
              </button>
              <button
                type="button"
                className="tb-btn tb-btn-sm"
                disabled={uploadQrMut.isPending}
                onClick={() => alipayQrInputRef.current?.click()}
              >
                <QrCode size={13} aria-hidden />
                {alipayQr ? '更新支付宝码' : '上传支付宝码'}
              </button>
              <button
                type="button"
                className="tb-btn tb-btn-sm tb-btn-primary"
                onClick={onOpenBatchPrices}
              >
                批量录入最终单价
              </button>
              <button
                type="button"
                className="tb-btn tb-btn-sm"
                disabled={exporting}
                onClick={() => void handleExportPayment()}
              >
                <FileSpreadsheet size={13} aria-hidden />
                {exporting ? '导出中…' : '导出收款对账表 CSV'}
              </button>
            </div>
          </div>

          <div className="tb-toolbar">
            <div className="tb-filter-pills">
              {(
                [
                  ['all', `全部 (${members?.length ?? 0})`],
                  ['submitted', `待核对 (${paymentStats.payersSubmitted})`],
                  ['unpaid', `未缴费 (${paymentStats.payersUnpaid})`],
                  ['verified', `已核销 (${paymentStats.payersVerified})`],
                  ['issue', `异常 (${paymentStats.payersIssue})`],
                  ['exempt', `无需缴费 (${exemptCount})`],
                  ...(unrespondedCount > 0
                    ? ([['unresponded', `未填报 (${unrespondedCount})`]] as const)
                    : []),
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
            <table className="tb-table tb-pay-table">
              <thead>
                <tr>
                  <th>同学</th>
                  <th>本数</th>
                  <th>应付</th>
                  <th>实收核销 (元)</th>
                  <th>付款凭证 / 说明</th>
                  <th>状态</th>
                  <th>班委备注</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((m) => {
                  const meta = PAYMENT_STATUS_META[m.paymentStatus]
                  const draft = getRowDraft(m)
                  const proofUrl = resolveUploadedUrl(m.paymentProofUrl)
                  const isZeroOrder = m.bookIds.length === 0
                  const isExempt = (m.responded && isZeroOrder) || m.paymentStatus === 'exempt'
                  const isUnresponded = !m.responded && isZeroOrder
                  const statusLabel = isExempt
                    ? '无需缴费'
                    : isUnresponded
                      ? '未填报'
                      : meta.label
                  const statusTone = isExempt ? 'blue' : isUnresponded ? 'dashed' : meta.tone

                  return (
                    <tr key={m.sid}>
                      <td>
                        <div className="tb-cell-title">{m.name}</div>
                        <div className="tb-cell-sub tb-mono">{m.sid}</div>
                      </td>
                      <td className="tb-mono">{m.bookIds.length}</td>
                      <td className="tb-mono">
                        {isZeroOrder ? (
                          <span className="tb-muted">¥0.00</span>
                        ) : m.payableAmount !== null ? (
                          formatYuan(m.payableAmount)
                        ) : (
                          '待核价'
                        )}
                      </td>
                      <td>
                        {isZeroOrder ? (
                          <span className="tb-muted">—</span>
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="tb-inline-input tb-w-24 tb-mono"
                            value={draft.paid}
                            onChange={(e) => setRowField(m, 'paid', e.target.value)}
                            aria-label={`${m.name} 实收金额`}
                          />
                        )}
                      </td>
                      <td>
                        <div className="tb-proof-cell">
                          {proofUrl && (
                            <button
                              type="button"
                              className="tb-mini-proof-btn"
                              onClick={() =>
                                onPreview({
                                  url: proofUrl,
                                  title: `${m.name} (${m.sid}) 付款凭证`,
                                  subtitle: m.paymentRef || undefined,
                                  badge: statusLabel,
                                  downloadName: `${m.sid}-${m.name}-凭证.png`,
                                })
                              }
                            >
                              <img src={proofUrl} alt={`${m.name} 凭证`} />
                            </button>
                          )}
                          <div className="tb-proof-cell-text">
                            {m.paymentRef ? (
                              <span title={m.paymentRef}>{m.paymentRef}</span>
                            ) : proofUrl ? (
                              <span className="tb-muted">已传图</span>
                            ) : isZeroOrder ? (
                              <span className="tb-muted">无需提交</span>
                            ) : (
                              <span className="tb-muted">未提交</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`tb-tag tb-tag-${statusTone}`}>{statusLabel}</span>
                      </td>
                      <td>
                        <input
                          type="text"
                          maxLength={255}
                          className="tb-inline-input tb-w-36"
                          value={draft.note}
                          placeholder="选填备注"
                          onChange={(e) => setRowField(m, 'note', e.target.value)}
                          aria-label={`${m.name} 班委备注`}
                        />
                      </td>
                      <td>
                        {!isZeroOrder && (
                          <div className="tb-row-actions">
                            <button
                              type="button"
                              className="tb-btn tb-btn-xs tb-btn-confirm"
                              disabled={verifyMut.isPending}
                              onClick={() => void handleVerifyAction(m, 'verified')}
                            >
                              <CheckCircle2 size={12} aria-hidden />
                              确认收款
                            </button>
                            {m.paymentStatus !== 'issue' ? (
                              <button
                                type="button"
                                className="tb-btn tb-btn-xs tb-btn-ghost"
                                disabled={verifyMut.isPending}
                                onClick={() => void handleVerifyAction(m, 'issue')}
                              >
                                标异常
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="tb-btn tb-btn-xs tb-btn-ghost"
                                disabled={verifyMut.isPending}
                                onClick={() => void handleVerifyAction(m, 'unpaid')}
                              >
                                重置未缴
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {filteredMembers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="tb-table-empty">
                      没有匹配的同学记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
