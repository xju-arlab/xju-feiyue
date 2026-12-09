import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Homework } from '@/api/schemas/homework'
import { HomeworkTab } from './HomeworkTab'
import { validateHomeworkBatch, validateHomeworkFile } from './helpers'

const api = vi.hoisted(() => ({ list: vi.fn(), upload: vi.fn(), records: vi.fn() }))
vi.mock('@/api/endpoints/homeworks', () => ({
  listHomeworks: api.list,
  uploadHomework: api.upload,
  getHomeworkRecords: api.records,
  createHomework: vi.fn(),
  downloadHomework: vi.fn(),
}))
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (select: (s: unknown) => unknown) =>
    select({ user: { sid: '20241401231', name: '赵文彪' } }),
}))
const expected = '计算机24-3-20241401231-赵文彪'
const prefix = '计算机24-3_20241401231_赵文彪'
function androidHomework(): Homework {
  return {
    ...items[0]!,
    course: '安卓作业',
    experimentNo: 3,
    title: 'Xiti3_1',
    requiredQuestions: ['Xiti3_1'],
    batchPrefixes: [prefix, `${expected}-`, prefix.replace('24-3', '24-3班')],
  }
}
let items: Homework[]
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <HomeworkTab className="计算机24-3" />
    </QueryClientProvider>,
  )
}
function row(course: string) {
  return screen.getByRole('article', { name: `${course} 实验 1 · 报告` })
}
function choose(course: string, file: File) {
  fireEvent.change(screen.getByLabelText(`${course} 实验 1 · 报告文件`), {
    target: { files: [file] },
  })
}
beforeEach(() => {
  vi.clearAllMocks()
  items = ['操作系统', '数据库原理'].map((course, i) => ({
    id: String(i + 1),
    course,
    experimentNo: 1,
    title: '报告',
    dueAt: '2026-11-12T15:59:00Z',
    namingClass: '计算机24-3',
    namingOrder: 'class-id-name',
    expectedFilename: expected,
    submission: null,
    submittedCount: 0,
    totalCount: 8,
    createdAt: '2026-11-09T00:00:00Z',
  }))
  api.list.mockImplementation(async () => ({ items: structuredClone(items), canManage: false }))
  api.upload.mockImplementation(async (id: string, file: File) => {
    const h = items.find((item) => item.id === id)!
    h.submission = { filename: file.name, size: file.size, submittedAt: '2026-11-10T00:00:00Z' }
    return h.submission
  })
})
afterEach(cleanup)

