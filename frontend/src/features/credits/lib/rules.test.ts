import { describe, it, expect } from 'vitest'
import {
  buildMajorElectiveReport,
  buildReport,
  compareSemester,
  fmtCredit,
  getCurrentAcademicSemester,
  reconcileCourseStatuses,
} from './rules'
import type {
  ModuleStat,
  ParsedCourse,
  SelectionSnapshot,
  TranscriptRecord,
} from '../types'

function r(module: string, earned: number, course: string): TranscriptRecord {
  return {
    course,
    displayName: course,
    module,
    credit: earned,
    earnedCredit: earned,
    grade: '90',
    category: '',
    semester: '',
  }
}

/** 全部达标的基准选课集（A2 / B4 / C2含四史 / D3含美育2+劳动1 / E2）。 */
function basePass(): TranscriptRecord[] {
  return [
    r('A', 2, '经典照耀青春讲堂'),
    r('B', 2, '算法与程序的奥秘'),
    r('B', 2, '动手学AI'),
    r('C', 1, '四史/改革开放史'),
    r('C', 1, '数字影视编导与制作'),
    r('D', 2, '美育/新疆民族舞蹈1'),
    r('D', 1, '劳动/大学生劳动教育'),
    r('E', 2, '数学竞赛选讲II'),
  ]
}

const mod = (modules: ModuleStat[], m: string) =>
  modules.find((x) => x.module === m)!

