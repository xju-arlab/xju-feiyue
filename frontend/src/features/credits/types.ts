/**
 * 学分统计 —— 类型定义。
 *
 * 解析链路：pdf.js 文本项(RawTextItem) → parseAllCourses / parseTranscript
 *           + 可选教务选课结果(SelectionSnapshot)
 *           → buildReport(通识选修) & buildMajorElectiveReport(2024/2025 计科专业选修自查)。
 */

/** pdf.js `getTextContent()` 单个文本项的精简形式（x/y 取自 transform 矩阵）。 */
export type RawTextItem = {
  str: string
  /** transform[4]，左下原点、向右为正。 */
  x: number
  /** transform[5]，左下原点、向上为正。 */
  y: number
  /** 文本块宽度。 */
  w: number
  /** 文本块高度（≈ 字号）。 */
  h: number
}

/**
 * 科目-学分状态模型：
 * - earned：成绩单存在且获得学分 > 0（唯一正式计入已获学分的口径）
 * - in_progress：属于当前教学学期，已在选课结果中选中、尚未期末或待出分（计入预计学分）
 * - upcoming：属于下学期/未来学期，处于选课阶段、尚未开课（计入预计学分，与本学期在修区分）
 * - ungraded_past：往期已结课学期选课结果中显示「选中」，但有效成绩单中查无成绩（计 0 学分）
 * - failed：成绩单中存在记录但获得学分 <= 0，且无重修通过/在修/已选记录（计 0 学分）
 */
export type CourseCreditStatus =
  | 'earned'
  | 'in_progress'
  | 'upcoming'
  | 'ungraded_past'
  | 'failed'

/** 成绩单 PDF 中的任意一条课程记录（不限于通识选修）。 */
export type ParsedCourse = {
  /** 课程代码（从 `[122000194]...` 提取，无则空串）。 */
  code: string
  /** 完整「课程/环节」原文。 */
  course: string
  /** 去掉课程代码后的可读课程名。 */
  displayName: string
  /** 「学分」列（计划学分）。 */
  credit: number
  /** 「总学时」列（无则为 0）。 */
  hours?: number | undefined
  /** 「获得学分」列（达标判定口径）。 */
  earnedCredit: number
  /** 「成绩」列原文（数字 / 合格 / 优秀 / 不及格…）。 */
  grade: string
  /** 「类别」列（如 专业-24/选修课-24、通识教育/限选课）。 */
  category: string
  /** 「修读性质」列（如 初修 / 重修）。 */
  nature: string
  /** 学年学期。 */
  semester: string
  /** 若命中「通识选修·X模块」，为大写模块字母，否则 null。 */
  genEdModule: string | null
}

/** 成绩单表头元信息（从第 1 页提取）。 */
export type TranscriptMeta = {
  major: string
  className: string
  gradeYear: string
  department: string
}

/** 教务选课结果（wsxk.zxjg.jsp / wsxk.zxjg_all.jsp）中的单条选课记录。 */
export type SelectedCourse = {
  code: string
  course: string
  name: string
  credit: number
  category: string
  status: string
  semester: string
  crossDept?: boolean
}

/** 扩展同源抓取回传的选课结果快照。 */
export type SelectionSnapshot = {
  /** wsxk.zxjg.jsp 当前选课学期（如 `2026-2027学年第二学期`）。 */
  currentSemester: string
  nj: string
  zydm: string
  zymc: string
  courses: SelectedCourse[]
}

/** 合并「成绩单 + 选课结果」后的科目-学分状态条目。 */
export type CourseCreditItem = {
  /** 去重键：优先课程代码，无代码时退回归一化课程名。 */
  key: string
  code: string
  course: string
  displayName: string
  /** 计划学分。 */
  credit: number
  /** 总学时（来自成绩单，无则 0）。 */
  hours?: number | undefined
  /** 已获学分（仅 earned > 0，其余状态恒为 0）。 */
  earnedCredit: number
  status: CourseCreditStatus
  /** 状态补充说明（如重修通过 / 往期已选无成绩预警）。 */
  statusNote?: string | undefined
  grade: string
  category: string
  semester: string
  /** 是否在 2024/2025 计科专业内选修进程表内。 */
  inPlan: boolean
  /** 是否为专业选修中的必选课（进程表带 * / 蓝星标记，共 8 门 14 学分）。 */
  isMandatoryElective?: boolean | undefined
  /** 进程表建议修读学期（如 3-1 / 3-2）。 */
  recommendedTerm?: string | undefined
  /** 选课结果是否标注「外年级/专业选课」。 */
  crossDept?: boolean | undefined
  /** 参考识别：是否为外学院学科交叉课（已排除计算机学院课程）。 */
  isCrossDisciplinary?: boolean | undefined
  /** 是否为计算机学院本院课程（不计入外学院学科交叉 4 学分）。 */
  isCsOwnCourse?: boolean | undefined
  /** 承担学院（命中附件3课表时提供）。 */
  offeringDept?: string | undefined
  /** 若为通识选修，对应模块字母。 */
  genEdModule?: string | null | undefined
}

/** 一条「通识选修·X模块」选课记录。 */
export type TranscriptRecord = {
  /** 完整「课程/环节」文本（含课程代码与模块标记）。 */
  course: string
  /** 去掉代码与模块后缀后的可读课程名。 */
  displayName: string
  /** 模块字母，大写（A/B/C/D/E…）。 */
  module: string
  /** 「学分」列（计划学分）。 */
  credit: number
  /** 「总学时」列（无则为 0）。 */
  hours?: number | undefined
  /** 「获得学分」列（达标判定口径）。 */
  earnedCredit: number
  /** 「成绩」列原文（数字 / 合格 / 优秀…）。 */
  grade: string
  /** 「类别」列。 */
  category: string
  /** 学年学期。 */
  semester: string
}

