import type { Homework } from '@/api/schemas/homework'

export const MAX_HOMEWORK_BYTES = 20 * 1024 * 1024
export const MAX_HOMEWORK_BATCH_BYTES = 45 * 1024 * 1024
export const HOMEWORK_EXTENSIONS =
  '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.zip,.txt,.csv,.md'
export const homeworkTitle = (h: Homework) =>
  `实验 ${h.experimentNo}${h.title ? ` · ${h.title}` : ''}`
export function formatHomeworkTime(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}
export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
export function validateHomeworkFile(file: File, homework: Homework): string | null {
  if (file.size > MAX_HOMEWORK_BYTES) return '文件超过 20 MB，请压缩后重试'
  const dot = file.name.lastIndexOf('.')
  if (dot <= 0 || dot === file.name.length - 1) return '请保留文件扩展名'
  const ext = file.name.slice(dot).toLowerCase()
  if (!HOMEWORK_EXTENSIONS.split(',').includes(ext))
    return '暂不支持此文件格式，请转为文档或 ZIP 压缩包'
  if (homework.allowOriginalWordFilename && (ext === '.doc' || ext === '.docx')) return null
  const stem = file.name.slice(0, dot).normalize('NFC')
  const expected = homework.expectedFilename.normalize('NFC')
  if (stem === expected) return null
  const label = homework.namingClass.normalize('NFC')
  const nameFirst = homework.namingOrder === 'class-name-id'
  const identity = expected.slice(label.length + 1)
  const fields = nameFirst ? /^(.*)-([0-9]+)$/.exec(identity) : /^([0-9]+)-(.*)$/.exec(identity)
  const first = fields?.[1]
  const second = fields?.[2]
  if (first && second) {
    const firstLabel = nameFirst ? '姓名' : '学号'
    const secondLabel = nameFirst ? '学号' : '姓名'
    if (stem === `${label}-${second}-${first}`) return `${firstLabel}应写在${secondLabel}前面`
    const issues = separatorIssues(stem, label, first, second, firstLabel, secondLabel, false)
    if (issues) return issues.join('；')
  }
  return '请核对文件名中的班级、学号和姓名'
}

function separatorIssues(
  value: string,
  label: string,
  first: string,
  second: string,
  firstLabel: string,
  secondLabel: string,
  batch: boolean,
) {
  const escape = (part: string) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const gaps = '([_\\uFF3F\\uFF0D–—\\s-]*)'
  const pattern = new RegExp(
    `^${escape(label)}${gaps}${escape(first)}${gaps}${escape(second)}${gaps}$`,
  )
  const match = pattern.exec(value)
  if (!match) return
  const [, beforeFirst, beforeSecond, trailing] = match
  const legacy =
    batch &&
    ((beforeFirst === '-' && beforeSecond === '-') ||
      (trailing === '-' && [beforeFirst, beforeSecond].every((gap) => gap === '' || gap === '-')))
  const separator = batch && !legacy ? '_' : '-'
  const symbol = separator === '_' ? '下划线 _' : '连字符 -'
  const issues: string[] = []
  if (beforeFirst !== separator)
    issues.push(`班级和${firstLabel}之间${beforeFirst ? '请使用一个' : '缺少'}${symbol}`)
  if (beforeSecond !== separator)
    issues.push(`${firstLabel}和${secondLabel}之间${beforeSecond ? '请使用一个' : '缺少'}${symbol}`)
  if (legacy && trailing !== '-') issues.push('连字符格式的姓名和题号之间需要一个连字符 -')
  else if (!legacy && trailing)
    issues.push(batch ? '姓名后请直接接题号，去掉中间的分隔符' : '请去掉文件名末尾多余的分隔符')
  return issues
}

function batchIdentityIssues(prefix: string, homework: Homework) {
  const prefixes = homework.batchPrefixes ?? []
  if (prefixes.includes(prefix)) return []
  const label = homework.namingClass.normalize('NFC')
  const alternate = label.endsWith('班') ? label.slice(0, -1) : `${label}班`
  const expected = prefixes[0]?.slice(label.length + 1)
  const [, sid, name] = /^([0-9]+)_(.*)$/.exec(expected ?? '') ?? []
  if (sid && name) {
    const classNames = [label, alternate].filter(Boolean)
    for (const className of classNames) {
      if (prefix === `${className}_${name}_${sid}` || prefix === `${className}-${name}-${sid}-`)
        return ['学号应写在姓名前面']
      const issues = separatorIssues(prefix, className, sid, name, '学号', '姓名', true)
      if (issues?.length) return issues
      if (!prefix.startsWith(className)) continue
      const suffix = prefix.slice(className.length)
      if ([`_${name}`, `__${name}`, `-${name}-`].includes(suffix)) return [`缺少学号「${sid}」`]
      const fields = /^[_ -]+([0-9]+)(?:[_ -]+(.*))?$/.exec(suffix)
      if (!fields) continue
      const [, actualSid, actualName] = fields
      const issuesForFields: string[] = []
      if (actualSid !== sid) issuesForFields.push(`学号应为「${sid}」`)
      if (!actualName) issuesForFields.push(`缺少姓名「${name}」`)
      else if (actualName !== name && actualName !== `${name}-`)
        issuesForFields.push(`姓名应为「${name}」`)
      if (issuesForFields.length) return issuesForFields
    }
    // Anchor on the expected student number so a hyphen inside the class isn't a field break.
    const classField = new RegExp(`^(.*?)[_ -]+${sid}[_ -]+`).exec(prefix)?.[1]
    if (classField !== undefined && !classNames.includes(classField)) {
      return [classField ? `班级应为「${label}」` : `缺少班级「${label}」`]
    }
  }
  return ['请核对题号前的班级、学号和姓名']
}

