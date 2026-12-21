import { useState, type FormEvent } from 'react'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { TextbookBook } from '@/api/schemas/textbook'
import { useAddBook, useUpdateBook } from '../../hooks/useTextbooks'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaignId: string
  book?: TextbookBook | undefined
}

export function BookFormDialog({ open, onOpenChange, campaignId, book }: Props) {
  const isEdit = Boolean(book)
  const addMut = useAddBook(campaignId)
  const updateMut = useUpdateBook(campaignId)
  const busy = addMut.isPending || updateMut.isPending

  const [courseName, setCourseName] = useState(book?.courseName ?? '')
  const [courseType, setCourseType] = useState(book?.courseType ?? '必修')
  const [teacher, setTeacher] = useState(book?.teacher ?? '')
  const [title, setTitle] = useState(book?.title ?? '')
  const [isbn, setIsbn] = useState(book?.isbn ?? '')
  const [publisher, setPublisher] = useState(book?.publisher ?? '')
  const [author, setAuthor] = useState(book?.author ?? '')
  const [edition, setEdition] = useState(book?.edition ?? '')
  const [officialCoverUrl, setOfficialCoverUrl] = useState(book?.officialCoverUrl ?? '')
  const [samplePdfUrl, setSamplePdfUrl] = useState(book?.samplePdfUrl ?? '')
  const [estimatedPrice, setEstimatedPrice] = useState(
    book ? String(book.estimatedPrice) : '0',
  )
  const [discountRate, setDiscountRate] = useState(
    book ? String(book.discountRate) : '0.78',
  )
  const [finalPrice, setFinalPrice] = useState(
    book?.finalPrice !== null && book?.finalPrice !== undefined ? String(book.finalPrice) : '',
  )
  const [mandatory, setMandatory] = useState(book?.mandatory ?? false)
  const [editionChangeNote, setEditionChangeNote] = useState(book?.editionChangeNote ?? '')
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const cn = courseName.trim()
    const t = title.trim()
    if (!cn || !t) {
      setError('课程名称和教材书名不能为空')
      return
    }
    const est = Number(estimatedPrice)
    const disc = Number(discountRate)
    if (!Number.isFinite(est) || est < 0) {
      setError('预估定价必须为非负数字')
      return
    }
    if (!Number.isFinite(disc) || disc <= 0 || disc > 1) {
      setError('折扣率须在 0 到 1 之间（如 0.78 表示 78 折，1 表示无折扣）')
      return
    }
    const fpTrim = finalPrice.trim()
    let fpVal: number | null = null
    if (fpTrim !== '') {
      const parsed = Number(fpTrim)
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError('最终单价必须为非负数字')
        return
      }
      fpVal = parsed
    }

    setError('')
    try {
      if (isEdit && book) {
        await updateMut.mutateAsync({
          bookId: book.id,
          body: {
            courseName: cn,
            courseType: courseType.trim() || '必修',
            teacher: teacher.trim(),
            title: t,
            isbn: isbn.trim(),
            publisher: publisher.trim(),
            author: author.trim(),
            edition: edition.trim(),
            estimatedPrice: est,
            discountRate: disc,
            finalPrice: fpVal,
            clearFinalPrice: fpVal === null && book.finalPrice !== null,
            mandatory,
            editionChangeNote: editionChangeNote.trim(),
          },
        })
      } else {
        await addMut.mutateAsync({
          courseName: cn,
          courseType: courseType.trim() || '必修',
          teacher: teacher.trim(),
          title: t,
          isbn: isbn.trim(),
          publisher: publisher.trim(),
          author: author.trim(),
          edition: edition.trim(),
          officialCoverUrl: officialCoverUrl.trim() || null,
          samplePdfUrl: samplePdfUrl.trim() || null,
          estimatedPrice: est,
          discountRate: disc,
          finalPrice: fpVal,
          mandatory,
          editionChangeNote: editionChangeNote.trim(),
        })
      }
      onOpenChange(false)
    } catch {
      // toast handled by mutation
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="tb-dialog tb-dialog-wide" aria-describedby={undefined}>
        <DialogTitle>{isEdit ? '编辑教材信息' : '手动添加教材'}</DialogTitle>
        <form className="tb-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="tb-form-grid-3">
            <label>
              课程名称 *
              <input
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="如：操作系统"
                maxLength={160}
                required
              />
            </label>
            <label>
              课程性质
              <select value={courseType} onChange={(e) => setCourseType(e.target.value)}>
                <option value="必修">必修</option>
                <option value="选修">选修</option>
                <option value="限选">限选</option>
              </select>
            </label>
            <label>
              任课教师
              <input
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
                placeholder="选填"
                maxLength={80}
              />
            </label>
          </div>

          <label>
            教材书名 *
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="教材完整书名"
              maxLength={200}
              required
            />
          </label>

          <div className="tb-form-grid-3">
            <label>
              ISBN
              <input
                value={isbn}
                onChange={(e) => setIsbn(e.target.value)}
                placeholder="9787..."
                maxLength={40}
              />
            </label>
            <label>
              出版社
              <input
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                placeholder="如：高等教育出版社"
                maxLength={120}
              />
            </label>
            <label>
              版次
              <input
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                placeholder="如：第4版"
                maxLength={64}
              />
            </label>
          </div>

          <label>
            作者 / 主编
            <input
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="选填"
              maxLength={120}
            />
          </label>

          <div className="tb-form-grid-3">
            <label>
              <span className="tb-label-row">
                预估定价 (元) <small className="tb-muted">0=暂未定价</small>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={estimatedPrice}
                onChange={(e) => setEstimatedPrice(e.target.value)}
              />
            </label>
            <label>
              <span className="tb-label-row">
                折扣率 <small className="tb-muted">0.78 / 1</small>
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="1"
                value={discountRate}
                onChange={(e) => setDiscountRate(e.target.value)}
              />
            </label>
            <label>
              <span className="tb-label-row">
                最终结算单价 <small className="tb-muted">发书后填</small>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={finalPrice}
                onChange={(e) => setFinalPrice(e.target.value)}
                placeholder="留空=待核价"
              />
            </label>
          </div>

          {!isEdit && (
            <div className="tb-form-grid-2">
              <label>
                <span className="tb-label-row">
                  官方封面链接 <small className="tb-muted">选填</small>
                </span>
                <input
                  value={officialCoverUrl}
                  onChange={(e) => setOfficialCoverUrl(e.target.value)}
                  placeholder="https://..."
                  maxLength={512}
                />
              </label>
              <label>
                <span className="tb-label-row">
                  样章 PDF 链接 <small className="tb-muted">选填</small>
                </span>
                <input
                  value={samplePdfUrl}
                  onChange={(e) => setSamplePdfUrl(e.target.value)}
                  placeholder="https://..."
                  maxLength={512}
                />
              </label>
            </div>
          )}

          <label>
            <span className="tb-label-row">
              换版 / 实到说明 <small className="tb-muted">选填 · 醒目提示</small>
            </span>
            <input
              value={editionChangeNote}
              onChange={(e) => setEditionChangeNote(e.target.value)}
              placeholder="例如：平台原第3版已绝版，实到为第4版"
              maxLength={255}
            />
          </label>

          <label className="tb-checkbox-line">
            <input
              type="checkbox"
              checked={mandatory}
              onChange={(e) => setMandatory(e.target.checked)}
            />
            <span>设为必选·统一订购（同学无法取消勾选）</span>
          </label>

          {error && (
            <p className="tb-error-text" role="alert">
              {error}
            </p>
          )}

          <div className="tb-form-footer">
            <button
              type="button"
              className="tb-btn"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              取消
            </button>
            <button type="submit" className="tb-btn tb-btn-primary" disabled={busy}>
              {busy ? '保存中…' : isEdit ? '保存修改' : '确认添加'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
