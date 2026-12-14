import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Info,
  XCircle,
} from 'lucide-react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import {
  CROSS_DISCIPLINARY_XLSX_NAME,
  CROSS_DISCIPLINARY_XLSX_URL,
} from '../crossDisciplinaryData'
import { fmtCredit } from '../lib/rules'
import type {
  CourseCreditItem,
  CourseCreditStatus,
  MajorElectiveReport,
} from '../types'

/** Notion 风格无边框 12% tint 标签（与 tokens.css 调色板对齐）。 */
const STATUS_STYLE: Record<
  CourseCreditStatus,
  { label: string; tagStyle: React.CSSProperties; creditColor: string }
> = {
  earned: {
    label: '已获学分',
    tagStyle: { background: 'var(--tag-tools-bg)', color: 'var(--cat-tools)' },
    creditColor: 'text-[var(--cat-tools)]',
  },
  in_progress: {
    label: '本学期在修',
    tagStyle: { background: 'var(--tag-kaggle-bg)', color: 'var(--cat-kaggle)' },
    creditColor: 'text-[var(--cat-kaggle)]',
  },
  upcoming: {
    label: '下学期已选',
    tagStyle: {
      background: 'var(--tag-recommend-bg)',
      color: 'var(--cat-recommend)',
    },
    creditColor: 'text-[var(--cat-recommend)]',
  },
  ungraded_past: {
    label: '已选无成绩',
    tagStyle: { background: 'var(--tag-course-bg)', color: 'var(--cat-course)' },
    creditColor: 'text-[var(--cat-course)]',
  },
  failed: {
    label: '未通过',
    tagStyle: {
      background: 'var(--tag-research-bg)',
      color: 'var(--cat-research)',
    },
    creditColor: 'text-[var(--cat-research)]',
  },
}

function buildMetaLine(item: CourseCreditItem): string {
  const parts: string[] = []
  if (item.hours && item.hours > 0) {
    parts.push(`${fmtCredit(item.hours)} 学时`)
  }
  if (item.category) parts.push(item.category)
  if (item.grade) parts.push(`成绩 ${item.grade}`)
  if (!item.grade && item.offeringDept) parts.push(item.offeringDept)
  return parts.join(' · ')
}

