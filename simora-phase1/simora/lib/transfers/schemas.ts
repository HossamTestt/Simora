import { z } from "zod";

export const TRANSFER_STATUSES = ["pending", "approved", "rejected", "cancelled", "received"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const MAX_TRANSFER_ITEMS = 50;
export const MAX_TRANSFER_QTY = 100000;

export const createTransferRequestSchema = z
  .object({
    source_tenant_id: z.string().uuid("اختر الفرع المطلوب منه"),
    note: z.string().trim().max(500, "الملاحظة طويلة جداً").optional(),
    items: z
      .array(
        z.object({
          source_variant_id: z.string().uuid(),
          qty: z.coerce.number().int("الكمية يجب أن تكون رقماً صحيحاً").min(1, "الكمية يجب أن تكون 1 على الأقل").max(MAX_TRANSFER_QTY),
        })
      )
      .min(1, "أضف صنفاً واحداً على الأقل")
      .max(MAX_TRANSFER_ITEMS, `الحد الأقصى ${MAX_TRANSFER_ITEMS} صنف في الطلب`),
  })
  .refine((v) => new Set(v.items.map((i) => i.source_variant_id)).size === v.items.length, {
    message: "الصنف مكرر في الطلب",
    path: ["items"],
  });

export type CreateTransferRequestInput = z.input<typeof createTransferRequestSchema>;

export const decideTransferRequestSchema = z.object({
  request_id: z.string().uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(500, "الملاحظة طويلة جداً").optional(),
});

export const requestIdSchema = z.string().uuid();

export const searchSiblingSchema = z.object({
  source_tenant_id: z.string().uuid(),
  query: z.string().trim().max(80).optional(),
});

/** Which actions the current branch may take on a request, for UI affordances only (the DB re-checks). */
export function availableTransferActions(params: {
  status: TransferStatus;
  side: "incoming" | "outgoing";
  canRequest: boolean;
  canApprove: boolean;
}): Array<"approve" | "reject" | "cancel" | "receive"> {
  const { status, side, canRequest, canApprove } = params;
  if (side === "incoming") {
    return status === "pending" && canApprove ? ["approve", "reject"] : [];
  }
  if (!canRequest) return [];
  if (status === "pending") return ["cancel"];
  if (status === "approved") return ["receive"];
  return [];
}