/** 模块内的「特殊要求」判定结果（如四史 / 美育 / 劳动）。 */
export type SpecialRuleResult = {
  key: string
  /** 展示名，如「“四史”类课程」。 */
  label: string
  module: string
  keyword: string
  minCredits: number
  matchedCredits: number
  matchedCourses: TranscriptRecord[]
  passed: boolean
}

/** 单个模块的统计与达标结果。 */
export type ModuleStat = {
  module: string
  /** 模块中文名（可为空）。 */
  name: string
  /** 是否为学校规定的必修模块（参与缺失判定）。 */
  required: boolean
  earnedCredits: number
  records: TranscriptRecord[]
  /** 来自选课结果的在修 / 往期无成绩条目（不计入 earnedCredits）。 */
  pendingItems?: CourseCreditItem[]
  /** 该模块最低学分要求（必修模块为 MODULE_MIN_CREDITS，否则 0）。 */
  minCredits: number
  meetsMin: boolean
  specials: SpecialRuleResult[]
  /** 模块整体达标 = 满足最低学分 且 所有特殊要求达标。 */
  passed: boolean
}

/**
 * 「从教务系统自动导入」的全程状态机：
 * - idle：未在等待；进页面 / 切回标签页仍会静默探一次暂存件。
 * - waiting：点了按钮，正在主动轮询后端暂存件（转圈）。
 * - received：已取到回传 PDF，正在解析（转圈，绿色），直到解析返回才结束。
 * - error：轮询超时 / 取回的 PDF 解析失败（红色，可重试）。
 */
export type ImportPhase = 'idle' | 'waiting' | 'received' | 'error'

/** 整份成绩单的通识选修达标报告。 */
export type CreditReport = {
  records: TranscriptRecord[]
  modules: ModuleStat[]
  /** 是否完全符合学校要求。 */
  passed: boolean
  /** 未达标原因（逐条人类可读）。 */
  failedReasons: string[]
}

/** 培养方案进程表中的一门专业选修课程。 */
export type PlanElectiveCourse = {
  code: string
  name: string
  credit: number
  recommendedTerm: string
  season: '秋季' | '春季'
  /** 是否为专业选修中的必选课（教学进程表带 * / 蓝星标记）。 */
  mandatory?: boolean
}

/** 2024 / 2025 级计算机科学与技术专业选修自查报告。 */
export type MajorElectiveReport = {
  ruleTitle: string
  cohorts: readonly string[]
  major: string
  requiredTotalCredits: number
  requiredInMajorMinCredits: number
  requiredCrossMinCredits: number
  requiredCrossMinCourses: number
  /** 严格已获学分（仅 earned）。 */
  earnedCredits: number
  /** 本学期在修学分（当前学期未期末/待出分，仅 in_progress）。 */
  inProgressCredits: number
  /** 下学期已选学分（选课阶段尚未开课，仅 upcoming）。 */
  upcomingCredits: number
  /** 含本学期在修与下学期已选的预计总学分（不含往期已选无成绩与未通过）。 */
  projectedCredits: number
  /** 往期已选无成绩学分（不计入已获与预计）。 */
  ungradedPastCredits: number
  /** 成绩单中明确未获学分（未通过）的课程原计划学分。 */
  failedCredits: number
  earnedCount: number
  inProgressCount: number
  upcomingCount: number
  ungradedPastCount: number
  failedCount: number
  /** 正式达标：已获学分 >= requiredTotalCredits 且必选专业选修课全部已修。 */
  passed: boolean
  /** 含在修与下学期已选预计达标。 */
  projectedPassed: boolean
  shortfallCredits: number
  projectedShortfallCredits: number
  /** 专业内选修学分统计（排除外学院学科交叉课，要求 ≥ 20 学分）。 */
  inMajorEarnedCredits: number
  inMajorProjectedCredits: number
  inMajorPassed: boolean
  inMajorProjectedPassed: boolean
  /** 专业选修中的必选课（进程表蓝星 8 门 · 14 学分）核验。 */
  mandatoryTotalCount: number
  mandatoryTotalCredits: number
  mandatoryEarnedCount: number
  mandatoryInProgressCount: number
  mandatoryUpcomingCount: number
  mandatoryMissingCourses: PlanElectiveCourse[]
  mandatoryPassed: boolean
  mandatoryProjectedPassed: boolean
  /** 外学院学科交叉课参考统计（不含计算机学院课程；基于大三第一学期参考课表与类别规则）。 */
  crossEarnedCredits: number
  crossEarnedCount: number
  crossInProgressCredits: number
  crossInProgressCount: number
  crossUpcomingCredits: number
  crossUpcomingCount: number
  crossProjectedCredits: number
  crossProjectedCount: number
  crossPassed: boolean
  crossProjectedPassed: boolean
  hasSelectionData: boolean
  /** 当前教学学期（由日期推算，如 `2026-2027学年第一学期`）。 */
  currentAcademicSemester: string
  /** 教务选课页当前选课学期（如 `2026-2027学年第二学期`）。 */
  currentSemester: string
  courses: CourseCreditItem[]
  planCourses: Array<
    PlanElectiveCourse & {
      status: CourseCreditStatus | 'not_taken'
      earnedCredit: number
      grade: string
      semester: string
    }
  >
  advisoryNotes: string[]
}
