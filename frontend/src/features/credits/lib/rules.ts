/**
 * 学分统计规则引擎（纯函数）。
 * - 通识选修：records (+ 可选选课结果) → 各模块统计 + 特殊要求判定 + 总体结论；
 * - 科目-学分四态模型：合并「成绩单 + 选课结果」，准确区分
 *   earned(已获学分) / in_progress(当前学期在修) / ungraded_past(往期已选无成绩) / failed(挂科 0 学分)；
 * - 2024 / 2025 级计算机科学与技术专业选修自查：统一汇总专业选修学分（≥24）+ 学科交叉人工核对提示。
 */
import {
  CS_2024_2025_ELECTIVE_RULE,
  CS_2024_2025_PLAN_BY_CODE,
  CS_2024_2025_PLAN_ELECTIVES,
  MODULE_MIN_CREDITS,
  MODULE_NAMES,
  REQUIRED_MODULES,
  SPECIAL_RULES,
} from '../data'
import {
  CS_COLLEGE_EXCLUDED_CROSS_CODES,
  NON_CS_CROSS_DISCIPLINARY_BY_CODE,
} from '../crossDisciplinaryData'
import {
  cleanCourseName,
  extractCourseCode,
  MODULE_RE,
  stripCourseCode,
} from './parseTranscript'
import type {
  CourseCreditItem,
  CourseCreditStatus,
  CreditReport,
  MajorElectiveReport,
  ModuleStat,
  ParsedCourse,
  SelectedCourse,
  SelectionSnapshot,
  SpecialRuleResult,
  TranscriptRecord,
} from '../types'

/** 浮点求和后四舍五入到 2 位，消除 0.1+0.2 类误差。 */
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sumCredits(records: TranscriptRecord[]): number {
  return round2(records.reduce((acc, r) => acc + r.earnedCredit, 0))
}

function sumItemCredits(
  items: CourseCreditItem[],
  field: 'credit' | 'earnedCredit',
): number {
  return round2(items.reduce((acc, it) => acc + it[field], 0))
}

/** 学分格式化：整数去小数，非整数保留 1 位（0.25/0.75 等保留 2 位）。 */
export function fmtCredit(n: number): string {
  const r = round2(n)
  if (Number.isInteger(r)) return String(r)
  if (Number.isInteger(round2(r * 10))) return r.toFixed(1)
  return r.toFixed(2)
}

const TERM_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  '1': 1,
  '2': 2,
  '3': 3,
}

/** 解析学年学期字符串为可比较元组 `[startYear, endYear, term]`。 */
export function parseSemesterKey(semester: string): [number, number, number] | null {
  const s = (semester || '').trim()
  const m =
    s.match(/(\d{4})\s*[-－]\s*(\d{4}).*?第\s*([一二三123])\s*学期/) ??
    s.match(/(\d{4})\s*[-－]\s*(\d{4})\s*[-－]\s*([123])/)
  if (!m) return null
  const term = TERM_MAP[m[3]!] ?? 0
  return [Number(m[1]), Number(m[2]), term]
}

/** 比较两个学年学期：a < b 返回负数，a === b 返回 0，a > b 返回正数。无法解析时按字符串比较。 */
export function compareSemester(a: string, b: string): number {
  const ka = parseSemesterKey(a)
  const kb = parseSemesterKey(b)
  if (ka && kb) {
    if (ka[0] !== kb[0]) return ka[0] - kb[0]
    if (ka[1] !== kb[1]) return ka[1] - kb[1]
    return ka[2] - kb[2]
  }
  return a.localeCompare(b)
}

function maxSemester(semesters: string[]): string {
  let best = ''
  for (const s of semesters) {
    if (!s) continue
    if (!best || compareSemester(s, best) > 0) best = s
  }
  return best
}

function courseKey(code: string, name: string): string {
  const c = code.trim()
  if (c) return c
  return name.replace(/\s+/g, '').replace(/[（(][^）)]*[)）]/g, '').trim()
}

