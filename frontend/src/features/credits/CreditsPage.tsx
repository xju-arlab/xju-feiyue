import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { AutoImportButton } from './components/AutoImportButton'
import { CreditSummary } from './components/CreditSummary'
import { MajorElectiveSection } from './components/MajorElectiveSection'
import { ModuleCard } from './components/ModuleCard'
import { RequirementChecklist } from './components/RequirementChecklist'
import { UploadCard } from './components/UploadCard'
import {
  extractTranscriptMeta,
  parseAllCourses,
  parseTranscript,
} from './lib/parseTranscript'
import { loadTextItems } from './lib/pdf'
import { buildMajorElectiveReport, buildReport, fmtCredit } from './lib/rules'
import { fetchStashedTranscript } from './lib/stash'
import type {
  CreditReport,
  ImportPhase,
  MajorElectiveReport,
  SelectionSnapshot,
  TranscriptMeta,
} from './types'

const POLL_MS = 2500
const TIMEOUT_MS = 180_000

type ActiveView = 'gened' | 'major'

/** 学分统计页：上传/自动导入成绩单与选课结果 → 通识选修 + 2024/2025 计科专业选修双视图自查。 */
export function CreditsPage() {
  const [report, setReport] = useState<CreditReport | null>(null)
  const [majorReport, setMajorReport] = useState<MajorElectiveReport | null>(
    null,
  )
  const [meta, setMeta] = useState<TranscriptMeta | null>(null)
  const [activeView, setActiveView] = useState<ActiveView>('gened')
  const [fileName, setFileName] = useState('')
  // parsing：手动上传的解析中（UploadCard 转圈）；phase：自动导入按钮的全程动画状态。
  const [parsing, setParsing] = useState(false)
  const [phase, setPhase] = useState<ImportPhase>('idle')

  const busyRef = useRef(false) // 取件/解析进行中，防并发双取（取后即删）。
  const waitingRef = useRef(false) // 主动轮询中（点按钮后）。
  const deadlineRef = useRef(0)

  // 解析一份 PDF（及可选的选课结果快照）。fromAuto=true 走自动导入动画，=false 走手动上传。
  const parse = useCallback(
    async (
      file: File,
      fromAuto: boolean,
      selection: SelectionSnapshot | null = null,
    ) => {
      if (fromAuto) setPhase('received')
      else setParsing(true)
      try {
        const pages = await loadTextItems(file)
        const allCourses = parseAllCourses(pages)
        const genEdRecords = parseTranscript(pages)
        if (allCourses.length === 0) {
          toast.error('未解析到课程记录', {
            description: '请确认上传《学生成绩明细》PDF',
            style: { width: 'max-content', minWidth: 220, maxWidth: 340 },
          })
          if (fromAuto) setPhase('error')
          return
        }
        const parsedMeta = extractTranscriptMeta(pages)
        const nextGenEd = buildReport(genEdRecords, selection)
        const nextMajor = buildMajorElectiveReport(allCourses, selection)

        setReport(nextGenEd)
        setMajorReport(nextMajor)
        setMeta(parsedMeta)
        setFileName(file.name)

        const parts = [
          `通识 ${genEdRecords.length} 门`,
          `专业 ${nextMajor.courses.length} 门`,
        ]
        if (selection && selection.courses.length > 0) {
          parts.push(`选课 ${selection.courses.length} 门`)
        }
        toast.success('成绩单已解析', {
          description: parts.join(' · '),
          style: { width: 'max-content', minWidth: 220, maxWidth: 360 },
        })
        if (fromAuto) setPhase('idle')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'PDF 解析失败')
        if (fromAuto) setPhase('error')
      } finally {
        if (!fromAuto) setParsing(false)
      }
    },
    [],
  )

  const onManualFile = useCallback(
    (file: File) => {
      void parse(file, false, null)
    },
    [parse],
  )

  // 取回一次后端暂存件（扩展刚回传的成绩单 + 选课结果）；取到→解析。busyRef 防并发双取。
  const pickup = useCallback(async (): Promise<boolean> => {
    if (busyRef.current) return false
    busyRef.current = true
    try {
      const bundle = await fetchStashedTranscript()
      if (!bundle) return false
      waitingRef.current = false // 取到即停主动轮询
      await parse(bundle.file, true, bundle.selection)
      return true
    } catch {
      return false
    } finally {
      busyRef.current = false
    }
  }, [parse])

  // 被动取回：进页面 / 切回本标签页（可见或聚焦）时静默探一次；无暂存件就空跑。
  useEffect(() => {
    let alive = true
    const check = () => {
      if (!alive || document.visibilityState !== 'visible') return
      void pickup()
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [pickup])

  // 主动轮询：点「从教务系统自动导入」后，留在本标签页也能等到回传；带超时。
  const startImport = useCallback(() => {
    waitingRef.current = true
    deadlineRef.current = Date.now() + TIMEOUT_MS
    setPhase('waiting')
    const tick = async () => {
      if (!waitingRef.current) return
      if (Date.now() > deadlineRef.current) {
        waitingRef.current = false
        setPhase('error')
        return
      }
      const got = await pickup()
      if (!got && waitingRef.current) window.setTimeout(tick, POLL_MS)
    }
    window.setTimeout(tick, POLL_MS)
  }, [pickup])

  useEffect(
    () => () => {
      waitingRef.current = false
    },
    [],
  )

  const hasResult = Boolean(report && majorReport)

  return (
    <section
      data-page="credits"
      className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-10"
    >
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold text-text">
            学分统计
          </h1>
          <p className="text-sm text-text-muted">
            上传成绩明细 PDF 或一键导入，自动核验通识选修与计科专业选修学分。
          </p>
        </div>
        <AutoImportButton
          phase={phase}
          onStart={startImport}
          disabled={parsing}
        />
      </header>

      {!hasResult ? (
        <UploadCard onFile={onManualFile} loading={parsing} />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-muted">
              <FileText className="size-4 shrink-0 text-text-faint" aria-hidden />
              <span className="truncate text-sm text-text">{fileName}</span>
              {meta?.major && (
                <>
                  <span className="text-text-faint" aria-hidden>
                    ·
                  </span>
                  <span>
                    {meta.major}
                    {meta.className ? ` ${meta.className}` : ''}
                  </span>
                </>
              )}
              {majorReport?.hasSelectionData && (
                <span
                  className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium"
                  style={{
                    background: 'var(--tag-kaggle-bg)',
                    color: 'var(--cat-kaggle)',
                  }}
                >
                  已同步选课结果
                </span>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReport(null)
                setMajorReport(null)
                setMeta(null)
                setFileName('')
              }}
            >
              <RotateCcw aria-hidden /> 重新上传
            </Button>
          </div>

          {/* Notion 风格底部细线视图切换 */}
          <div
            role="tablist"
            aria-label="学分自查视图"
            className="flex items-center gap-6 border-b border-border"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'gened'}
              onClick={() => setActiveView('gened')}
              className={cn(
                '-mb-px inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm transition-colors focus-visible:outline-none',
                activeView === 'gened'
                  ? 'border-text font-medium text-text'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              <span>通识选修 A–E</span>
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums"
                style={
                  report!.passed
                    ? {
                        background: 'var(--tag-tools-bg)',
                        color: 'var(--cat-tools)',
                      }
                    : {
                        background: 'var(--tag-research-bg)',
                        color: 'var(--cat-research)',
                      }
                }
              >
                {report!.passed
                  ? '达标'
                  : `${report!.failedReasons.length} 项未达标`}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'major'}
              onClick={() => setActiveView('major')}
              className={cn(
                '-mb-px inline-flex items-center gap-2 border-b-2 pb-2.5 text-sm transition-colors focus-visible:outline-none',
                activeView === 'major'
                  ? 'border-text font-medium text-text'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              <span>2024 / 2025 计科专业选修</span>
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums"
                style={
                  majorReport!.passed
                    ? {
                        background: 'var(--tag-tools-bg)',
                        color: 'var(--cat-tools)',
                      }
                    : majorReport!.projectedPassed
                      ? {
                          background: 'var(--tag-kaggle-bg)',
                          color: 'var(--cat-kaggle)',
                        }
                      : {
                          background: 'var(--tag-course-bg)',
                          color: 'var(--cat-course)',
                        }
                }
              >
                {fmtCredit(majorReport!.earnedCredits)}
                {majorReport!.inProgressCredits + majorReport!.upcomingCredits > 0
                  ? `+${fmtCredit(majorReport!.inProgressCredits + majorReport!.upcomingCredits)}`
                  : ''}
                /{majorReport!.requiredTotalCredits}
              </span>
            </button>
          </div>

          {activeView === 'gened' ? (
            <>
              <CreditSummary report={report!} />

              <div>
                <h2 className="mb-3 text-sm font-semibold text-text">
                  各模块选课明细
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {report!.modules.map((m) => (
                    <ModuleCard key={m.module} stat={m} />
                  ))}
                </div>
              </div>

              <RequirementChecklist report={report!} />
            </>
          ) : (
            <MajorElectiveSection report={majorReport!} />
          )}
        </div>
      )}
    </section>
  )
}

export default CreditsPage
