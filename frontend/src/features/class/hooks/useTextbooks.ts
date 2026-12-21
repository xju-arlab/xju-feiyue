import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  addTextbookBook,
  batchUpdateTextbookPrices,
  createTextbookCampaign,
  deleteTextbookBook,
  deleteTextbookCampaign,
  getTextbookCampaign,
  listTextbookCampaigns,
  putMemberTextbookOrder,
  putMyTextbookOrder,
  submitMyTextbookPayment,
  updateMemberPickup,
  updateTextbookBook,
  updateTextbookCampaign,
  uploadBookActualCover,
  uploadCampaignQr,
  verifyMemberPayment,
} from '@/api/endpoints/textbooks'
import type {
  BatchBookPricesIn,
  PaymentVerifyIn,
  PickupUpdateIn,
  StudentOrderUpsertIn,
  TextbookBookCreateIn,
  TextbookBookUpdateIn,
  TextbookCampaignCreateIn,
  TextbookCampaignDetail,
  TextbookCampaignUpdateIn,
} from '@/api/schemas/textbook'
import { useAuthStore } from '@/stores/authStore'
import { errMsg } from './keys'

export const textbookKeys = {
  all: ['class', 'textbooks'] as const,
  list: (sid: string | undefined) => ['class', 'textbooks', 'list', sid] as const,
  detail: (sid: string | undefined, id: string | null) =>
    ['class', 'textbooks', 'detail', sid, id] as const,
}

type WatchOptions = {
  refetchInterval?: number | false
}

export function useTextbookCampaigns(opts?: WatchOptions) {
  const sid = useAuthStore((s) => s.user?.sid)
  return useQuery({
    queryKey: textbookKeys.list(sid),
    queryFn: listTextbookCampaigns,
    staleTime: opts?.refetchInterval ? 0 : 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: opts?.refetchInterval ?? false,
  })
}

export function useTextbookCampaign(campaignId: string | null, opts?: WatchOptions) {
  const sid = useAuthStore((s) => s.user?.sid)
  return useQuery({
    queryKey: textbookKeys.detail(sid, campaignId),
    queryFn: () => getTextbookCampaign(campaignId!),
    enabled: Boolean(campaignId),
    staleTime: opts?.refetchInterval ? 0 : 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: opts?.refetchInterval ?? false,
  })
}

function useApplyDetail() {
  const qc = useQueryClient()
  const sid = useAuthStore((s) => s.user?.sid)
  return (detail: TextbookCampaignDetail) => {
    qc.setQueryData(textbookKeys.detail(sid, detail.id), detail)
    void qc.invalidateQueries({ queryKey: textbookKeys.list(sid) })
  }
}

export function useCreateCampaign() {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (body: TextbookCampaignCreateIn) => createTextbookCampaign(body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('征订批次已创建')
    },
    onError: (e) => toast.error(errMsg(e, '创建失败，请重试')),
  })
}

export function useUpdateCampaign(campaignId: string) {
  const qc = useQueryClient()
  const sid = useAuthStore((s) => s.user?.sid)
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (body: TextbookCampaignUpdateIn) => updateTextbookCampaign(campaignId, body),
    onMutate: async (body) => {
      const detailKey = textbookKeys.detail(sid, campaignId)
      const listKey = textbookKeys.list(sid)
      await qc.cancelQueries({ queryKey: detailKey })
      const prevDetail = qc.getQueryData<TextbookCampaignDetail>(detailKey)
      if (prevDetail && body.stage) {
        qc.setQueryData<TextbookCampaignDetail>(detailKey, {
          ...prevDetail,
          stage: body.stage,
          isLockedForStudent: body.stage !== 'collecting' ? true : prevDetail.isLockedForStudent,
        })
      }
      const prevList = qc.getQueryData<{ items: Array<{ id: string; stage: string }>; canManage: boolean }>(listKey)
      if (prevList && body.stage) {
        qc.setQueryData(listKey, {
          ...prevList,
          items: prevList.items.map((item) =>
            item.id === campaignId ? { ...item, stage: body.stage } : item,
          ),
        })
      }
      return { prevDetail, prevList }
    },
    onSuccess: (detail) => {
      applyDetail(detail)
    },
    onError: (e, _body, ctx) => {
      if (ctx?.prevDetail) {
        qc.setQueryData(textbookKeys.detail(sid, campaignId), ctx.prevDetail)
      }
      if (ctx?.prevList) {
        qc.setQueryData(textbookKeys.list(sid), ctx.prevList)
      }
      toast.error(errMsg(e, '更新批次失败'))
    },
  })
}