/** 判断是否为计算机学院本院课程（不计入计科学生的「外学院学科交叉 4 学分」）。 */
export function isCsCollegeCourse(code: string): boolean {
  const c = code.trim()
  if (!c) return false
  if (c.startsWith('122')) return true
  if (CS_2024_2025_PLAN_BY_CODE.has(c)) return true
  if (CS_COLLEGE_EXCLUDED_CROSS_CODES.has(c)) return true
  return false
}

/**
 * 参考识别：是否为「外学院学科交叉课」（严格排除计算机学院本院课程）。
 * 依据：大三第一学期附件3非计算机学院课表、教务「学科交叉」类别标记，或外年级/专业选课标记。
 */
export function isNonCsCrossDisciplinaryCourse(input: {
  code?: string
  course: string
  category: string
  crossDept?: boolean
}): boolean {
  const cat = (input.category || '').replace(/\s+/g, '')
  if (MODULE_RE.test(input.course) || /通识选修|通识教育/.test(cat)) {
    return false
  }
  const code = (input.code || extractCourseCode(input.course)).trim()
  if (isCsCollegeCourse(code)) return false
  if (code && NON_CS_CROSS_DISCIPLINARY_BY_CODE.has(code)) return true
  if (/学科交叉/.test(cat)) return true
  if (input.crossDept && /选修|学科交叉/.test(cat)) return true
  return false
}

/** 判定一门课程是否属于「专业选修课程」（含 2024/2025 计科专业内选修与外学院学科交叉课）。 */
export function isMajorElectiveCourse(input: {
  code?: string
  course: string
  category: string
  crossDept?: boolean
}): boolean {
  const cat = (input.category || '').replace(/\s+/g, '')
  // 排除通识选修（含尔雅/学堂云模块课）与公共任选课。
  if (MODULE_RE.test(input.course) || /通识选修|通识教育|公共课/.test(cat)) {
    return false
  }
  if (/专业.*选修|学科交叉/.test(cat)) return true
  const code = (input.code || extractCourseCode(input.course)).trim()
  if (code && (CS_2024_2025_PLAN_BY_CODE.has(code) || CS_COLLEGE_EXCLUDED_CROSS_CODES.has(code))) {
    return true
  }
  if (isNonCsCrossDisciplinaryCourse(input)) return true
  return false
}

const STATUS_ORDER: Record<CourseCreditStatus, number> = {
  earned: 0,
  in_progress: 1,
  ungraded_past: 2,
  failed: 3,
}

/**
 * 合并「成绩单记录」与「选课结果记录」，为每门课计算唯一的科目-学分状态：
 * 1. 成绩单中存在任一 `earnedCredit > 0` 记录 → `earned`（按最高已获学分去重，不重复计分）；
 * 2. 成绩单无通过记录，但选课结果中有记录：
 *    - 选课学期 >= 当前选课学期（或无当前选课学期时严格晚于成绩单最晚学期）→ `in_progress`（在修/待出分）；
 *    - 选课学期 < 当前选课学期：
 *      - 若成绩单中已有 `earnedCredit <= 0` 的挂科记录 → `failed`；
 *      - 否则（往期已选但在有效成绩单中完全无记录）→ `ungraded_past`（疑似挂科或尚未录分，不计学分）；
 * 3. 仅成绩单有记录且均 `earnedCredit <= 0` → `failed`。
 */
