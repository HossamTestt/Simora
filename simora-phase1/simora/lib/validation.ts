import { z } from "zod";

/** Normalize Egyptian mobile numbers to 01XXXXXXXXX. Returns null if invalid. */
export function normalizePhone(input: string): string | null {
  let d = input || "";
  // Convert Arabic-Indic digits to Latin digits first
  d = d.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
  d = d.replace(/[^\d+]/g, "");
  d = d.replace(/^\+?20/, "0");
  if (!d.startsWith("0")) d = "0" + d;
  return /^01[0125]\d{8}$/.test(d) ? d : null;
}

const clean = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s.replace(/[\u0000-\u001f<>]/g, ""));

export const orderSchema = z.object({
  full_name: clean(100).pipe(z.string().min(2)),
  phone: z.string().transform((s, ctx) => {
    const p = normalizePhone(s);
    if (!p) ctx.addIssue({ code: "custom", message: "phone" });
    return p ?? "";
  }),
  alt_phone: z
    .string()
    .optional()
    .transform((s) => (s ? normalizePhone(s) ?? "" : "")),
  zone_id: z.string().uuid(),
  city: clean(100).pipe(z.string().min(2)),
  address: clean(300).pipe(z.string().min(5)),
  notes: clean(500).optional().default(""),
  payment_method: z.enum(["cod", "instapay", "vodafone_cash"]),
  promo_code: z.string().trim().max(50).optional(),
  items: z
    .array(z.object({ variant_id: z.string().uuid(), qty: z.number().int().min(1).max(20) }))
    .min(1)
    .max(50),
});

export const reviewSchema = z.object({
  product_id: z.string().uuid(),
  customer_name: clean(60).pipe(z.string().min(2)),
  rating: z.number().int().min(1).max(5),
  comment: clean(1000).optional().default(""),
});
