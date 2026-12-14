/**
 * 学分统计 —— 学校通识选修 & 2024/2025 级计科专业选修要求配置（集中可调）。
 *
 * 通识选修规则来源（新疆大学通识选修）：
 * - 每个模块获得学分不少于 2 学分；
 * - 模块 C 需含「四史」类课程 ≥ 1 学分；
 * - 模块 D 需含「美育」课程 ≥ 2 学分 且 劳动理论教育课 ≥ 1 学分。
 * 判定口径：「获得学分」列。
 *
 * 专业选修规则来源（计算机类专业指导性教学进程表 · 计算机科学与技术专业，2024/2025 级）：
 * - 专业选修课程应修 24 学分；
 * - 其中专业内选修课不低于 20 学分，学科交叉课程不低于 4 学分（且不少于 2 门）。
 */
import type { PlanElectiveCourse } from './types'

/** 每个必修模块的最低（获得）学分。 */
export const MODULE_MIN_CREDITS = 2

/** 学校规定必须修读的模块集合；缺失（0 学分）按不达标处理。 */
export const REQUIRED_MODULES = ['A', 'B', 'C', 'D', 'E'] as const

/** 模块中文名（与教务系统选课结果一致）。 */
export const MODULE_NAMES: Record<string, string> = {
  A: '哲学与社会科学',
  B: '自然科学与工程技术',
  C: '历史、文学与文化',
  D: '美育、体育与劳育',
  E: '专项提升与素质拓展',
}

/** 模块内「特殊课程」要求。keyword 命中课程名即计入该项学分。 */
export type SpecialRuleConfig = {
  key: string
  module: string
  /** 在课程名中匹配的关键字。 */
  keyword: string
  /** 该项最低学分。 */
  minCredits: number
  /** 展示名。 */
  label: string
}

export const SPECIAL_RULES: SpecialRuleConfig[] = [
  { key: 'c-sishi', module: 'C', keyword: '四史', minCredits: 1, label: '“四史”类课程' },
  { key: 'd-meiyu', module: 'D', keyword: '美育', minCredits: 2, label: '“美育”课程' },
  { key: 'd-labor', module: 'D', keyword: '劳动', minCredits: 1, label: '劳动理论教育课' },
]

/** 无法从 PDF 核验、仅作提示的要求。 */
export const ADVISORY_NOTES: string[] = [
  '需在学校开设的通识选修课轮次中选课（本工具无法从成绩单核验）。',
]

/** 2024 / 2025 级计算机科学与技术专业指导性教学进程表 —— 专业内选修课程清单（20 门，其中前 8 门带 * 为必选）。 */
export const CS_2024_2025_PLAN_ELECTIVES: readonly PlanElectiveCourse[] = [
  { code: '122000194', name: '信息学科导论（计科）', credit: 0.5, recommendedTerm: '1-1', season: '秋季', mandatory: true },
  { code: '100446', name: '电路与电子学', credit: 2, recommendedTerm: '1-2', season: '春季', mandatory: true },
  { code: '122000147', name: '电路与电子学实验', credit: 0.5, recommendedTerm: '1-2', season: '春季', mandatory: true },
  { code: '100195', name: '数字电路', credit: 3, recommendedTerm: '2-1', season: '秋季', mandatory: true },
  { code: '122000043', name: '数字电路实验', credit: 1, recommendedTerm: '2-1', season: '秋季', mandatory: true },
  { code: '100546', name: '算法设计与分析', credit: 2, recommendedTerm: '2-2', season: '春季', mandatory: true },
  { code: '122000148', name: '面向对象程序设计', credit: 3, recommendedTerm: '2-2', season: '春季', mandatory: true },
  { code: '122000064', name: '智能手机应用开发（专创）', credit: 2, recommendedTerm: '3-1', season: '秋季', mandatory: true },
  { code: '122000003', name: 'Python语言程序设计', credit: 2, recommendedTerm: '3-1', season: '秋季' },
  { code: '122000124', name: '计算机图形学', credit: 2, recommendedTerm: '3-1', season: '秋季' },
  { code: '122000001', name: 'Linux系统管理与编程环境', credit: 2, recommendedTerm: '3-1', season: '秋季' },
  { code: '122000026', name: '计算机系统结构', credit: 2, recommendedTerm: '3-1', season: '秋季' },
  { code: '122000149', name: '大数据分析', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000150', name: '大数据分析实验', credit: 1, recommendedTerm: '3-2', season: '春季' },
  { code: '100549', name: '云计算技术', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000227', name: '专业资格认证', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000228', name: '具身智能（学科前沿专题）', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000229', name: '自然语言处理（研）', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000230', name: '学术规范与论文写作（研）', credit: 2, recommendedTerm: '3-2', season: '春季' },
  { code: '122000159', name: '数据结构提高（专业进阶指导课）', credit: 2, recommendedTerm: '4-1', season: '秋季' },
]

export const CS_2024_2025_PLAN_BY_CODE: ReadonlyMap<string, PlanElectiveCourse> =
  new Map(CS_2024_2025_PLAN_ELECTIVES.map((c) => [c.code, c]))

/** 2024 / 2025 级计算机科学与技术专业选修自查规则配置。 */
export const CS_2024_2025_ELECTIVE_RULE = {
  ruleTitle: '2024 / 2025 级计算机科学与技术 · 专业选修三年级自查',
  cohorts: ['2024', '2025'] as const,
  major: '计算机科学与技术',
  requiredTotalCredits: 24,
  requiredInMajorMinCredits: 20,
  requiredCrossMinCredits: 4,
  requiredCrossMinCourses: 2,
  advisoryNotes: [
    '培养方案要求：专业选修课程应修满 24 学分，其中专业内选修课不低于 20 学分，学科交叉课程不低于 4 学分（且不少于 2 门）。',
    '外学院学科交叉 4 学分（≥2 门）不得计入计算机科学与技术学院开设的课程（如 122 开头的本院课），必须选修其他学院课程；内置学科交叉课表为大三第一学期参考版本，其他学期所选跨院课请结合下方明细手动核对。',
    '若某门课在往期选课结果中显示「选中」但有效成绩单中查无成绩，可能是未通过或成绩尚未录入，系统标为「已选无成绩」且不计入已获学分与预计学分，请回教务核实。',
  ],
} as const