export function reconcileCourseStatuses(
  transcriptCourses: ParsedCourse[],
  selectionCourses: SelectedCourse[],
  currentSemester = '',
  maxGradedSemester = '',
): CourseCreditItem[] {
  const tMap = new Map<string, ParsedCourse[]>()
  for (const c of transcriptCourses) {
    const k = courseKey(c.code, c.displayName)
    if (!k) continue
    const arr = tMap.get(k) ?? []
    arr.push(c)
    tMap.set(k, arr)
  }

  const sMap = new Map<string, SelectedCourse[]>()
  for (const s of selectionCourses) {
    const code = (s.code || extractCourseCode(s.course)).trim()
    const name = s.name || stripCourseCode(s.course)
    const k = courseKey(code, name)
    if (!k) continue
    const arr = sMap.get(k) ?? []
    arr.push({ ...s, code, name })
    sMap.set(k, arr)
  }

  const activeSem =
    currentSemester.trim() ||
    maxSemester(selectionCourses.map((s) => s.semester))
  const gradedRef =
    maxGradedSemester.trim() ||
    maxSemester(transcriptCourses.map((c) => c.semester))

  const allKeys = new Set<string>([...tMap.keys(), ...sMap.keys()])
  const out: CourseCreditItem[] = []

  for (const key of allKeys) {
    const tRows = tMap.get(key) ?? []
    const sRows = sMap.get(key) ?? []

    // 优先取最高已获学分且学期最新的通过记录。
    const passedRows = tRows
      .filter((r) => r.earnedCredit > 0)
      .sort(
        (a, b) =>
          b.earnedCredit - a.earnedCredit ||
          compareSemester(b.semester, a.semester),
      )

    const failedRows = tRows
      .filter((r) => r.earnedCredit <= 0)
      .sort((a, b) => compareSemester(b.semester, a.semester))

    const sortedSel = [...sRows].sort((a, b) =>
      compareSemester(b.semester, a.semester),
    )
    const latestSel = sortedSel[0]
    const anyCrossDept = sRows.some((r) => r.crossDept)

    const code =
      passedRows[0]?.code ||
      latestSel?.code ||
      failedRows[0]?.code ||
      ''
    const plan = code ? CS_2024_2025_PLAN_BY_CODE.get(code) : undefined
    const crossRef = code ? NON_CS_CROSS_DISCIPLINARY_BY_CODE.get(code) : undefined
    const csOwn = isCsCollegeCourse(code)
    const sampleCourse =
      passedRows[0]?.course || latestSel?.course || failedRows[0]?.course || ''
    const sampleCategory =
      passedRows[0]?.category ||
      latestSel?.category ||
      failedRows[0]?.category ||
      ''
    const isCross = isNonCsCrossDisciplinaryCourse({
      code,
      course: sampleCourse,
      category: sampleCategory,
      crossDept: anyCrossDept,
    })
    const offeringDept =
      crossRef?.dept ??
      (CS_COLLEGE_EXCLUDED_CROSS_CODES.has(code)
        ? '计算机科学与技术学院（网络空间安全学院）'
        : undefined)

    if (passedRows.length > 0) {
      const best = passedRows[0]!
      const retaken =
        failedRows.length > 0 ||
        tRows.length > 1 ||
        best.nature.includes('重修')
      out.push({
        key,
        code: best.code,
        course: best.course,
        displayName: best.displayName,
        credit: best.credit || best.earnedCredit,
        earnedCredit: best.earnedCredit,
        status: 'earned',
        statusNote: retaken ? '重修通过' : undefined,
        grade: best.grade,
        category: best.category,
        semester: best.semester,
        inPlan: Boolean(plan),
        recommendedTerm: plan?.recommendedTerm,
        crossDept: anyCrossDept,
        isCrossDisciplinary: isCross,
        isCsOwnCourse: csOwn,
        offeringDept,
        genEdModule: best.genEdModule,
      })
      continue
    }

    if (latestSel) {
      const selMod = latestSel.course.match(MODULE_RE)?.[1]?.toUpperCase() ?? null
      const selDisplay = selMod
        ? cleanCourseName(latestSel.course)
        : latestSel.name || stripCourseCode(latestSel.course)

      // 判断是否属于「当前/未来在修学期」。
      const isActiveSemester = activeSem
        ? compareSemester(latestSel.semester, activeSem) >= 0
        : gradedRef
          ? compareSemester(latestSel.semester, gradedRef) > 0
          : true

      if (isActiveSemester) {
        const prevFail = failedRows[0]
        out.push({
          key,
          code: latestSel.code,
          course: latestSel.course,
          displayName: selDisplay,
          credit: latestSel.credit || prevFail?.credit || 0,
          earnedCredit: 0,
          status: 'in_progress',
          statusNote: prevFail
            ? `此前未通过（${prevFail.grade || '0 学分'}），本学期重修在修`
            : '当前学期已选在修，待出分',
          grade: '',
          category: latestSel.category,
          semester: latestSel.semester,
          inPlan: Boolean(plan),
          recommendedTerm: plan?.recommendedTerm,
          crossDept: anyCrossDept,
          isCrossDisciplinary: isCross,
          isCsOwnCourse: csOwn,
          offeringDept,
          genEdModule: selMod,
        })
        continue
      }

      // 选课学期早于当前选课学期，但有效成绩单无通过记录：
      if (failedRows.length > 0) {
        const fail = failedRows[0]!
        out.push({
          key,
          code: fail.code || latestSel.code,
          course: fail.course,
          displayName: fail.displayName,
          credit: fail.credit || latestSel.credit,
          earnedCredit: 0,
          status: 'failed',
          statusNote: '成绩未通过，未获得学分',
          grade: fail.grade,
          category: fail.category || latestSel.category,
          semester: fail.semester || latestSel.semester,
          inPlan: Boolean(plan),
          recommendedTerm: plan?.recommendedTerm,
          crossDept: anyCrossDept,
          isCrossDisciplinary: isCross,
          isCsOwnCourse: csOwn,
          offeringDept,
          genEdModule: fail.genEdModule ?? selMod,
        })
        continue
      }

      out.push({
        key,
        code: latestSel.code,
        course: latestSel.course,
        displayName: selDisplay,
        credit: latestSel.credit,
        earnedCredit: 0,
        status: 'ungraded_past',
        statusNote: '往期已选但有效成绩单无成绩（可能挂科或未录分，不计学分）',
        grade: '',
        category: latestSel.category,
        semester: latestSel.semester,
        inPlan: Boolean(plan),
        recommendedTerm: plan?.recommendedTerm,
        crossDept: anyCrossDept,
        isCrossDisciplinary: isCross,
        isCsOwnCourse: csOwn,
        offeringDept,
        genEdModule: selMod,
      })
      continue
    }

    // 仅成绩单有记录且均未获学分（挂科 / 0 学分）。
    const fail = failedRows[0]!
    out.push({
      key,
      code: fail.code,
      course: fail.course,
      displayName: fail.displayName,
      credit: fail.credit,
      earnedCredit: 0,
      status: 'failed',
      statusNote: '未获得学分（挂科/未通过）',
      grade: fail.grade,
      category: fail.category,
      semester: fail.semester,
      inPlan: Boolean(plan),
      recommendedTerm: plan?.recommendedTerm,
      crossDept: false,
      isCrossDisciplinary: isCross,
      isCsOwnCourse: csOwn,
      offeringDept,
      genEdModule: fail.genEdModule,
    })
  }

  out.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      compareSemester(b.semester, a.semester) ||
      a.code.localeCompare(b.code),
  )
  return out
}

