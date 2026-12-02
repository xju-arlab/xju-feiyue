import { useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton'
import { ErrorState } from '@/components/common/ErrorState'
import { downloadHomework } from '@/api/endpoints/homeworks'
import { useHomeworkRecords } from '../../hooks/useHomeworks'
import { errMsg } from '../../hooks/keys'
import { CourseTag, SubmissionTag } from './HomeworkBadges'
import { formatHomeworkTime, homeworkTitle } from './helpers'

type Props = { id: string | null; onClose: () => void }
export function HomeworkRecords({ id, onClose }: Props) {
  const { data, isPending, isError, refetch } = useHomeworkRecords(id)
  const [downloading, setDownloading] = useState(false)
  async function download(filename: string, sid?: string) {
    if (!id || downloading) return
    setDownloading(true)
    try {
      await downloadHomework(id, filename, sid)
    } catch (e) {
      toast.error(errMsg(e, '下载失败'))
    } finally {
      setDownloading(false)
    }
  }
  return (
    <Sheet
      open={Boolean(id)}
      onOpenChange={(value) => {
        if (!value) onClose()
      }}
    >
      <SheetContent className="hw-records-sheet" aria-describedby={undefined}>
        <SheetTitle className="pr-5 font-serif text-xl">
          {data ? homeworkTitle(data.homework) : '提交记录'}
        </SheetTitle>
        {isPending ? (
          <LoadingSkeleton preset="list" count={3} />
        ) : isError || !data ? (
          <ErrorState
            title="提交记录加载失败"
            message="请稍后重试。"
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <div className="hw-records-meta">
              <CourseTag course={data.homework.course} />
              <time dateTime={data.homework.dueAt}>
                {formatHomeworkTime(data.homework.dueAt)} 截止
              </time>
            </div>
            <div className="hw-collection-rule">
              <span>{data.homework.allowOriginalWordFilename ? '归档命名' : '文件命名规则'}</span>
              <span>
                {data.homework.requiredQuestions?.length
                  ? '班级_学号_姓名XitiM_N.zip'
                  : data.homework.namingOrder === 'class-id-name'
                    ? '班级-学号-姓名'
                    : '班级-姓名-学号'}
              </span>
              <span className="hw-collection-count">
                {data.homework.submittedCount} / {data.homework.totalCount} 已提交
              </span>
            </div>
            <div className="hw-records-actions">
              <h2>提交记录</h2>
              <button
                className="hw-button hw-ghost"
                disabled={downloading || !data.homework.submittedCount}
                onClick={() =>
                  void download(`${data.homework.course}-${homeworkTitle(data.homework)}.zip`)
                }
              >
                <Download size={14} aria-hidden />
                {downloading ? '下载中…' : '下载全部'}
              </button>
            </div>
            <div
              className="hw-records-scroll"
              tabIndex={0}
              role="region"
              aria-label="提交记录，窄屏可左右滚动"
            >
              <table className="hw-records-table">
                <colgroup>
                  <col className="hw-record-person" />
                  <col className="hw-record-file" />
                  <col className="hw-record-time" />
                  <col className="hw-record-state" />
                </colgroup>
                <thead>
                  <tr>
                    <th>姓名</th>
                    <th>文件名</th>
                    <th>提交时间</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {data.records.map((r) => (
                    <tr key={r.sid}>
                      <td>{r.name}</td>
                      <td>
                        {r.filename ? (
                          <button
                            className="hw-file-link"
                            title={r.filename}
                            disabled={downloading}
                            onClick={() => void download(r.filename!, r.sid)}
                          >
                            {r.files?.length ? `${r.files.length} 个压缩包` : r.filename}
                          </button>
                        ) : (
                          <span className="hw-muted">—</span>
                        )}
                      </td>
                      <td className="hw-record-date">
                        {r.submittedAt ? formatHomeworkTime(r.submittedAt) : '—'}
                      </td>
                      <td>
                        <SubmissionTag submitted={Boolean(r.filename)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