describe('homework submissions', () => {
  it.each(['doc', 'DOCX'])(
    'accepts original Word report names for OS assignments (%s)',
    async (ext) => {
      items[0]!.allowOriginalWordFilename = true
      mount()
      await screen.findByRole('article', { name: '操作系统 实验 1 · 报告' })
      const report = new File(['report'], `原始实验报告.${ext}`)
      choose('数据库原理', report)
      expect(
        within(row('数据库原理')).getByText('请核对文件名中的班级、学号和姓名'),
      ).toBeInTheDocument()
      choose('操作系统', report)
      expect(within(row('操作系统')).getByText('文件可提交')).toBeInTheDocument()
      fireEvent.click(within(row('操作系统')).getByRole('button', { name: '确认上传' }))
      await waitFor(() => expect(within(row('操作系统')).getByText('已提交')).toBeInTheDocument())
      expect(api.upload.mock.calls[0]?.slice(0, 2)).toEqual(['1', report])
    },
  )

  it('keeps pending files scoped to a homework across filters and submission', async () => {
    mount()
    await screen.findByRole('article', { name: '操作系统 实验 1 · 报告' })
    choose('操作系统', new File(['wrong'], '报告.txt'))
    choose('数据库原理', new File(['valid'], `${expected}.txt`))
    fireEvent.change(screen.getByLabelText('筛选课程'), { target: { value: '操作系统' } })
    expect(
      within(row('操作系统')).getByText('请核对文件名中的班级、学号和姓名'),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('筛选课程'), { target: { value: 'all' } })
    fireEvent.click(within(row('数据库原理')).getByRole('button', { name: '确认上传' }))
    await waitFor(() => expect(within(row('数据库原理')).getByText('已提交')).toBeInTheDocument())
    expect(api.upload).toHaveBeenCalledTimes(1)
    expect(api.upload.mock.calls[0]?.[0]).toBe('2')
    expect(
      within(row('操作系统')).getByText('请核对文件名中的班级、学号和姓名'),
    ).toBeInTheDocument()
    expect(within(row('操作系统')).getByText('未提交')).toBeInTheDocument()
  })
  it('routes a file dropped on the row itself and ignores non-file dragging', async () => {
    mount()
    await screen.findByRole('article', { name: '操作系统 实验 1 · 报告' })
    const file = new File(['content'], `${expected}.txt`)
    const transfer = {
      types: ['Files'],
      items: [{ kind: 'file' }],
      files: [file],
      dropEffect: 'none',
    }
    fireEvent.dragEnter(row('数据库原理'), { dataTransfer: transfer })
    expect(row('数据库原理')).toHaveClass('hw-dragover')
    expect(screen.getByRole('status')).toHaveTextContent('将文件拖到对应的作业行')
    fireEvent.drop(row('数据库原理'), { dataTransfer: transfer })
    expect(within(row('数据库原理')).getByText(file.name)).toBeInTheDocument()
    expect(within(row('操作系统')).queryByText(file.name)).not.toBeInTheDocument()
    expect(row('数据库原理')).not.toHaveClass('hw-dragover')
    const textDrag = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(textDrag, 'dataTransfer', { value: { types: ['text/plain'], items: [] } })
    fireEvent(row('操作系统'), textDrag)
    expect(textDrag.defaultPrevented).toBe(false)
    const outsideDrop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(outsideDrop, 'dataTransfer', { value: transfer })
    fireEvent(document, outsideDrop)
    expect(outsideDrop.defaultPrevented).toBe(true)
  })
  it('keeps the existing submission on invalid replacement and allows retry after a network failure', async () => {
    items[0]!.submission = {
      filename: `${expected}.pdf`,
      size: 100,
      submittedAt: '2026-11-09T01:00:00Z',
    }
    api.upload.mockRejectedValueOnce(new Error('网络中断'))
    mount()
    await screen.findByRole('article', { name: '操作系统 实验 1 · 报告' })
    choose('操作系统', new File(['wrong'], '错误.txt'))
    expect(within(row('操作系统')).getByText('已提交')).toBeInTheDocument()
    expect(
      within(row('操作系统')).queryByRole('button', { name: '确认上传' }),
    ).not.toBeInTheDocument()
    choose('操作系统', new File(['new'], `${expected}.txt`))
    fireEvent.click(within(row('操作系统')).getByRole('button', { name: '确认上传' }))
    await within(row('操作系统')).findByText('网络中断')
    expect(within(row('操作系统')).getByText('已提交')).toBeInTheDocument()
    fireEvent.click(within(row('操作系统')).getByRole('button', { name: '重试上传' }))
    await waitFor(() =>
      expect(within(row('操作系统')).queryByText('网络中断')).not.toBeInTheDocument(),
    )
    expect(api.upload).toHaveBeenCalledTimes(2)
    expect(items[0]!.submission?.filename).toBe(`${expected}.txt`)
  })
  it('validates the entire filename stem, limits and supported formats', () => {
    const homework = items[0]!
    expect(validateHomeworkFile(new File(['x'], `${expected}.PDF`), homework)).toBeNull()
    expect(
      validateHomeworkFile(new File(['x'], '计算机24-3-赵文彪-20241401231.pdf'), homework),
    ).toBe('学号应写在姓名前面')
    expect(
      validateHomeworkFile(new File(['x'], '计算机24-320241401231-赵文彪.pdf'), homework),
    ).toBe('班级和学号之间缺少连字符 -')
    expect(validateHomeworkFile(new File(['x'], `${expected}.html`), homework)).toContain(
      '暂不支持',
    )
    expect(validateHomeworkFile(new File(['x'], expected), homework)).toBe('请保留文件扩展名')
    const oversized = new File(['x'], `${expected}.zip`)
    Object.defineProperty(oversized, 'size', { value: 20 * 1024 * 1024 + 1 })
    expect(validateHomeworkFile(oversized, homework)).toContain('超过 20 MB')
  })

  it('shows each naming problem and the corrected name before sending a ZIP', async () => {
    items = [androidHomework()]
    mount()
    const assignment = await screen.findByRole('article', { name: '安卓作业 实验 3 · Xiti3_1' })
    const input = within(assignment).getByLabelText('安卓作业 实验 3 · Xiti3_1文件')
    const invalid = new File(['zip'], '计算机24-3_20241401231赵文彪xiti31.zip')
    fireEvent.change(input, { target: { files: [invalid] } })
    expect(within(assignment).getByText(/学号和姓名之间缺少下划线 _/)).toHaveTextContent(
      '题号开头的大小写应为 Xiti；章号和题号之间缺少下划线 _',
    )
    expect(within(assignment).getByText(`建议文件名 ${prefix}Xiti3_1.zip`)).toBeInTheDocument()
    expect(within(assignment).getByRole('button', { name: '提交 1 个压缩包' })).toBeDisabled()
    expect(api.upload).not.toHaveBeenCalled()

    const corrected = new File(['zip'], `${expected}-Xiti3_1.ZIP`)
    fireEvent.change(input, { target: { files: [corrected] } })
    expect(within(assignment).getByRole('button', { name: '提交 1 个压缩包' })).toBeEnabled()
  })

  it.each([
    ['计算机24-320241401231_赵文彪Xiti3_1.zip', '班级和学号之间缺少下划线 _'],
    ['计算机24-3＿20241401231__赵文彪Xiti3-1.zip', '章号和题号之间请使用一个英文下划线 _'],
    ['计算机24-2_20241401231_赵文彪Xiti3_1.zip', '班级应为「计算机24-3」'],
    ['计算机24-3-20241401232-赵文彪-Xiti3_1.zip', '学号应为「20241401231」'],
    ['计算机24-3_赵文彪_20241401231Xiti3_1.zip', '学号应写在姓名前面'],
    ['计算机24-3_20241401231_赵同学Xiti3_1.zip', '姓名应为「赵文彪」'],
    ['计算机24-3_赵文彪Xiti3_1.zip', '缺少学号'],
    [`${prefix}Xiti3_2.zip`, '题号 Xiti3_2 不在本次作业范围内'],
    [`${prefix}Xiti3_1 (1).zip`, '副本编号'],
    [`${prefix}Xiti3_1.zip.zip`, '重复写了 .zip'],
    [`${prefix}Xiti3_1.rar`, '文件应以 .zip 结尾'],
  ])('explains %s', (filename, reason) => {
    const result = validateHomeworkBatch([new File(['zip'], filename)], androidHomework())
    expect(result.parts[0]?.error).toContain(reason)
  })
})
