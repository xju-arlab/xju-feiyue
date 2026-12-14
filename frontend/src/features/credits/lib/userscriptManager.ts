/**
 * 检测用户脚本管理器(脚本猫/暴力猴/篡改猴)与「飞跃导入」脚本/扩展的安装与版本状态。
 * 供「从教务系统导入」引导向导决定起始步骤、自动前进，并在检测到旧版时引导更新。
 */
import { IMPORTER_VERSION } from './bookmarklet'

declare global {
  interface Window {
    __feiyueImporterReady?: boolean
    __feiyueImporterVersion?: string
  }
}

// 各商店稳定 ID —— 同一管理器在 Chrome 与 Edge 商店的 ID 不同。
const SCRIPTCAT_IDS = [
  'ndcooeababalnlpkfedmmbbbgkljhpjf', // Chrome Web Store
  'liilgpjgabokdklappibcjfablkpcekh', // Microsoft Edge Add-ons
]
const VIOLENTMONKEY_ID = 'jinjaccalgkegednnccohejagnlnfdag' // Chrome

/** 静态可访问资源 URL(能取到即代表该扩展在场)。 */
const MANAGER_PROBES = [
  ...SCRIPTCAT_IDS.map((id) => `chrome-extension://${id}/src/install.html`),
  `chrome-extension://${VIOLENTMONKEY_ID}/injected-web.js`,
]

/** 比较三段式语义版本号：a < b 返负数，a === b 返 0，a > b 返正数。 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da - db
  }
  return 0
}

/** 我们的导入脚本/扩展是否已装（仅当本次页面加载时它已运行 → 已自报）。 */
export function isImporterInstalled(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.__feiyueImporterReady === true ||
    document.documentElement.hasAttribute('data-feiyue-importer')
  )
}

/** 读取已安装的导入脚本/扩展自报的版本号；旧版未自报时返回 null。 */
export function getImporterVersion(): string | null {
  if (typeof window === 'undefined') return null
  const v =
    window.__feiyueImporterVersion ??
    document.documentElement.getAttribute('data-feiyue-importer-version')
  return v && v.trim() ? v.trim() : null
}

/** 区分当前运行的是本地浏览器扩展还是用户脚本管理器。 */
export function getImporterKind(): 'extension' | 'userscript' | null {
  if (!isImporterInstalled()) return null
  const attr = document.documentElement.getAttribute('data-feiyue-importer')
  return attr === 'extension' ? 'extension' : 'userscript'
}

/** 已安装但版本低于当前要求版本（含未自报版本号的旧版）→ 返回 true。 */
export function isImporterOutdated(
  minVersion: string = IMPORTER_VERSION,
): boolean {
  if (!isImporterInstalled()) return false
  const ver = getImporterVersion()
  if (!ver) return true
  return compareSemver(ver, minVersion) < 0
}

/** 零成本同步信号:个别管理器对"合作页面"暴露 window.external.{Tampermonkey,Violentmonkey}。 */
function managerViaExternal(): boolean {
  try {
    const ext = window.external as unknown as
      | { Tampermonkey?: unknown; Violentmonkey?: unknown }
      | undefined
    return Boolean(ext && (ext.Tampermonkey || ext.Violentmonkey))
  } catch {
    return false
  }
}

async function resourceExists(url: string, timeoutMs = 1500): Promise<boolean> {
  try {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs)
    const res = await fetch(url, { signal: ctrl.signal })
    window.clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

/** 是否检测到用户脚本管理器(脚本猫/暴力猴可靠;篡改猴探不到 → false,靠手动兜底)。 */
export async function detectManager(): Promise<boolean> {
  if (managerViaExternal()) return true
  const hits = await Promise.all(MANAGER_PROBES.map((u) => resourceExists(u)))
  return hits.some(Boolean)
}

/** 当前安装与版本进度。 */
export type InstallState = 'none' | 'manager' | 'outdated' | 'ready'

/** 综合判断：ready(已是新版) > outdated(已装但为旧版) > manager(有管理器没脚本) > none。 */
export async function detectInstallState(): Promise<InstallState> {
  if (isImporterInstalled()) {
    return isImporterOutdated() ? 'outdated' : 'ready'
  }
  return (await detectManager()) ? 'manager' : 'none'
}