/** 单张 Notion 课程卡片（三种状态卡片共用组件，与 ModuleCard 视觉对齐）。 */
function CourseGroupCard({
  title,
  subtitle,
  credits,
  creditPrefix,
  count,
  emptyText,
  accentVar,
  tagStyle,
  tagLabel,
  items,
}: {
  title: string
  subtitle: string
  credits: number
  creditPrefix?: string
  count: number
  emptyText: string
  accentVar: string
  tagStyle: React.CSSProperties
  tagLabel: string
  items: CourseCreditItem[]
}) {
  return (
    <Card className="flex flex-col border-border bg-bg shadow-none">
      <CardHeader className="gap-1.5 border-b border-border pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-serif text-base font-semibold text-text">
            {title}
          </span>
          <span
            className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={tagStyle}
          >
            {tagLabel} · {count} 门
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span
            className="shrink-0 whitespace-nowrap text-2xl font-semibold tabular-nums"
            style={{ color: count > 0 ? accentVar : 'var(--color-text-faint)' }}
          >
            {count > 0 && creditPrefix ? creditPrefix : ''}
            {fmtCredit(credits)}
            <span className="ml-1 text-xs font-normal text-text-faint">
              学分
            </span>
          </span>
        </div>
        <p className="truncate text-[11px] text-text-faint">{subtitle}</p>
      </CardHeader>

      <CardContent className="flex-1 pt-3">
        {items.length === 0 ? (
          <p className="py-4 text-center text-xs text-text-faint">
            {emptyText}
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {items.map((item) => {
              const metaLine = buildMetaLine(item)
              return (
                <li key={item.key} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="break-words text-sm font-medium text-text">
                          {item.displayName}
                        </span>
                        {item.isMandatoryElective && (
                          <span
                            className="rounded px-1 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'var(--tag-course-bg)',
                              color: 'var(--cat-course)',
                            }}
                          >
                            必选
                          </span>
                        )}
                        {item.isCrossDisciplinary && (
                          <span
                            className="rounded px-1 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'var(--tag-recommend-bg)',
                              color: 'var(--cat-recommend)',
                            }}
                          >
                            外学院交叉
                          </span>
                        )}
                      </div>
                      {metaLine && (
                        <p className="mt-0.5 text-[11px] leading-relaxed text-text-faint">
                          {metaLine}
                        </p>
                      )}
                    </div>
                    <span
                      className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums"
                      style={{ color: accentVar }}
                    >
                      {item.status === 'earned'
                        ? `${fmtCredit(item.earnedCredit)} 学分`
                        : `+${fmtCredit(item.credit)} 学分`}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** 2024 / 2025 级计算机科学与技术专业选修三年级自查视图（Notion 风格 · 三类课程卡片）。 */
export function MajorElectiveSection({
  report,
}: {
  report: MajorElectiveReport
}) {
  const earnedItems = report.courses.filter((c) => c.status === 'earned')
  const inProgressItems = report.courses.filter(
    (c) => c.status === 'in_progress',
  )
  const upcomingItems = report.courses.filter((c) => c.status === 'upcoming')
  const exceptionItems = report.courses.filter(
    (c) => c.status === 'ungraded_past' || c.status === 'failed',
  )

  const req = report.requiredTotalCredits
  const crossShortfallCr = Math.max(
    0,
    Math.round((report.requiredCrossMinCredits - report.crossProjectedCredits) * 100) / 100,
  )
  const crossShortfallCnt = Math.max(
    0,
    report.requiredCrossMinCourses - report.crossProjectedCount,
  )
  const totalSpan = Math.max(
    req,
    report.earnedCredits +
      report.inProgressCredits +
      report.upcomingCredits +
      report.projectedShortfallCredits,
  )
  const earnedPct = (report.earnedCredits / totalSpan) * 100
  const inProgressPct = (report.inProgressCredits / totalSpan) * 100
  const upcomingPct = (report.upcomingCredits / totalSpan) * 100
  const missingPct = (report.projectedShortfallCredits / totalSpan) * 100

  const upcomingSemLabel = upcomingItems[0]?.semester
    ? `${upcomingItems[0].semester} · 选课阶段未开课`
    : '选课阶段 · 尚未开课'

  return (
    <div className="flex flex-col gap-6">
      {/* 顶部总览：Notion 素白卡片 + 三段进度条 + 细线指标栏 */}
      <section className="rounded-lg border border-border bg-bg p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {report.passed ? (
              <CheckCircle2
                className="mt-0.5 size-5 shrink-0 text-[var(--cat-tools)]"
                aria-hidden
              />
            ) : report.projectedPassed ? (
              <CalendarClock
                className="mt-0.5 size-5 shrink-0 text-[var(--cat-kaggle)]"
                aria-hidden
              />
            ) : (
              <AlertCircle
                className="mt-0.5 size-5 shrink-0 text-[var(--cat-course)]"
                aria-hidden
              />
            )}
            <div>
              <h2 className="text-base font-semibold text-text">
                {report.passed
                  ? '专业选修全部要求已达标'
                  : report.projectedPassed
                    ? `已获 ${fmtCredit(report.earnedCredits)} 学分，含本学期在修与下学期已选预计达标`
                    : report.projectedCredits >= req && !report.crossProjectedPassed
                      ? `专业选修总量已有 ${fmtCredit(report.projectedCredits)} 学分，仍缺外学院学科交叉 ${fmtCredit(crossShortfallCr)} 学分（${crossShortfallCnt} 门）`
                      : `专业选修尚差 ${fmtCredit(report.projectedShortfallCredits)} 学分`}
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">
                {report.ruleTitle}
                {!report.passed &&
                  ` · 已获 ${fmtCredit(report.earnedCredits)} / 含在修与已选 ${fmtCredit(report.projectedCredits)} 学分`}
              </p>
            </div>
          </div>

          <div className="flex items-baseline gap-1 tabular-nums">
            <span className="font-serif text-2xl font-semibold text-text">
              {fmtCredit(report.earnedCredits)}
            </span>
            <span className="text-sm text-text-faint">/ {req} 学分</span>
          </div>
        </div>

        {/* 四段进度条：已获得（绿）+ 这学期待考试（蓝）+ 下学期已选（紫）+ 未选/尚差（暖灰） */}
        <div className="mt-4 space-y-2">
          <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-bg-subtle">
            {earnedPct > 0 && (
              <div
                className="h-full transition-all"
                style={{ width: `${earnedPct}%`, background: 'var(--cat-tools)' }}
              />
            )}
            {inProgressPct > 0 && (
              <div
                className="h-full transition-all"
                style={{
                  width: `${inProgressPct}%`,
                  background: 'var(--cat-kaggle)',
                }}
              />
            )}
            {upcomingPct > 0 && (
              <div
                className="h-full transition-all"
                style={{
                  width: `${upcomingPct}%`,
                  background: 'var(--cat-recommend)',
                }}
              />
            )}
            {missingPct > 0 && (
              <div
                className="h-full transition-all"
                style={{
                  width: `${missingPct}%`,
                  background: 'var(--line-strong)',
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-faint">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ background: 'var(--cat-tools)' }}
                />
                已获得 {fmtCredit(report.earnedCredits)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ background: 'var(--cat-kaggle)' }}
                />
                这学期待考试 {fmtCredit(report.inProgressCredits)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ background: 'var(--cat-recommend)' }}
                />
                下学期已选 {fmtCredit(report.upcomingCredits)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ background: 'var(--line-strong)' }}
                />
                未选/尚差 {fmtCredit(report.projectedShortfallCredits)}
              </span>
            </span>
            <span>目标 {req} 学分</span>
          </div>
        </div>

        {/* 四格属性条 */}
        <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-4">
          <div className="bg-bg px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">已获得</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--cat-tools)]">
              {fmtCredit(report.earnedCredits)}
            </p>
            <p className="text-[11px] text-text-faint">
              {report.earnedCount} 门 · 已出分
            </p>
          </div>
          <div className="bg-bg px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">这学期待考试</p>
            <p
              className={cn(
                'mt-0.5 text-lg font-semibold tabular-nums',
                report.inProgressCount > 0
                  ? 'text-[var(--cat-kaggle)]'
                  : 'text-text-faint',
              )}
            >
              {report.inProgressCredits > 0
                ? `+${fmtCredit(report.inProgressCredits)}`
                : '0'}
            </p>
            <p className="truncate text-[11px] text-text-faint">
              {report.inProgressCount} 门 · 待期末/待出分
            </p>
          </div>
          <div className="bg-bg px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">下学期已选</p>
            <p
              className={cn(
                'mt-0.5 text-lg font-semibold tabular-nums',
                report.upcomingCount > 0
                  ? 'text-[var(--cat-recommend)]'
                  : 'text-text-faint',
              )}
            >
              {report.upcomingCredits > 0
                ? `+${fmtCredit(report.upcomingCredits)}`
                : '0'}
            </p>
            <p className="truncate text-[11px] text-text-faint">
              {report.upcomingCount} 门 · 选课阶段未开课
            </p>
          </div>
          <div className="bg-bg px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">未选 / 尚差</p>
            <p
              className={cn(
                'mt-0.5 text-lg font-semibold tabular-nums',
                report.projectedShortfallCredits > 0 || !report.crossProjectedPassed
                  ? 'text-[var(--cat-course)]'
                  : 'text-text-faint',
              )}
            >
              {fmtCredit(report.projectedShortfallCredits)}
            </p>
            <p className="text-[11px] text-text-faint">
              {!report.crossProjectedPassed
                ? `含外学院交叉差 ${fmtCredit(crossShortfallCr)} 学分（${crossShortfallCnt} 门）`
                : report.mandatoryMissingCourses.length > 0
                  ? `缺 ${report.mandatoryMissingCourses.length} 门必选课`
                  : report.projectedShortfallCredits > 0
                    ? '仍需补选学分'
                    : '已覆盖 24 学分与交叉要求'}
            </p>
          </div>
        </div>

        {!report.hasSelectionData && (
          <div className="mt-4 flex items-start gap-2 rounded-md bg-bg-subtle px-3.5 py-2.5 text-xs text-text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              当前为手动上传成绩单，仅统计已出分课程；使用右上角「从教务系统自动导入」可自动区分本学期在修与下学期已选课程。
            </span>
          </div>
        )}
      </section>

      {/* 三种课程卡片：已获学分 | 本学期在修 | 下学期已选 */}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-text">
          专业选修课程卡片
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <CourseGroupCard
            title="已获学分"
            subtitle="成绩单已出分 · 正式计入"
            credits={report.earnedCredits}
            count={report.earnedCount}
            emptyText="暂无已获学分的专业选修课"
            accentVar="var(--cat-tools)"
            tagStyle={STATUS_STYLE.earned.tagStyle}
            tagLabel="已修"
            items={earnedItems}
          />
          <CourseGroupCard
            title="本学期在修"
            subtitle={`${report.currentAcademicSemester} · 未期末/待出分`}
            credits={report.inProgressCredits}
            creditPrefix="+"
            count={report.inProgressCount}
            emptyText={
              report.hasSelectionData
                ? '本学期暂无待出分的专业选修课'
                : '自动导入后显示本学期在修课程'
            }
            accentVar="var(--cat-kaggle)"
            tagStyle={STATUS_STYLE.in_progress.tagStyle}
            tagLabel="在修"
            items={inProgressItems}
          />
          <CourseGroupCard
            title="下学期已选"
            subtitle={upcomingSemLabel}
            credits={report.upcomingCredits}
            creditPrefix="+"
            count={report.upcomingCount}
            emptyText={
              report.hasSelectionData
                ? '下学期暂未选专业选修课'
                : '自动导入后显示下学期选课'
            }
            accentVar="var(--cat-recommend)"
            tagStyle={STATUS_STYLE.upcoming.tagStyle}
            tagLabel="未修"
            items={upcomingItems}
          />
        </div>
      </div>

      {/* 往期已选无成绩 / 未通过异常区（仅存在时展示，不计入已获与预计学分） */}
      {exceptionItems.length > 0 && (
        <section className="rounded-lg border border-border bg-bg p-5">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Info
                className="size-4 shrink-0 text-[var(--cat-course)]"
                aria-hidden
              />
              <h2 className="text-sm font-semibold text-text">
                已选无成绩 / 未通过（不计学分）
              </h2>
            </div>
            <span className="text-xs text-text-faint">
              共 {exceptionItems.length} 门
            </span>
          </div>
          <ul className="divide-y divide-border/70">
            {exceptionItems.map((item) => {
              const st = STATUS_STYLE[item.status]
              return (
                <li
                  key={item.key}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-text">
                        {item.displayName}
                      </span>
                      {item.code && (
                        <span className="font-mono text-xs text-text-faint">
                          {item.code}
                        </span>
                      )}
                      <span
                        className="rounded px-1.5 py-0.5 text-[11px] font-medium"
                        style={st.tagStyle}
                      >
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-faint">
                      {buildMetaLine(item)}
                      {item.statusNote ? ` · ${item.statusNote}` : ''}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-medium tabular-nums',
                      st.creditColor,
                    )}
                  >
                    0 / {fmtCredit(item.credit)} 学分
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {/* 核对清单 + 附件3下载（对齐 RequirementChecklist 风格） */}
      <section className="rounded-lg border border-border bg-bg p-5">
        <h2 className="mb-3 text-sm font-semibold text-text">
          2024 / 2025 级计科专业选修核对清单
        </h2>
        <ul className="space-y-2.5 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              {report.passed ? (
                <CheckCircle2
                  className="size-4 shrink-0 text-[var(--cat-tools)]"
                  aria-hidden
                />
              ) : report.projectedPassed ? (
                <Clock
                  className="size-4 shrink-0 text-[var(--cat-kaggle)]"
                  aria-hidden
                />
              ) : (
                <XCircle
                  className="size-4 shrink-0 text-[var(--cat-research)]"
                  aria-hidden
                />
              )}
              <span className="text-text">
                专业选修课程总学分 ≥ {req} 学分
              </span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-text-muted">
              已获 {fmtCredit(report.earnedCredits)}
              {report.projectedCredits > report.earnedCredits
                ? ` · 含在修/已选 ${fmtCredit(report.projectedCredits)}`
                : ''}{' '}
              学分
            </span>
          </li>

          <li className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                {report.mandatoryPassed ? (
                  <CheckCircle2
                    className="size-4 shrink-0 text-[var(--cat-tools)]"
                    aria-hidden
                  />
                ) : report.mandatoryProjectedPassed ? (
                  <Clock
                    className="size-4 shrink-0 text-[var(--cat-kaggle)]"
                    aria-hidden
                  />
                ) : (
                  <XCircle
                    className="size-4 shrink-0 text-[var(--cat-research)]"
                    aria-hidden
                  />
                )}
                <span className="text-text">
                  专业选修中的必选课（进程表标 * 共 {report.mandatoryTotalCount}{' '}
                  门 · {fmtCredit(report.mandatoryTotalCredits)} 学分）
                </span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-text-muted">
                已修 {report.mandatoryEarnedCount}/{report.mandatoryTotalCount}{' '}
                门
                {report.mandatoryInProgressCount > 0
                  ? ` · 这学期待考 ${report.mandatoryInProgressCount} 门`
                  : ''}
                {report.mandatoryUpcomingCount > 0
                  ? ` · 下学期已选 ${report.mandatoryUpcomingCount} 门`
                  : ''}
              </span>
            </div>
            {report.mandatoryMissingCourses.length > 0 && (
              <p className="pl-6 text-xs text-[var(--cat-research)]">
                未修必选课：
                {report.mandatoryMissingCourses
                  .map((c) => `${c.name}（${fmtCredit(c.credit)}学分）`)
                  .join('、')}
              </p>
            )}
          </li>

          <li className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Info className="size-4 shrink-0 text-text-faint" aria-hidden />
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
                  className="size-4 shrink-0 text-[var(--cat-tools)]"
                  aria-hidden
                />
              ) : (
                <Info className="size-4 shrink-0 text-text-faint" aria-hidden />
              )}
              <span className="text-text">
                其中：外学院学科交叉课 ≥ {report.requiredCrossMinCredits}{' '}
                学分且 ≥ {report.requiredCrossMinCourses} 门（不含计算机学院课程）
              </span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-text-muted">
              参考识别 {fmtCredit(report.crossEarnedCredits)} 学分（
              {report.crossEarnedCount} 门）
              {report.crossProjectedCredits > report.crossEarnedCredits
                ? ` · 含在修/已选 ${fmtCredit(report.crossProjectedCredits)} 学分（${report.crossProjectedCount} 门）`
                : ''}
            </span>
          </li>
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-bg-subtle px-3.5 py-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-text">
              附件3：学科交叉课（跨专业选修课）课表（大三第一学期 · 供参考）
            </p>
            <p className="text-[11px] text-text-faint">
              计科专业须选非计算机学院课程，在教务「选课(外年级/专业)」选课。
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

      {/* 可折叠：2024/2025 计科专业内选修进程表对照（20 门） */}
      <details className="group rounded-lg border border-border bg-bg">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-medium text-text hover:bg-bg-subtle">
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
              <tbody className="divide-y divide-border/70">
                {report.planCourses.map((p) => (
                  <tr key={p.code} className="hover:bg-bg-subtle/50">
                    <td className="py-2 pr-3 font-mono text-text-faint">
                      {p.code}
                    </td>
                    <td className="py-2 pr-3 font-medium text-text">
                      <span>{p.name}</span>
                      {p.mandatory && (
                        <span
                          className="ml-1.5 inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--tag-course-bg)',
                            color: 'var(--cat-course)',
                          }}
                        >
                          必选
                        </span>
                      )}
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
                        <span
                          className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium"
                          style={STATUS_STYLE[p.status].tagStyle}
                        >
                          {STATUS_STYLE[p.status].label}
                          {p.grade ? ` · ${p.grade}` : ''}
                        </span>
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