function explainBatchFilename(filename: string, homework: Homework) {
  const required = homework.requiredQuestions ?? []
  const issues: string[] = []
  const name = filename.normalize('NFC')
  let stem = name.trim()
  if (stem !== name) issues.push('请去掉文件名前后的空格')
  if (/\.zip$/i.test(stem)) {
    stem = stem.slice(0, -4)
    if (/\.zip$/i.test(stem)) {
      issues.push('文件名末尾重复写了 .zip')
      stem = stem.replace(/(?:\.zip)+$/i, '')
    }
  } else if (/．zip$/i.test(stem)) {
    issues.push('请把扩展名前的全角句点改成英文句点 .')
    stem = stem.slice(0, -4)
  } else {
    issues.push('请选择 ZIP 压缩包，文件应以 .zip 结尾')
    stem = stem.replace(/\.[a-z0-9]+$/i, '')
  }
  if (/\s*\([0-9]+\)$/.test(stem)) {
    issues.push('请去掉题号后多余的副本编号，如 (1)')
    stem = stem.replace(/\s*\([0-9]+\)$/, '')
  }

  const marker = stem.toLowerCase().lastIndexOf('xiti')
  let question: string | undefined
  if (marker < 0) {
    issues.push('文件名末尾应带上 Xiti 开头的题号')
  } else {
    issues.push(...batchIdentityIssues(stem.slice(0, marker), homework))
    if (stem.slice(marker, marker + 4) !== 'Xiti') issues.push('题号开头的大小写应为 Xiti')
    const numbers = stem.slice(marker + 4)
    const separated = /^([0-9]+)([_\uFF3F\uFF0D–—.\s-]+)([0-9]+)$/.exec(numbers)
    if (separated) {
      if (separated[2] !== '_') issues.push('章号和题号之间请使用一个英文下划线 _')
      const code = `Xiti${separated[1]}_${separated[3]}`
      if (required.includes(code)) question = code
      else issues.push(`题号 ${code} 不在本次作业范围内`)
    } else if (/^[0-9]{2,}$/.test(numbers)) {
      issues.push('章号和题号之间缺少下划线 _')
      const matches = required.filter((code) => code.slice(4).replace('_', '') === numbers)
      if (matches.length === 1) question = matches[0]
    } else {
      issues.push('题号应写成 Xiti章号_题号，例如 Xiti3_1')
    }
  }
  const prefix = homework.batchPrefixes?.[0]
  const example = question ?? required[0]
  return {
    error: issues.join('；') || '请核对文件名',
    example: prefix && example ? `${prefix}${example}.zip` : undefined,
    exampleOnly: !question && required.length > 1,
  }
}
export function matchQuestion(filename: string, homework: Homework) {
  const normalized = filename.normalize('NFC')
  if (!normalized.toLowerCase().endsWith('.zip')) return
  const stem = normalized.slice(0, -4)
  return homework.requiredQuestions?.find((question) =>
    homework.batchPrefixes?.some((prefix) => stem === prefix + question),
  )
}

export function validateHomeworkBatch(files: File[], homework: Homework) {
  const seen = new Set<string>()
  const parts = files.map((file) => {
    const question = matchQuestion(file.name, homework)
    if (!question) return { file, question, ...explainBatchFilename(file.name, homework) }
    let error: string | undefined
    if (seen.has(question)) error = `${question} 重复`
    else if (file.size === 0 || file.size > MAX_HOMEWORK_BYTES) error = '文件须非空且不超过 20 MB'
    seen.add(question)
    return { file, question, error, example: undefined, exampleOnly: false }
  })
  const missing = homework.requiredQuestions?.filter((question) => !seen.has(question)) ?? []
  const tooLarge = files.reduce((total, file) => total + file.size, 0) > MAX_HOMEWORK_BATCH_BYTES
  return { parts, missing, tooLarge }
}
export function isFileDrag(transfer: DataTransfer | null) {
  return Boolean(
    transfer &&
    (Array.from(transfer.types).includes('Files') ||
      Array.from(transfer.items ?? []).some((item) => item.kind === 'file')),
  )
}
