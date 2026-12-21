import { z } from 'zod'

/**
 * Mirrors backend app/schemas/textbooks.py (camelCase wire contract).
 * 教材征订、收款对账、发书核对完整类型定义。
 */

export const CampaignStageSchema = z.enum([
  'collecting',
  'locked',
  'paying',
  'distributing',
  'archived',
])
export type CampaignStage = z.infer<typeof CampaignStageSchema>

export const OrderModeSchema = z.enum(['all', 'partial', 'none'])
export type OrderMode = z.infer<typeof OrderModeSchema>

export const PaymentStatusSchema = z.enum(['unpaid', 'submitted', 'verified', 'issue', 'exempt'])
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>

export const TextbookCampaignSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  semester: z.string().default(''),
  stage: CampaignStageSchema.default('collecting'),
  deadlineAt: z.string().nullable().default(null),
  platformDeadlineAt: z.string().nullable().default(null),
  bookCount: z.number().int().default(0),
  memberCount: z.number().int().default(0),
  respondedCount: z.number().int().default(0),
  myMode: OrderModeSchema.nullable().default(null),
  myBookCount: z.number().int().default(0),
  myPaymentStatus: PaymentStatusSchema.default('unpaid'),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type TextbookCampaignSummary = z.infer<typeof TextbookCampaignSummarySchema>

export const TextbookCampaignListSchema = z.object({
  items: z.array(TextbookCampaignSummarySchema).default([]),
  canManage: z.boolean().default(false),
})
export type TextbookCampaignList = z.infer<typeof TextbookCampaignListSchema>

export const TextbookBookSchema = z.object({
  id: z.string(),
  sortOrder: z.number().int(),
  cxgColKey: z.string().nullable().default(null),
  cxgBookId: z.string().nullable().default(null),
  cxgCourseId: z.string().nullable().default(null),
  cxgCourseBookId: z.string().nullable().default(null),
  courseName: z.string(),
  courseType: z.string(),
  teacher: z.string(),
  title: z.string(),
  isbn: z.string(),
  publisher: z.string(),
  author: z.string(),
  edition: z.string(),
  officialCoverUrl: z.string().nullable().default(null),
  samplePdfUrl: z.string().nullable().default(null),
  actualCoverUrl: z.string().nullable().default(null),
  estimatedPrice: z.number(),
  discountRate: z.number(),
  estimatedDiscountedPrice: z.number().nullable().default(null),
  finalPrice: z.number().nullable().default(null),
  mandatory: z.boolean(),
  editionChangeNote: z.string(),
  selectedCount: z.number().int().default(0),
  pickedUpCount: z.number().int().default(0),
})
export type TextbookBook = z.infer<typeof TextbookBookSchema>

export const MemberOrderSchema = z.object({
  sid: z.string(),
  name: z.string(),
  nickname: z.string(),
  responded: z.boolean().default(false),
  mode: OrderModeSchema.nullable().default(null),
  bookIds: z.array(z.string()).default([]),
  pickedUpBookIds: z.array(z.string()).default([]),
  studentNote: z.string().default(''),
  submittedAt: z.string().nullable().default(null),
  updatedBySid: z.string().nullable().default(null),
  estimatedTotal: z.number().default(0),
  estimatedHasUnpriced: z.boolean().default(false),
  payableAmount: z.number().nullable().default(null),
  paymentStatus: PaymentStatusSchema.default('unpaid'),
  paymentProofUrl: z.string().nullable().default(null),
  paymentRef: z.string().default(''),
  paidAmount: z.number().nullable().default(null),
  paymentSubmittedAt: z.string().nullable().default(null),
  paymentVerifiedAt: z.string().nullable().default(null),
  paymentNote: z.string().default(''),
  inCxgRoster: z.boolean().nullable().default(null),
})
export type MemberOrder = z.infer<typeof MemberOrderSchema>

export const SelectionStatsSchema = z.object({
  totalMembers: z.number().int().default(0),
  respondedCount: z.number().int().default(0),
  unrespondedCount: z.number().int().default(0),
  allCount: z.number().int().default(0),
  partialCount: z.number().int().default(0),
  noneCount: z.number().int().default(0),
})
export type SelectionStats = z.infer<typeof SelectionStatsSchema>

