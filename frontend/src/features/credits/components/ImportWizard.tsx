import { useEffect, useState } from 'react'
import {
  Check,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/cn'
import {
  IMPORT_USERJS_URL,
  IMPORTER_VERSION,
  JWXT_LOGIN_URL,
  SCRIPTCAT_HOME_URL,
} from '../lib/bookmarklet'
import {
  detectInstallState,
  getImporterKind,
  getImporterVersion,
  isImporterInstalled,
  isImporterOutdated,
  type InstallState,
} from '../lib/userscriptManager'

const STATE_STEP: Record<InstallState, number> = {
  none: 0,
  manager: 1,
  outdated: 1,
  ready: 2,
}
const POLL_MS = 2500

/**
 * 「从教务系统导入」引导向导。自动检测管理器、脚本安装与版本号，但**绝不阻塞**：
 *   ① 安装用户脚本管理器（推荐脚本猫，也支持篡改猴/暴力猴）
 *   ② 安装或更新「导入飞跃」脚本（低于 IMPORTER_VERSION 时自动停在此步引导更新）
 *   ③ 去 WebVPN 导出 + 引导点右下角「导入飞跃」按钮
 */
export function ImportWizard({
  open,
  onOpenChange,
  onGoExport,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 用户点「打开 WebVPN」时调用：开始等待回传（同时仍由可见性轮询兜底）。 */
  onGoExport: () => void
}) {
  const [state, setState] = useState<InstallState | null>(null)
  const [installedVersion, setInstalledVersion] = useState<string | null>(null)
  const [importerKind, setImporterKind] = useState<
    'extension' | 'userscript' | null
  >(null)

  const advance = (to: InstallState) =>
    setState((prev) => {
      if (!prev) return to
      if (prev === 'outdated' && to === 'ready') return 'ready'
      return STATE_STEP[to] < STATE_STEP[prev] ? prev : to
    })

  useEffect(() => {
    if (!open) {
      setState(null)
      return
    }
    let alive = true
    const syncMeta = () => {
      setInstalledVersion(getImporterVersion())
      setImporterKind(getImporterKind())
    }
    const full = () => {
      syncMeta()
      void detectInstallState().then((s) => {
        if (alive) {
          syncMeta()
          advance(s)
        }
      })
    }
    const cheap = () => {
      if (!alive || !isImporterInstalled()) return
      syncMeta()
      advance(isImporterOutdated() ? 'outdated' : 'ready')
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') full()
    }
    const onReady = () => {
      if (!alive) return
      syncMeta()
      advance(isImporterOutdated() ? 'outdated' : 'ready')
    }
    full()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('feiyue:importer-ready', onReady)
    const timer = window.setInterval(cheap, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('feiyue:importer-ready', onReady)
    }
  }, [open])

  const openTab = (url: string) => window.open(url, '_blank', 'noreferrer')
  const cur = state ? STATE_STEP[state] : -1
  const isOutdated = state === 'outdated'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>从教务系统自动导入成绩单</DialogTitle>
          <DialogDescription>
            用你已登录的教务会话在网页里导出成绩单与选课结果并回传，全程不碰密码。按下面的引导走，装好一步自动跳下一步（也可手动点「下一步」）。
          </DialogDescription>
        </DialogHeader>

        <ol className="flex flex-col gap-3">
          <Step
            index={0}
            cur={cur}
            title="安装用户脚本管理器"
            detecting={state === null}
          >
            <p className="text-text-muted">
              需要一个用户脚本管理器在教务系统页注入导出按钮。推荐
              <strong className="text-text">脚本猫</strong>（也支持篡改猴 / 暴力猴）。
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="sm" onClick={() => openTab(SCRIPTCAT_HOME_URL)}>
                <ExternalLink aria-hidden /> 打开脚本猫官网
              </Button>
              <button
                type="button"
                onClick={() => advance('manager')}
                className="text-xs text-text-faint hover:text-text-muted hover:underline"
              >
                我已装好管理器，下一步
              </button>
            </div>
            <p className="text-text-faint">
              装脚本猫 / 暴力猴会自动识别并跳下一步；用篡改猴请点「下一步」。
            </p>
          </Step>

          <Step
            index={1}
            cur={cur}
            title={
              isOutdated
                ? `更新「导入飞跃」（当前 ${installedVersion ? `v${installedVersion}` : '旧版'} → v${IMPORTER_VERSION}）`
                : '安装「导入飞跃」脚本'
            }
          >
            {isOutdated ? (
              <>
                <div className="rounded-md bg-bg-subtle px-3 py-2 text-text-muted">
                  检测到你正在使用旧版
                  {importerKind === 'extension' ? '本地扩展' : '脚本'}（
                  {installedVersion ? `v${installedVersion}` : '未上报版本号'}
                  ），新版 <strong className="text-text">v{IMPORTER_VERSION}</strong>{' '}
                  修复了教务选课 GBK 中文乱码，支持自动区分「本学期在修」与「下学期已选」。
                </div>
                {importerKind === 'extension' ? (
                  <>
                    <p className="text-text-muted">
                      若使用本地解压缩扩展：请拉取最新代码后在{' '}
                      <code className="rounded bg-bg-subtle px-1 py-0.5 text-[11px]">
                        chrome://extensions
                      </code>{' '}
                      点刷新，再刷新本页；也可直接改用自动更新的用户脚本。
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => window.location.reload()}
                      >
                        <RefreshCw aria-hidden /> 我已刷新扩展，重新检测
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openTab(
                            new URL(IMPORT_USERJS_URL, location.origin).href,
                          )
                        }
                      >
                        <Download aria-hidden /> 安装用户脚本
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Button
                      size="sm"
                      onClick={() =>
                        openTab(
                          new URL(IMPORT_USERJS_URL, location.origin).href,
                        )
                      }
                    >
                      <Download aria-hidden /> 一键更新到 v{IMPORTER_VERSION}
                    </Button>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="text-xs text-text-faint hover:text-text-muted hover:underline"
                    >
                      更新完点此刷新检测
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => advance('ready')}
                  className="self-start text-xs text-text-faint hover:text-text-muted hover:underline"
                >
                  暂不更新，直接去导出
                </button>
              </>
            ) : (
              <>
                <p className="text-text-muted">
                  点下面按钮，管理器会弹出安装确认，点【安装】即可（以后自动更新）。
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Button
                    size="sm"
                    onClick={() =>
                      openTab(new URL(IMPORT_USERJS_URL, location.origin).href)
                    }
                  >
                    <Download aria-hidden /> 安装脚本（v{IMPORTER_VERSION}）
                  </Button>
                  <button
                    type="button"
                    onClick={() => advance('ready')}
                    className="text-xs text-text-faint hover:text-text-muted hover:underline"
                  >
                    已安装，下一步
                  </button>
                </div>
                <p className="text-text-faint">安装完成后点「下一步」去导出。</p>
              </>
            )}
          </Step>

          <Step index={2} cur={cur} title="去 WebVPN 导出成绩单">
            <p className="text-text-muted">打开 WebVPN 并登录，然后：</p>
            <ol className="ml-4 list-decimal space-y-1 text-text-muted">
              <li>进入「本科生教学管理」页面；</li>
              <li>
                点页面<strong className="text-text">右下角</strong>的按钮
                <span className="mx-1 inline-flex items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-2 py-0.5 align-middle text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <Download className="size-3" aria-hidden />
                  导入飞跃
                </span>
                ；
              </li>
              <li>
                回到<strong className="text-text">本页面</strong>，报告会自动出现。
              </li>
            </ol>
            <Button
              size="sm"
              onClick={() => {
                openTab(JWXT_LOGIN_URL)
                onGoExport()
              }}
            >
              <ExternalLink aria-hidden /> 打开 WebVPN
            </Button>
          </Step>
        </ol>

        {cur < 2 && !isOutdated && (
          <div className="flex items-center gap-2 border-t border-border pt-3 text-xs text-text-faint">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
            </span>
            正在自动检测脚本猫 / 暴力猴…装好会自动跳转；用篡改猴的话装好直接点「下一步」。
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** 单个步骤行：序号/对勾 + 标题 + 仅当前步展开内容。 */
function Step({
  index,
  cur,
  title,
  detecting,
  children,
}: {
  index: number
  cur: number
  title: string
  detecting?: boolean
  children: React.ReactNode
}) {
  const done = cur > index
  const active = cur === index
  return (
    <li className="flex gap-3">
      <span
        className={cn(
          'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
          done &&
            'border-emerald-600/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
          active && 'border-text bg-text text-bg',
          !done && !active && 'border-border text-text-faint',
        )}
      >
        {done ? (
          <Check className="size-3.5" aria-hidden />
        ) : active && detecting ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          index + 1
        )}
      </span>
      <div className="flex-1 pb-1">
        <p
          className={cn(
            'text-sm font-medium',
            active ? 'text-text' : 'text-text-muted',
          )}
        >
          {title}
        </p>
        {active && (
          <div className="mt-2 flex flex-col gap-2 text-xs">{children}</div>
        )}
      </div>
    </li>
  )
}