/** 构建「2024 / 2025 级计算机科学与技术 · 专业选修三年级自查」报告。 */
export function buildMajorElectiveReport(
  allCourses: ParsedCourse[],
  selection: SelectionSnapshot | null = null,
): MajorElectiveReport {
  const majorTranscript = allCourses.filter((c) => isMajorElectiveCourse(c))
  const majorSelection = (selection?.courses ?? []).filter((s) =>
    isMajorElectiveCourse(s),
  )

  const maxGraded = maxSemester(allCourses.map((c) => c.semester))
  const courses = reconcileCourseStatuses(
    majorTranscript,
    majorSelection,
    selection?.currentSemester ?? '',
    maxGraded,
  )

  const earned = courses.filter((c) => c.status === 'earned')
  const inProgress = courses.filter((c) => c.status === 'in_progress')
  const ungradedPast = courses.filter((c) => c.status === 'ungraded_past')
  const failed = courses.filter((c) => c.status === 'failed')

  const earnedCredits = sumItemCredits(earned, 'earnedCredit')
  const inProgressCredits = sumItemCredits(inProgress, 'credit')
  const projectedCredits = round2(earnedCredits + inProgressCredits)
  const ungradedPastCredits = sumItemCredits(ungradedPast, 'credit')
  const failedCredits = sumItemCredits(failed, 'credit')

  const req = CS_2024_2025_ELECTIVE_RULE.requiredTotalCredits
  const shortfallCredits = round2(Math.max(0, req - earnedCredits))
  const projectedShortfallCredits = round2(Math.max(0, req - projectedCredits))

  const crossEarned = earned.filter((c) => c.isCrossDisciplinary)
  const crossInProgress = inProgress.filter((c) => c.isCrossDisciplinary)
  const crossEarnedCredits = sumItemCredits(crossEarned, 'earnedCredit')
  const crossInProgressCredits = sumItemCredits(crossInProgress, 'credit')
  const crossProjectedCredits = round2(
    crossEarnedCredits + crossInProgressCredits,
  )
  const crossEarnedCount = crossEarned.length
  const crossInProgressCount = crossInProgress.length
  const crossProjectedCount = crossEarnedCount + crossInProgressCount
  const crossMinCr = CS_2024_2025_ELECTIVE_RULE.requiredCrossMinCredits
  const crossMinCnt = CS_2024_2025_ELECTIVE_RULE.requiredCrossMinCourses

  const byCode = new Map(courses.filter((c) => c.code).map((c) => [c.code, c]))
  const planCourses = CS_2024_2025_PLAN_ELECTIVES.map((p) => {
    const hit = byCode.get(p.code)
    return {
      ...p,
      status: hit ? hit.status : ('not_taken' as const),
      earnedCredit: hit ? hit.earnedCredit : 0,
      grade: hit ? hit.grade : '',
      semester: hit ? hit.semester : '',
    }
  })

  return {
    ruleTitle: CS_2024_2025_ELECTIVE_RULE.ruleTitle,
    cohorts: CS_2024_2025_ELECTIVE_RULE.cohorts,
    major: CS_2024_2025_ELECTIVE_RULE.major,
    requiredTotalCredits: req,
    requiredInMajorMinCredits:
      CS_2024_2025_ELECTIVE_RULE.requiredInMajorMinCredits,
    requiredCrossMinCredits: crossMinCr,
    requiredCrossMinCourses: crossMinCnt,
    earnedCredits,
    inProgressCredits,
    projectedCredits,
    ungradedPastCredits,
    failedCredits,
    earnedCount: earned.length,
    inProgressCount: inProgress.length,
    ungradedPastCount: ungradedPast.length,
    failedCount: failed.length,
    passed: earnedCredits >= req,
    projectedPassed: projectedCredits >= req,
    shortfallCredits,
    projectedShortfallCredits,
    crossEarnedCredits,
    crossEarnedCount,
    crossInProgressCredits,
    crossInProgressCount,
    crossProjectedCredits,
    crossProjectedCount,
    crossPassed:
      crossEarnedCredits >= crossMinCr && crossEarnedCount >= crossMinCnt,
    crossProjectedPassed:
      crossProjectedCredits >= crossMinCr && crossProjectedCount >= crossMinCnt,
    hasSelectionData: Boolean(selection && selection.courses.length > 0),
    currentSemester: selection?.currentSemester ?? '',
    courses,
    planCourses,
    advisoryNotes: [...CS_2024_2025_ELECTIVE_RULE.advisoryNotes],
  }
}

