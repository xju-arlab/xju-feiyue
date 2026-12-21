import { CheckCircle2, Download, ExternalLink, Loader2, Plug } from 'lucide-react'

import { CXG_LOGIN_URL, CXG_SCRIPT_URL, CXG_SCRIPT_VERSION, useCxgBridge } from './helpers'

type Props = {
  cxgAccount?: string | null | undefined
  cxgRosterCount?: number | undefined
  syncWatching?: boolean | undefined
  onOpenChangxianggu?: (() => void) | undefined
}

export function ScriptCatBridgeCard({
  cxgAccount,
  cxgRosterCount = 0,
  syncWatching = false,
  onOpenChangxianggu,
}: Props) {
  const { version, isOutdated, watching, startWatching } = useCxgBridge()
  const isReady = Boolean(version && !isOutdated)

  return (
    <section className="tb-card tb-bridge-card" aria-label="畅想谷同步脚本状态">
      <div className="tb-bridge-main">
        <div className="tb-bridge-icon" aria-hidden>
          {isReady ? (
            <CheckCircle2 size={18} />
          ) : watching ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <Plug size={18} />
          )}
        </div>
        <div className="tb-bridge-info">
          <div className="tb-bridge-title-row">
            <strong>畅想谷教材同步脚本（ScriptCat / Tampermonkey）</strong>
            {isReady ? (
              <span className="tb-tag tb-tag-green tb-mono">已安装 v{version}</span>
            ) : watching ? (
              <span className="tb-tag tb-tag-blue">等待安装确认…</span>
            ) : isOutdated ? (
              <span className="tb-tag tb-tag-amber tb-mono">
                当前 v{version} · 可更新 v{CXG_SCRIPT_VERSION}
              </span>
            ) : (
              <span className="tb-tag tb-tag-muted">未检测到插件</span>
            )}
            {syncWatching && (
              <span className="tb-tag tb-tag-blue">
                <Loader2 size={11} className="animate-spin" aria-hidden />
                监听同步中…
              </span>
            )}
            {cxgAccount ? (
              <span className="tb-tag tb-tag-muted tb-mono">
                {cxgAccount}
                {cxgRosterCount > 0 ? ` · ${cxgRosterCount}人` : ''}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="tb-bridge-actions">
        <a
          href={CXG_SCRIPT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tb-btn tb-btn-sm"
          onClick={startWatching}
        >
          <Download size={13} aria-hidden />
          {version ? (isOutdated ? `更新至 v${CXG_SCRIPT_VERSION}` : '重装 / 更新脚本') : '安装同步脚本'}
        </a>
        <a
          href={CXG_LOGIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tb-btn tb-btn-sm tb-btn-primary"
          onClick={() => onOpenChangxianggu?.()}
        >
          <ExternalLink size={13} aria-hidden />
          打开畅想谷班长端
        </a>
      </div>
    </section>
  )
}
