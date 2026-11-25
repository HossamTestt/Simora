import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import ReviewsManager from "./ReviewsManager";

export default async function AdminReviewsPage() {
  await requireStaff();
  const supabase = await createClient();

  const { data: reviews } = await supabase
    .from("reviews")
    .select(`
      id, customer_name, rating, comment, is_approved, created_at,
      products (name_en, name_ar, slug)
    `)
    .order("created_at", { ascending: false });

  const formatted = (reviews || []).map((r) => {
    const p = Array.isArray(r.products) ? r.products[0] : r.products;
    return {
      id: r.id,
      customer_name: r.customer_name,
      rating: r.rating,
      comment: r.comment,
      is_approved: r.is_approved,
      created_at: r.created_at,
      product: p
        ? {
            name_en: p.name_en,
            name_ar: p.name_ar,
            slug: p.slug,
          }
        : undefined,
    };
  });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Customer Reviews Moderation</h1>
        <p className="text-xs text-muted mt-1">
          Review customer feedback before publishing to the storefront. Protect your brand reputation.
        </p>
      </div>

      <ReviewsManager reviews={formatted} />
    </div>
  );
}

