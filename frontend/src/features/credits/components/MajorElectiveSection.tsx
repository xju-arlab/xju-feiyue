import { useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Info,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import {
  CROSS_DISCIPLINARY_XLSX_NAME,
  CROSS_DISCIPLINARY_XLSX_URL,
} from '../crossDisciplinaryData'
import { fmtCredit } from '../lib/rules'
import type { CourseCreditStatus, MajorElectiveReport } from '../types'

type FilterKey = 'all' | CourseCreditStatus

const STATUS_META: Record<
  CourseCreditStatus,
  { label: string; badgeClass: string; creditClass: string }
> = {
  earned: {
    label: '已获学分',
    badgeClass:
      'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    creditClass: 'text-emerald-700 dark:text-emerald-400',
  },
  in_progress: {
    label: '在修 · 待出分',
    badgeClass:
      'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400',
    creditClass: 'text-sky-700 dark:text-sky-400',
  },
  ungraded_past: {
    label: '已选无成绩 · 疑似挂科',
    badgeClass:
      'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    creditClass: 'text-amber-700 dark:text-amber-400',
  },
  failed: {
    label: '未通过 · 0 学分',
    badgeClass: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400',
    creditClass: 'text-red-600 dark:text-red-400',
  },
}

/** 2024 / 2025 级计算机科学与技术专业选修三年级自查视图。 */
export function MajorElectiveSection({
  report,
}: {
  report: MajorElectiveReport
}) {
  const [filter, setFilter] = useState<FilterKey>('all')

  const earnedPct = Math.min(
    100,
    (report.earnedCredits / report.requiredTotalCredits) * 100,
  )
  const inProgressPct = Math.min(
    Math.max(0, 100 - earnedPct),
    (report.inProgressCredits / report.requiredTotalCredits) * 100,
  )

  const filtered =
    filter === 'all'
      ? report.courses
      : report.courses.filter((c) => c.status === filter)

  const filterTabs: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: 'all', label: '全部', count: report.courses.length },
    { key: 'earned', label: '已获学分', count: report.earnedCount },
    { key: 'in_progress', label: '当前在修', count: report.inProgressCount },
    {
      key: 'ungraded_past',
      label: '已选无成绩',
      count: report.ungradedPastCount,
    },
    { key: 'failed', label: '未通过', count: report.failedCount },
  ]

  const bannerTone = report.passed
    ? 'border-emerald-500/40 bg-emerald-500/5'
    : report.projectedPassed
      ? 'border-sky-500/40 bg-sky-500/5'
      : 'border-red-500/40 bg-red-500/5'

  return (
    <div className="flex flex-col gap-6">
      {/* 顶部总览卡片 */}
      <div className={cn('rounded-xl border p-5', bannerTone)}>
        <div className="flex items-start gap-3">
          {report.passed ? (
            <CheckCircle2
              className="mt-0.5 size-7 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden
            />
          ) : report.projectedPassed ? (
            <Clock
              className="mt-0.5 size-7 shrink-0 text-sky-600 dark:text-sky-400"
              aria-hidden
            />
          ) : (
            <XCircle
              className="mt-0.5 size-7 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-text">
              {report.passed
                ? `专业选修总学分：已修满 ${fmtCredit(report.earnedCredits)} / ${report.requiredTotalCredits} 学分`
                : report.projectedPassed
                  ? `已修 ${fmtCredit(report.earnedCredits)} 学分，含当前在修预计达标（${fmtCredit(report.projectedCredits)} / ${report.requiredTotalCredits}）`
                  : `专业选修总学分：已修 ${fmtCredit(report.earnedCredits)} / ${report.requiredTotalCredits} 学分（尚差 ${fmtCredit(report.shortfallCredits)} 学分）`}
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              {report.ruleTitle} · 含在修预计 {fmtCredit(report.projectedCredits)}{' '}
              学分
              {!report.projectedPassed &&
                report.inProgressCredits > 0 &&
                `（含在修仍差 ${fmtCredit(report.projectedShortfallCredits)} 学分）`}
            </p>
          </div>
        </div>

        {/* 双段学分进度条：绿色=已获学分，蓝色=当前在修 */}
        <div className="mt-4 space-y-1.5">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-bg-subtle">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${earnedPct}%` }}
            />
            {inProgressPct > 0 && (
              <div
                className="h-full bg-sky-500/80 transition-all"
                style={{ width: `${inProgressPct}%` }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-faint">
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-emerald-500" />
                已获学分 {fmtCredit(report.earnedCredits)}
              </span>
              {report.inProgressCredits > 0 && (
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-sky-500/80" />
                  当前在修 +{fmtCredit(report.inProgressCredits)}
                </span>
              )}
            </span>
            <span>目标：{report.requiredTotalCredits} 学分</span>
          </div>
        </div>

        {/* 四态学分统计格 */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-bg p-3">
            <p className="text-xs text-text-muted">已获学分</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {fmtCredit(report.earnedCredits)}
            </p>
            <p className="text-[11px] text-text-faint">
              {report.earnedCount} 门 · 正式计入
            </p>
          </div>
          <div className="rounded-lg border border-border bg-bg p-3">
            <p className="text-xs text-text-muted">当前在修</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums text-sky-600 dark:text-sky-400">
              +{fmtCredit(report.inProgressCredits)}
            </p>
            <p className="truncate text-[11px] text-text-faint">
              {report.hasSelectionData
                ? `${report.inProgressCount} 门${report.currentSemester ? ` · ${report.currentSemester}` : ''}`
                : '需自动导入选课结果'}
            </p>
          </div>
          <div
            className={cn(
              'rounded-lg border bg-bg p-3',
              report.ungradedPastCount > 0
                ? 'border-amber-500/50'
                : 'border-border',
            )}
          >
            <p className="text-xs text-text-muted">往期已选无成绩</p>
            <p
              className={cn(
                'mt-0.5 text-xl font-semibold tabular-nums',
                report.ungradedPastCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-text-faint',
              )}
            >
              {fmtCredit(report.ungradedPastCredits)}
            </p>
            <p className="text-[11px] text-text-faint">
              {report.ungradedPastCount} 门 · 不计学分（需核实）
            </p>
          </div>
          <div
            className={cn(
              'rounded-lg border bg-bg p-3',
              report.failedCount > 0 ? 'border-red-500/50' : 'border-border',
            )}
          >
            <p className="text-xs text-text-muted">挂科 / 0 学分</p>
            <p
              className={cn(
                'mt-0.5 text-xl font-semibold tabular-nums',
                report.failedCount > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-text-faint',
              )}
            >
              {fmtCredit(report.failedCredits)}
            </p>
            <p className="text-[11px] text-text-faint">
              {report.failedCount} 门 · 未获学分
            </p>
          </div>
        </div>

        {/* 风险预警：往期已选无成绩 / 挂科 */}
        {(report.ungradedPastCount > 0 || report.failedCount > 0) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="space-y-0.5">
              {report.ungradedPastCount > 0 && (
                <p>
                  发现 <strong>{report.ungradedPastCount}</strong> 门往期已选专业选修课（共{' '}
                  {fmtCredit(report.ungradedPastCredits)}{' '}
                  学分）在有效成绩单中查无成绩：可能是<strong>挂科未获学分</strong>
                  或成绩尚未录入，系统已按 <strong>0 学分</strong> 处理，未计入已获与预计学分。
                </p>
              )}
              {report.failedCount > 0 && (
                <p>
                  成绩单中有 <strong>{report.failedCount}</strong> 门专业选修课未通过（原{' '}
                  {fmtCredit(report.failedCredits)} 学分），获得学分为 0。
                </p>
              )}
            </div>
          </div>
        )}

        {!report.hasSelectionData && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-bg/80 px-3.5 py-2.5 text-xs text-text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              当前为手动上传成绩单，仅包含已出分课程。使用右上角「从教务系统自动导入」可一并抓取教务选课结果，自动区分当前在修课与往期无成绩风险课。
            </span>
          </div>
        )}
      </div>

      {/* 科目-学分状态明细 */}
      <Card>
        <CardHeader className="gap-3 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-text">
                专业选修科目-学分状态明细
              </h2>
              <p className="text-xs text-text-muted">
                按课程代码合并成绩单与选课结果，重修通过自动去重，不重复计分
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {filterTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={cn(
                    'rounded-md border px-2.5 py-1 text-xs transition-colors',
                    filter === tab.key
                      ? 'border-text bg-text text-bg'
                      : 'border-border bg-bg text-text-muted hover:bg-bg-hover',
                  )}
                >
                  {tab.label}
                  <span className="ml-1 opacity-75">{tab.count}</span>
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-faint">
              当前筛选条件下暂无专业选修课程
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map((item) => {
                const meta = STATUS_META[item.status]
                return (
                  <li
                    key={item.key}
                    className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-text">
                          {item.displayName}
                        </span>
                        {item.code && (
                          <span className="font-mono text-xs text-text-faint">
                            [{item.code}]
                          </span>
                        )}
                        <Badge variant="outline" className={meta.badgeClass}>
                          {meta.label}
                        </Badge>
                        {item.isCrossDisciplinary ? (
                          <Badge
                            variant="outline"
                            className="border-purple-500/40 bg-purple-500/10 text-[11px] text-purple-700 dark:text-purple-300"
                          >
                            外学院学科交叉（参考）
                            {item.offeringDept ? ` · ${item.offeringDept}` : ''}
                          </Badge>
                        ) : item.inPlan ? (
                          <Badge
                            variant="outline"
                            className="border-border text-[11px] text-text-muted"
                          >
                            进程表内
                            {item.recommendedTerm
                              ? ` · ${item.recommendedTerm}`
                              : ''}
                          </Badge>
                        ) : item.isCsOwnCourse ? (
                          <Badge
                            variant="outline"
                            className="border-border text-[11px] text-text-muted"
                          >
                            计算机学院课程（不计入学科交叉 4 学分）
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-purple-500/40 bg-purple-500/10 text-[11px] text-purple-700 dark:text-purple-300"
                          >
                            进程表外（请核对是否外学院学科交叉）
                          </Badge>
                        )}
                        {item.crossDept && (
                          <Badge
                            variant="outline"
                            className="border-purple-500/40 bg-purple-500/10 text-[11px] text-purple-700 dark:text-purple-300"
                          >
                            外年级/专业选课
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-faint">
                        {item.semester && <span>{item.semester}</span>}
                        {item.category && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{item.category}</span>
                          </>
                        )}
                        {item.grade && (
                          <>
                            <span aria-hidden>·</span>
                            <span>成绩：{item.grade}</span>
                          </>
                        )}
                        {item.statusNote && (
                          <>
                            <span aria-hidden>·</span>
                            <span
                              className={cn(
                                item.status === 'ungraded_past' &&
                                  'text-amber-700 dark:text-amber-400',
                                item.status === 'failed' &&
                                  'text-red-600 dark:text-red-400',
                              )}
                            >
                              {item.statusNote}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-left sm:text-right">
                      {item.status === 'earned' && (
                        <p
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            meta.creditClass,
                          )}
                        >
                          +{fmtCredit(item.earnedCredit)} 学分
                        </p>
                      )}
                      {item.status === 'in_progress' && (
                        <p
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            meta.creditClass,
                          )}
                        >
                          预计 +{fmtCredit(item.credit)} 学分
                        </p>
                      )}
                      {(item.status === 'ungraded_past' ||
                        item.status === 'failed') && (
                        <p
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            meta.creditClass,
                          )}
                        >
                          0 / {fmtCredit(item.credit)} 学分
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 自查核对清单（含专业内 ≥20 & 学科交叉 ≥4 且 ≥2 门人工核对提示） */}
      <section className="rounded-xl border border-border p-5">
        <h2 className="mb-3 text-sm font-semibold text-text">
          2024 / 2025 级计科专业选修核对清单
        </h2>
        <ul className="space-y-2.5 text-sm">
          <li className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              {report.passed ? (
                <CheckCircle2
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
              ) : report.projectedPassed ? (
                <Clock
                  className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
                  aria-hidden
                />
              ) : (
                <XCircle
                  className="size-4 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden
                />
              )}
              <span className="text-text">
                专业选修课程总学分 ≥ {report.requiredTotalCredits} 学分
              </span>
            </span>
            <span
              className={cn(
                'shrink-0 text-xs tabular-nums',
                report.passed
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-text-muted',
              )}
            >
              已获 {fmtCredit(report.earnedCredits)}
              {report.inProgressCredits > 0
                ? ` / 含在修 ${fmtCredit(report.projectedCredits)}`
                : ''}{' '}
              学分
            </span>
          </li>

          <li className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Info
                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <span className="text-text">
                其中：专业内选修课不低于 {report.requiredInMajorMinCredits} 学分
              </span>
            </span>
            <span className="shrink-0 text-xs text-text-faint">请手动核对</span>
          </li>

          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              {report.crossPassed ? (
                <CheckCircle2
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
              ) : report.crossProjectedPassed ? (
                <Clock
                  className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
                  aria-hidden
                />
              ) : (
                <Info
                  className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden
                />
              )}
              <span className="text-text">
                其中：外学院学科交叉课程不低于 {report.requiredCrossMinCredits}{' '}
                学分（且不少于 {report.requiredCrossMinCourses}{' '}
                门，不含计算机学院课程）
              </span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-text-muted">
              参考识别：已获 {fmtCredit(report.crossEarnedCredits)} 学分（
              {report.crossEarnedCount} 门）
              {report.crossInProgressCredits > 0
                ? ` / 含在修 ${fmtCredit(report.crossProjectedCredits)} 学分（${report.crossProjectedCount} 门）`
                : ''}
            </span>
          </li>
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg-subtle px-3.5 py-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-text">
              附件3：学科交叉课（跨专业选修课）课表（大三第一学期 · 供参考）
            </p>
            <p className="text-[11px] text-text-faint">
              包含全校各学院开设的学科交叉课；计科专业须选非计算机学院课程，在教务「选课(外年级/专业)」选课。
            </p>
          </div>
          <a
            href={CROSS_DISCIPLINARY_XLSX_URL}
            download={CROSS_DISCIPLINARY_XLSX_NAME}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-bg-hover"
          >
            <Download className="size-3.5" aria-hidden />
            下载 Excel 课表
          </a>
        </div>

        <div className="mt-4 space-y-1.5 border-t border-border pt-3">
          {report.advisoryNotes.map((n) => (
            <p
              key={n}
              className="flex items-start gap-2 text-xs text-text-faint"
            >
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{n}</span>
            </p>
          ))}
        </div>
      </section>

      {/* 可折叠：2024/2025 计科专业内选修指导性教学进程表对照（20 门） */}
      <details className="group rounded-xl border border-border">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold text-text hover:bg-bg-subtle">
          <span className="flex items-center gap-2">
            <BookOpen className="size-4 text-text-muted" aria-hidden />
            <span>
              2024 / 2025 级计科专业内选修进程表对照（{report.planCourses.length}{' '}
              门）
            </span>
          </span>
          <ChevronDown
            className="size-4 text-text-muted transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="border-t border-border px-5 py-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-text-faint">
                  <th className="py-2 pr-3 font-medium">课程编号</th>
                  <th className="py-2 pr-3 font-medium">课程名称</th>
                  <th className="py-2 pr-3 font-medium">学分</th>
                  <th className="py-2 pr-3 font-medium">建议学期</th>
                  <th className="py-2 font-medium">修读状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {report.planCourses.map((p) => (
                  <tr key={p.code}>
                    <td className="py-2 pr-3 font-mono text-text-faint">
                      {p.code}
                    </td>
                    <td className="py-2 pr-3 font-medium text-text">
                      {p.name}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-text-muted">
                      {fmtCredit(p.credit)}
                    </td>
                    <td className="py-2 pr-3 text-text-faint">
                      {p.recommendedTerm}（{p.season}）
                    </td>
                    <td className="py-2">
                      {p.status === 'not_taken' ? (
                        <span className="text-text-faint">未修</span>
                      ) : (
                        <Badge
                          variant="outline"
                          className={STATUS_META[p.status].badgeClass}
                        >
                          {STATUS_META[p.status].label}
                          {p.grade ? ` · ${p.grade}` : ''}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </div>
  )
}