export const PaymentStatsSchema = z.object({
  allFinalPricesSet: z.boolean().default(false),
  estimatedClassTotal: z.number().default(0),
  totalReceivable: z.number().default(0),
  totalReceived: z.number().default(0),
  totalPendingReview: z.number().default(0),
  totalUnpaid: z.number().default(0),
  payersTotal: z.number().int().default(0),
  payersVerified: z.number().int().default(0),
  payersSubmitted: z.number().int().default(0),
  payersUnpaid: z.number().int().default(0),
  payersIssue: z.number().int().default(0),
})
export type PaymentStats = z.infer<typeof PaymentStatsSchema>

export const PickupStatsSchema = z.object({
  totalCopies: z.number().int().default(0),
  pickedUpCopies: z.number().int().default(0),
  studentsWithBooks: z.number().int().default(0),
  studentsFullyPickedUp: z.number().int().default(0),
})
export type PickupStats = z.infer<typeof PickupStatsSchema>

export const TextbookCampaignDetailSchema = z.object({
  id: z.string(),
  title: z.string(),
  semester: z.string(),
  stage: CampaignStageSchema,
  deadlineAt: z.string().nullable().default(null),
  platformDeadlineAt: z.string().nullable().default(null),
  discountNote: z.string(),
  notice: z.string(),
  wechatQrUrl: z.string().nullable().default(null),
  alipayQrUrl: z.string().nullable().default(null),
  paymentNote: z.string(),
  cxgAccount: z.string().nullable().default(null),
  cxgRosterCount: z.number().int().default(0),
  canManage: z.boolean().default(false),
  isLockedForStudent: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
  books: z.array(TextbookBookSchema).default([]),
  myOrder: MemberOrderSchema,
  selectionStats: SelectionStatsSchema,
  paymentStats: PaymentStatsSchema,
  pickupStats: PickupStatsSchema,
  members: z.array(MemberOrderSchema).nullable().default(null),
})
export type TextbookCampaignDetail = z.infer<typeof TextbookCampaignDetailSchema>

// ---------------------------------------------------------------------------
// Request payloads (camelCase, exactOptionalPropertyTypes-friendly)
// ---------------------------------------------------------------------------

export type TextbookCampaignCreateIn = {
  title: string
  semester?: string | undefined
  deadlineAt?: string | null | undefined
  platformDeadlineAt?: string | null | undefined
  discountNote?: string | null | undefined
  notice?: string | undefined
}

export type TextbookCampaignUpdateIn = {
  title?: string | undefined
  semester?: string | undefined
  stage?: CampaignStage | undefined
  deadlineAt?: string | null | undefined
  platformDeadlineAt?: string | null | undefined
  discountNote?: string | null | undefined
  notice?: string | undefined
  paymentNote?: string | undefined
}

export type TextbookBookCreateIn = {
  courseName: string
  courseType?: string | undefined
  teacher?: string | undefined
  title: string
  isbn?: string | undefined
  publisher?: string | undefined
  author?: string | undefined
  edition?: string | undefined
  officialCoverUrl?: string | null | undefined
  samplePdfUrl?: string | null | undefined
  estimatedPrice?: number | undefined
  discountRate?: number | undefined
  finalPrice?: number | null | undefined
  mandatory?: boolean | undefined
  editionChangeNote?: string | undefined
  sortOrder?: number | null | undefined
}

export type TextbookBookUpdateIn = {
  courseName?: string | undefined
  courseType?: string | undefined
  teacher?: string | undefined
  title?: string | undefined
  isbn?: string | undefined
  publisher?: string | undefined
  author?: string | undefined
  edition?: string | undefined
  estimatedPrice?: number | undefined
  discountRate?: number | undefined
  finalPrice?: number | null | undefined
  clearFinalPrice?: boolean | undefined
  mandatory?: boolean | undefined
  editionChangeNote?: string | undefined
  sortOrder?: number | null | undefined
}

export type BookPriceItemIn = {
  bookId: string
  finalPrice?: number | null | undefined
  discountRate?: number | null | undefined
  editionChangeNote?: string | null | undefined
}

export type BatchBookPricesIn = {
  items: BookPriceItemIn[]
}

export type StudentOrderUpsertIn = {
  mode: OrderMode
  bookIds: string[]
  studentNote?: string | undefined
}

export type PaymentVerifyIn = {
  paymentStatus: PaymentStatus
  paidAmount?: number | null | undefined
  paymentNote?: string | null | undefined
}

export type PickupUpdateIn = {
  bookId?: string | null | undefined
  pickedUp: boolean
  pickupAll?: boolean | undefined
}

export type TextbookExportKind = 'selection' | 'payment' | 'pickup'