describe('buildReport — 全部达标', () => {
  const report = buildReport(basePass())

  it('总体通过、无未达标项', () => {
    expect(report.passed).toBe(true)
    expect(report.failedReasons).toHaveLength(0)
  })

  it('展示 A–E 五个模块且均达标', () => {
    expect(report.modules.map((m) => m.module)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(report.modules.every((m) => m.passed)).toBe(true)
  })

  it('模块学分汇总正确', () => {
    expect(mod(report.modules, 'B').earnedCredits).toBe(4)
    expect(mod(report.modules, 'D').earnedCredits).toBe(3)
  })

  it('C 含四史、D 含美育与劳动的特殊项通过', () => {
    expect(mod(report.modules, 'C').specials[0]?.passed).toBe(true)
    const d = mod(report.modules, 'D')
    expect(d.specials.find((s) => s.keyword === '美育')?.passed).toBe(true)
    expect(d.specials.find((s) => s.keyword === '劳动')?.passed).toBe(true)
  })
})

describe('buildReport — 缺失模块', () => {
  it('完全没选 E 模块 → E 不达标、总体不通过', () => {
    const recs = basePass().filter((x) => x.module !== 'E')
    const report = buildReport(recs)
    const e = mod(report.modules, 'E')
    expect(e.earnedCredits).toBe(0)
    expect(e.meetsMin).toBe(false)
    expect(e.passed).toBe(false)
    expect(report.passed).toBe(false)
    expect(report.failedReasons.some((s) => s.includes('模块E'))).toBe(true)
  })
})

describe('buildReport — 特殊要求未达标', () => {
  it('C 模块够 2 学分但缺四史 → 不通过', () => {
    const recs = [
      ...basePass().filter((x) => x.module !== 'C'),
      r('C', 1, '数字影视编导与制作'),
      r('C', 1, '名画鉴赏'),
    ]
    const report = buildReport(recs)
    const c = mod(report.modules, 'C')
    expect(c.meetsMin).toBe(true)
    expect(c.specials[0]?.passed).toBe(false)
    expect(c.passed).toBe(false)
    expect(report.failedReasons.some((s) => s.includes('四史'))).toBe(true)
  })

  it('D 模块美育仅 1 学分 → 不通过', () => {
    const recs = [
      ...basePass().filter((x) => x.module !== 'D'),
      r('D', 1, '美育/舞蹈'),
      r('D', 1, '劳动/劳动教育'),
    ]
    const report = buildReport(recs)
    expect(report.passed).toBe(false)
    expect(report.failedReasons.some((s) => s.includes('美育'))).toBe(true)
  })

  it('D 模块缺劳动 → 不通过', () => {
    const recs = [
      ...basePass().filter((x) => x.module !== 'D'),
      r('D', 2, '美育/舞蹈'),
      r('D', 1, '书法艺术'),
    ]
    const report = buildReport(recs)
    expect(report.passed).toBe(false)
    expect(report.failedReasons.some((s) => s.includes('劳动'))).toBe(true)
  })
})

describe('buildReport — 非必修模块', () => {
  it('额外模块 F 不影响总体结论，且按选修展示', () => {
    const recs = [...basePass(), r('F', 1, '某尔雅课')]
    const report = buildReport(recs)
    const f = mod(report.modules, 'F')
    expect(f.required).toBe(false)
    expect(f.minCredits).toBe(0)
    expect(f.passed).toBe(true)
    expect(report.passed).toBe(true)
  })
})

describe('fmtCredit', () => {
  it.each([
    [2, '2'],
    [0, '0'],
    [2.5, '2.5'],
    [4, '4'],
    [0.25, '0.25'],
  ])('fmtCredit(%d) -> %s', (n, expected) => {
    expect(fmtCredit(n)).toBe(expected)
  })
})

describe('compareSemester', () => {
  it('按学年与学期号正确排序', () => {
    expect(
      compareSemester('2025-2026学年第二学期', '2026-2027学年第一学期'),
    ).toBeLessThan(0)
    expect(
      compareSemester('2026-2027学年第一学期', '2026-2027学年第二学期'),
    ).toBeLessThan(0)
    expect(
      compareSemester('2026-2027学年第二学期', '2026-2027学年第二学期'),
    ).toBe(0)
  })
})

function pc(
  code: string,
  name: string,
  credit: number,
  earnedCredit: number,
  semester: string,
  opts: Partial<ParsedCourse> = {},
): ParsedCourse {
  return {
    code,
    course: `[${code}]${name}`,
    displayName: name,
    credit,
    earnedCredit,
    grade: earnedCredit > 0 ? '90.0' : '45.0',
    category: '专业-24/选修课-24',
    nature: '初修',
    semester,
    genEdModule: null,
    ...opts,
  }
}

describe('reconcileCourseStatuses — 区分已修 / 本学期在修 / 下学期已选 / 已选无成绩 / 未通过', () => {
  // 模拟当前日期：2026-12-14 → 当前教学学期为 2026-2027学年第一学期
  const NOW = new Date(2026, 11, 14)

  it('按校历推算当前教学学期', () => {
    expect(getCurrentAcademicSemester(new Date(2026, 11, 14))).toBe(
      '2026-2027学年第一学期',
    )
    expect(getCurrentAcademicSemester(new Date(2027, 0, 10))).toBe(
      '2026-2027学年第一学期',
    )
    expect(getCurrentAcademicSemester(new Date(2027, 3, 15))).toBe(
      '2026-2027学年第二学期',
    )
  })

  it('准确区分 earned / in_progress / upcoming / ungraded_past / failed 且重修去重', () => {
    const transcript: ParsedCourse[] = [
      pc('100446', '电路与电子学', 2, 2, '2024-2025学年第二学期'),
      // 曾挂科但后来重修通过 → 仅计一次 earned
      pc('100546', '算法设计与分析', 2, 0, '2025-2026学年第一学期', { grade: '52.0' }),
      pc('100546', '算法设计与分析', 2, 2, '2025-2026学年第二学期', { nature: '重修', grade: '82.0' }),
      // 挂科且未重修
      pc('100549', '云计算技术', 2, 0, '2025-2026学年第二学期', { grade: '41.0' }),
      // 曾挂科但下学期正在选重修 → upcoming
      pc('122000026', '计算机系统结构', 2, 0, '2025-2026学年第二学期', { grade: '49.0' }),
    ]

    const selection = [
      // 往期（2025-2026-2）已选但有效成绩单中无记录 → ungraded_past
      {
        code: '122000003',
        course: '[122000003]Python语言程序设计',
        name: 'Python语言程序设计',
        credit: 2,
        category: '理论课 专业-24/选修课-24',
        status: '选中',
        semester: '2025-2026学年第二学期',
      },
      // 本学期（2026-2027-1）在修未期末 → in_progress
      {
        code: '122000001',
        course: '[122000001]Linux系统管理与编程环境',
        name: 'Linux系统管理与编程环境',
        credit: 2,
        category: '理论课 专业-24/选修课-24',
        status: '选中',
        semester: '2026-2027学年第一学期',
      },
      // 下学期（2026-2027-2）已选尚未开课 → upcoming
      {
        code: '122000149',
        course: '[122000149]大数据分析',
        name: '大数据分析',
        credit: 2,
        category: '理论课 专业-24/选修课-24',
        status: '选中',
        semester: '2026-2027学年第二学期',
      },
      // 此前挂科、下学期已选重修 → upcoming
      {
        code: '122000026',
        course: '[122000026]计算机系统结构',
        name: '计算机系统结构',
        credit: 2,
        category: '理论课 专业-24/选修课-24',
        status: '选中',
        semester: '2026-2027学年第二学期',
      },
    ]

    const items = reconcileCourseStatuses(
      transcript,
      selection,
      '2026-2027学年第二学期',
      '',
      NOW,
    )
    const byCode = new Map(items.map((x) => [x.code, x]))

    expect(byCode.get('100446')?.status).toBe('earned')
    expect(byCode.get('100446')?.earnedCredit).toBe(2)

    expect(byCode.get('100546')?.status).toBe('earned')
    expect(byCode.get('100546')?.earnedCredit).toBe(2)
    expect(byCode.get('100546')?.statusNote).toContain('重修通过')

    expect(byCode.get('100549')?.status).toBe('failed')
    expect(byCode.get('100549')?.earnedCredit).toBe(0)

    expect(byCode.get('122000003')?.status).toBe('ungraded_past')
    expect(byCode.get('122000003')?.earnedCredit).toBe(0)

    expect(byCode.get('122000001')?.status).toBe('in_progress')
    expect(byCode.get('122000001')?.earnedCredit).toBe(0)

    expect(byCode.get('122000149')?.status).toBe('upcoming')
    expect(byCode.get('122000149')?.earnedCredit).toBe(0)

    expect(byCode.get('122000026')?.status).toBe('upcoming')
    expect(byCode.get('122000026')?.statusNote).toContain('重修')
  })
})

describe('buildMajorElectiveReport — 2024/2025 计科专业选修自查', () => {
  const NOW = new Date(2026, 11, 14)

  it('按真实三年级数据汇总：已获 12 + 本学期在修 4 + 下学期已选 9 = 预计 25', () => {
    const transcript: ParsedCourse[] = [
      pc('122000194', '信息学科导论（计科）', 0.5, 0.5, '2024-2025学年第一学期'),
      pc('100446', '电路与电子学', 2, 2, '2024-2025学年第二学期'),
      pc('122000147', '电路与电子学实验', 0.5, 0.5, '2024-2025学年第二学期'),
      pc('100195', '数字电路', 3, 3, '2025-2026学年第一学期'),
      pc('122000043', '数字电路实验', 1, 1, '2025-2026学年第一学期'),
      pc('100546', '算法设计与分析', 2, 2, '2025-2026学年第二学期'),
      pc('122000148', '面向对象程序设计', 3, 3, '2025-2026学年第二学期'),
      // 非专业选修（核心课）→ 应被排除
      pc('122000144', '软件工程（专创）', 3, 3, '2025-2026学年第二学期', {
        category: '专业-24/核心课-24',
      }),
    ]

    const selection: SelectionSnapshot = {
      currentSemester: '2026-2027学年第二学期',
      nj: '2024',
      zydm: '1040',
      zymc: '计算机科学与技术',
      courses: [
        // 本学期（2026-2027-1）在修未期末（4 学分）
        {
          code: '122000001',
          course: '[122000001]Linux系统管理与编程环境',
          name: 'Linux系统管理与编程环境',
          credit: 2,
          category: '理论课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第一学期',
        },
        {
          code: '122000064',
          course: '[122000064]智能手机应用开发（专创）',
          name: '智能手机应用开发（专创）',
          credit: 2,
          category: '实验课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第一学期',
        },
        // 下学期（2026-2027-2）选课阶段尚未开课（9 学分）
        {
          code: '122000149',
          course: '[122000149]大数据分析',
          name: '大数据分析',
          credit: 2,
          category: '理论课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第二学期',
        },
        {
          code: '122000150',
          course: '[122000150]大数据分析实验',
          name: '大数据分析实验',
          credit: 1,
          category: '实验课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第二学期',
        },
        {
          code: '122000227',
          course: '[122000227]专业资格认证',
          name: '专业资格认证',
          credit: 2,
          category: '理论课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第二学期',
        },
        {
          code: '122000228',
          course: '[122000228]具身智能',
          name: '具身智能',
          credit: 2,
          category: '理论课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第二学期',
        },
        {
          code: '122000229',
          course: '[122000229]自然语言处理（研）',
          name: '自然语言处理（研）',
          credit: 2,
          category: '理论课 专业-24/选修课-24',
          status: '选中',
          semester: '2026-2027学年第二学期',
        },
      ],
    }

    const rep = buildMajorElectiveReport(transcript, selection, NOW)
    expect(rep.earnedCredits).toBe(12)
    expect(rep.inProgressCredits).toBe(4)
    expect(rep.upcomingCredits).toBe(9)
    expect(rep.projectedCredits).toBe(25)
    expect(rep.ungradedPastCredits).toBe(0)
    expect(rep.failedCredits).toBe(0)
    expect(rep.passed).toBe(false)
    // 总量 25 学分虽超过 24，但外学院学科交叉为 0 学分（需 ≥4 学分且 ≥2 门）→ 仍差 4 学分、未达标
    expect(rep.crossProjectedCredits).toBe(0)
    expect(rep.crossProjectedPassed).toBe(false)
    expect(rep.projectedPassed).toBe(false)
    expect(rep.shortfallCredits).toBe(12)
    expect(rep.projectedShortfallCredits).toBe(4)
    // 8 门蓝星必选课：已修 7 门 + 本学期在修 1 门（智能手机应用开发）→ 预计全部覆盖
    expect(rep.mandatoryTotalCount).toBe(8)
    expect(rep.mandatoryTotalCredits).toBe(14)
    expect(rep.mandatoryEarnedCount).toBe(7)
    expect(rep.mandatoryInProgressCount).toBe(1)
    expect(rep.mandatoryMissingCourses).toHaveLength(0)
    expect(rep.mandatoryPassed).toBe(false)
    expect(rep.mandatoryProjectedPassed).toBe(true)
    expect(rep.planCourses).toHaveLength(20)
    expect(rep.planCourses.find((p) => p.code === '122000148')?.status).toBe(
      'earned',
    )
    expect(rep.planCourses.find((p) => p.code === '122000001')?.status).toBe(
      'in_progress',
    )
    expect(rep.planCourses.find((p) => p.code === '122000149')?.status).toBe(
      'upcoming',
    )
    expect(rep.planCourses.find((p) => p.code === '100549')?.status).toBe(
      'not_taken',
    )
  })
})

describe('buildReport — 结合选课结果附加通识未出分条目', () => {
  it('往期已选无成绩的通识课进入 pendingItems，不 inflate earnedCredits', () => {
    const selection: SelectionSnapshot = {
      currentSemester: '2026-2027学年第二学期',
      nj: '2024',
      zydm: '1040',
      zymc: '计算机科学与技术',
      courses: [
        {
          code: '503001180',
          course: '[503001180]诗意的人学（尔雅通识选修·C模块）',
          name: '诗意的人学（尔雅通识选修·C模块）',
          credit: 1,
          category: 'C.历史、文学与文化 通识教育/任选课',
          status: '选中',
          semester: '2025-2026学年第二学期',
        },
      ],
    }
    const rep = buildReport(basePass(), selection, new Date(2026, 11, 14))
    const c = mod(rep.modules, 'C')
    expect(c.earnedCredits).toBe(2)
    expect(c.pendingItems).toHaveLength(1)
    expect(c.pendingItems?.[0]?.status).toBe('ungraded_past')
  })
})

describe('buildMajorElectiveReport — 外学院学科交叉 4 学分排除计算机学院课程', () => {
  it('计算机学院开设的学科交叉课不计入外学院 4 学分；其他学院开放选修/学科交叉课计入', () => {
    const transcript: ParsedCourse[] = [
      // 计算机学院本院课（即便在附件3里或类别含学科交叉，也不能算外学院 4 学分）
      pc('122000023', '机器学习(专创)', 2, 2, '2025-2026学年第二学期', {
        category: '专业-24/学科交叉课',
      }),
      pc('122000096', '网络安全法', 2, 2, '2025-2026学年第二学期', {
        category: '专业-24/选修课-24',
      }),
      // 外学院学科交叉课 1（法学院 商法，在教务里为 专业-24/选修课-24）
      pc('020595', '商法', 2, 2, '2025-2026学年第二学期', {
        category: '专业-24/选修课-24',
      }),
      // 外学院学科交叉课 2（交通运输工程学院 智能汽车，在教务里为 开放选修/任选课）
      pc('136000089', '智能汽车', 2, 2, '2025-2026学年第二学期', {
        category: '开放选修/任选课',
      }),
    ]

    const rep = buildMajorElectiveReport(transcript, null)
    // 4 门共 8 学分均纳入专业选修总学分池
    expect(rep.earnedCredits).toBe(8)
    // 外学院学科交叉仅计 商法(2) + 智能汽车(2) = 4 学分 / 2 门（排除 122000023、122000096）
    expect(rep.crossEarnedCredits).toBe(4)
    expect(rep.crossEarnedCount).toBe(2)
    expect(rep.crossPassed).toBe(true)

    const byCode = new Map(rep.courses.map((c) => [c.code, c]))
    expect(byCode.get('122000023')?.isCrossDisciplinary).toBe(false)
    expect(byCode.get('122000023')?.isCsOwnCourse).toBe(true)
    expect(byCode.get('020595')?.isCrossDisciplinary).toBe(true)
    expect(byCode.get('020595')?.offeringDept).toBe('法学院')
    expect(byCode.get('136000089')?.isCrossDisciplinary).toBe(true)
    expect(byCode.get('136000089')?.offeringDept).toBe('交通运输工程学院')
  })

  it('大三下新增课表：100048/100513 非 122 开头也按计算机学院排除；123000222/126000438 计入外学院交叉', () => {
    const transcript: ParsedCourse[] = [
      // 非 122 开头但属于计算机学院的学科交叉课 → 不得计入外学院交叉 4 学分
      pc('100048', '移动通信', 2, 2, '2026-2027学年第二学期', {
        category: '专业-24/学科交叉课-选修24',
      }),
      pc('100513', '物联网技术与应用', 2, 2, '2026-2027学年第二学期', {
        category: '专业-24/选修课-24',
      }),
      // 大三下选课页抓回的外学院学科交叉课
      pc('123000222', '科技写作与表达', 2, 2, '2026-2027学年第二学期', {
        category: '专业-24/学科交叉课-选修24',
      }),
      pc('126000438', '实验设计与数据处理方法', 2, 2, '2026-2027学年第二学期', {
        category: '专业-24/学科交叉课-选修24',
      }),
      // 软件学院核心课（不应被误判为选修）
      pc('129000048', '信息检索与论文写作', 1, 1, '2026-2027学年第二学期', {
        category: '专业-24/核心课-24',
      }),
    ]

    const rep = buildMajorElectiveReport(transcript, null)
    expect(rep.earnedCredits).toBe(8)
    expect(rep.inMajorEarnedCredits).toBe(4)
    expect(rep.crossEarnedCredits).toBe(4)
    expect(rep.crossEarnedCount).toBe(2)
    expect(rep.crossPassed).toBe(true)

    const byCode = new Map(rep.courses.map((c) => [c.code, c]))
    expect(byCode.get('100048')?.isCsOwnCourse).toBe(true)
    expect(byCode.get('100048')?.isCrossDisciplinary).toBe(false)
    expect(byCode.get('100513')?.isCsOwnCourse).toBe(true)
    expect(byCode.get('100513')?.isCrossDisciplinary).toBe(false)
    expect(byCode.get('123000222')?.isCrossDisciplinary).toBe(true)
    expect(byCode.get('123000222')?.offeringDept).toBe('机械工程学院（智能制造现代产业学院）')
    expect(byCode.get('126000438')?.isCrossDisciplinary).toBe(true)
    expect(byCode.get('126000438')?.offeringDept).toBe('纺织与服装学院')
    expect(byCode.has('129000048')).toBe(false)
  })
})