/** 通识选修 A–E 达标报告（保留原有口径，支持可选附加选课状态条目）。 */
export function buildReport(
  records: TranscriptRecord[],
  selection: SelectionSnapshot | null = null,
): CreditReport {
  const byModule = new Map<string, TranscriptRecord[]>()
  for (const r of records) {
    const arr = byModule.get(r.module) ?? []
    arr.push(r)
    byModule.set(r.module, arr)
  }

  // 若携带选课结果，同步计算各模块中「在修 / 往期无成绩」条目（不计入 earnedCredits）。
  const pendingByModule = new Map<string, CourseCreditItem[]>()
  if (selection && selection.courses.length > 0) {
    const genEdParsed: ParsedCourse[] = records.map((r) => ({
      code: extractCourseCode(r.course),
      course: r.course,
      displayName: r.displayName,
      credit: r.credit,
      earnedCredit: r.earnedCredit,
      grade: r.grade,
      category: r.category,
      nature: '',
      semester: r.semester,
      genEdModule: r.module,
    }))
    const genEdSelected = selection.courses.filter((s) =>
      MODULE_RE.test(s.course),
    )
    const reconciled = reconcileCourseStatuses(
      genEdParsed,
      genEdSelected,
      selection.currentSemester,
      maxSemester(records.map((r) => r.semester)),
    )
    for (const item of reconciled) {
      if (item.status === 'earned' || !item.genEdModule) continue
      const arr = pendingByModule.get(item.genEdModule) ?? []
      arr.push(item)
      pendingByModule.set(item.genEdModule, arr)
    }
  }

  // 展示模块 = 必修模块 ∪ 成绩单中实际出现的模块。
  const required = REQUIRED_MODULES as readonly string[]
  const moduleSet = Array.from(new Set([...required, ...byModule.keys()])).sort()

  const modules: ModuleStat[] = moduleSet.map((m) => {
    const recs = byModule.get(m) ?? []
    const earnedCredits = sumCredits(recs)
    const isRequired = required.includes(m)
    const minCredits = isRequired ? MODULE_MIN_CREDITS : 0
    const meetsMin = earnedCredits >= minCredits

    const specials: SpecialRuleResult[] = SPECIAL_RULES.filter(
      (s) => s.module === m,
    ).map((s) => {
      const matchedCourses = recs.filter((r) => r.course.includes(s.keyword))
      const matchedCredits = sumCredits(matchedCourses)
      return {
        key: s.key,
        label: s.label,
        module: m,
        keyword: s.keyword,
        minCredits: s.minCredits,
        matchedCredits,
        matchedCourses,
        passed: matchedCredits >= s.minCredits,
      }
    })

    const passed = meetsMin && specials.every((s) => s.passed)
    const pendingItems = pendingByModule.get(m) ?? []
    return {
      module: m,
      name: MODULE_NAMES[m] ?? '',
      required: isRequired,
      earnedCredits,
      records: recs,
      ...(pendingItems.length > 0 ? { pendingItems } : {}),
      minCredits,
      meetsMin,
      specials,
      passed,
    }
  })

  const failedReasons: string[] = []
  for (const ms of modules) {
    if (ms.required && !ms.meetsMin) {
      failedReasons.push(
        `模块${ms.module} 获得学分 ${fmtCredit(ms.earnedCredits)}，不足 ${ms.minCredits} 学分`,
      )
    }
    for (const s of ms.specials) {
      if (!s.passed) {
        failedReasons.push(
          `模块${ms.module} 缺少${s.label} ${s.minCredits} 学分（当前 ${fmtCredit(s.matchedCredits)} 学分）`,
        )
      }
    }
  }

  return { records, modules, passed: failedReasons.length === 0, failedReasons }
}
