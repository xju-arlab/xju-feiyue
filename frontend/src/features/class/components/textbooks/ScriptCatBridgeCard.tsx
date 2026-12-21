import { CheckCircle2, Download, ExternalLink, Plug } from 'lucide-react'

import { CXG_LOGIN_URL, CXG_SCRIPT_URL, useCxgBridgeVersion } from './helpers'

type Props = {
  cxgAccount?: string | null | undefined
  cxgRosterCount?: number | undefined
}

export function ScriptCatBridgeCard({ cxgAccount, cxgRosterCount = 0 }: Props) {
  const version = useCxgBridgeVersion()

  return (
    <section className="tb-card tb-bridge-card" aria-label="畅想谷同步脚本状态">
      <div className="tb-bridge-main">
        <div className="tb-bridge-icon" aria-hidden>
          {version ? <CheckCircle2 size={18} /> : <Plug size={18} />}
        </div>
        <div className="tb-bridge-info">
          <div className="tb-bridge-title-row">
            <strong>畅想谷教材同步脚本（ScriptCat / Tampermonkey）</strong>
            {version ? (
              <span className="tb-tag tb-tag-green tb-mono">已安装 v{version}</span>
            ) : (
              <span className="tb-tag tb-tag-muted">未检测到插件</span>
            )}
          </div>
          <p className="tb-bridge-desc">
            安装脚本后，在畅想谷班长端页面可一键将书单、官方封面、样章与名单同步到飞跃，并自动核对回填同学选书勾选。
            {cxgAccount ? (
              <span className="tb-bridge-sync-meta">
                {' '}
                · 已关联账号 <code className="tb-mono">{cxgAccount}</code>
                {cxgRosterCount > 0 ? `（畅想谷名单 ${cxgRosterCount} 人）` : ''}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      <div className="tb-bridge-actions">
        <a
          href={CXG_SCRIPT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tb-btn tb-btn-sm"
        >
          <Download size={13} aria-hidden />
          {version ? '更新脚本' : '安装同步脚本'}
        </a>
        <a
          href={CXG_LOGIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="tb-btn tb-btn-sm tb-btn-primary"
        >
          <ExternalLink size={13} aria-hidden />
          打开畅想谷班长端
        </a>
      </div>
    </section>
  )
}