export function useDeleteCampaign() {
  const qc = useQueryClient()
  const sid = useAuthStore((s) => s.user?.sid)
  return useMutation({
    mutationFn: (campaignId: string) => deleteTextbookCampaign(campaignId),
    onSuccess: (_data, campaignId) => {
      qc.removeQueries({ queryKey: textbookKeys.detail(sid, campaignId) })
      void qc.invalidateQueries({ queryKey: textbookKeys.list(sid) })
      toast.success('征订批次已删除')
    },
    onError: (e) => toast.error(errMsg(e, '删除失败')),
  })
}

export function useAddBook(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (body: TextbookBookCreateIn) => addTextbookBook(campaignId, body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('教材已添加')
    },
    onError: (e) => toast.error(errMsg(e, '添加教材失败')),
  })
}

export function useUpdateBook(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ bookId, body }: { bookId: string; body: TextbookBookUpdateIn }) =>
      updateTextbookBook(campaignId, bookId, body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('教材信息已更新')
    },
    onError: (e) => toast.error(errMsg(e, '更新教材失败')),
  })
}

export function useBatchUpdatePrices(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (body: BatchBookPricesIn) => batchUpdateTextbookPrices(campaignId, body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('最终单价已批量更新')
    },
    onError: (e) => toast.error(errMsg(e, '批量保存单价失败')),
  })
}

export function useDeleteBook(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (bookId: string) => deleteTextbookBook(campaignId, bookId),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('教材已删除')
    },
    onError: (e) => toast.error(errMsg(e, '删除教材失败')),
  })
}

export function useUploadActualCover(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ bookId, file }: { bookId: string; file: File }) =>
      uploadBookActualCover(campaignId, bookId, file),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('实拍封面已上传')
    },
    onError: (e) => toast.error(errMsg(e, '封面上传失败')),
  })
}

export function useUploadQr(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ channel, file }: { channel: 'wechat' | 'alipay'; file: File }) =>
      uploadCampaignQr(campaignId, channel, file),
    onSuccess: (detail, vars) => {
      applyDetail(detail)
      toast.success(vars.channel === 'wechat' ? '微信收款码已更新' : '支付宝收款码已更新')
    },
    onError: (e) => toast.error(errMsg(e, '收款码上传失败')),
  })
}

export function usePutMyOrder(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: (body: StudentOrderUpsertIn) => putMyTextbookOrder(campaignId, body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('选书意愿已保存')
    },
    onError: (e) => toast.error(errMsg(e, '保存选书失败')),
  })
}

export function usePutMemberOrder(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ sid, body }: { sid: string; body: StudentOrderUpsertIn }) =>
      putMemberTextbookOrder(campaignId, sid, body),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('已代为更新该同学选书')
    },
    onError: (e) => toast.error(errMsg(e, '更新失败')),
  })
}

export function useSubmitMyPayment(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ paymentRef, file }: { paymentRef: string; file: File | null }) =>
      submitMyTextbookPayment(campaignId, paymentRef, file),
    onSuccess: (detail) => {
      applyDetail(detail)
      toast.success('付款凭证已提交，请等待班委核对')
    },
    onError: (e) => toast.error(errMsg(e, '提交付款凭证失败')),
  })
}

export function useVerifyPayment(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ sid, body }: { sid: string; body: PaymentVerifyIn }) =>
      verifyMemberPayment(campaignId, sid, body),
    onSuccess: (detail) => {
      applyDetail(detail)
    },
    onError: (e) => toast.error(errMsg(e, '核销操作失败')),
  })
}

export function useUpdatePickup(campaignId: string) {
  const applyDetail = useApplyDetail()
  return useMutation({
    mutationFn: ({ sid, body }: { sid: string; body: PickupUpdateIn }) =>
      updateMemberPickup(campaignId, sid, body),
    onSuccess: (detail) => {
      applyDetail(detail)
    },
    onError: (e) => toast.error(errMsg(e, '更新领取状态失败')),
  })
}
