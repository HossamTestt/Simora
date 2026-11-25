"use client";

import { useState } from "react";
import { approveReviewAction, deleteReviewAction } from "./actions";

interface ReviewItem {
  id: string;
  customer_name: string;
  rating: number;
  comment: string | null;
  is_approved: boolean | null;
  created_at: string;
  product?: {
    name_en: string;
    name_ar: string;
    slug: string;
  };
}

export default function ReviewsManager({ reviews }: { reviews: ReviewItem[] }) {
  const [list, setList] = useState<ReviewItem[]>(reviews);
  const [filter, setFilter] = useState<"pending" | "approved" | "all">("pending");
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const filtered = list.filter((r) => {
    if (filter === "pending") return !r.is_approved;
    if (filter === "approved") return !!r.is_approved;
    return true;
  });

  async function handleApprove(id: string) {
    setLoadingId(id);
    try {
      await approveReviewAction(id);
      setList((prev) =>
        prev.map((r) => (r.id === id ? { ...r, is_approved: true } : r))
      );
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setLoadingId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this review?")) return;
    setLoadingId(id);
    try {
      await deleteReviewAction(id);
      setList((prev) => prev.filter((r) => r.id !== id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Deletion failed");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex border-b border-line text-xs font-medium">
        <button
          onClick={() => setFilter("pending")}
          className={`pb-3 px-4 border-b-2 uppercase tracking-wider transition-colors ${
            filter === "pending"
              ? "border-black text-black font-semibold"
              : "border-transparent text-muted hover:text-black"
          }`}
        >
          Pending Moderation ({list.filter((r) => !r.is_approved).length})
        </button>
        <button
          onClick={() => setFilter("approved")}
          className={`pb-3 px-4 border-b-2 uppercase tracking-wider transition-colors ${
            filter === "approved"
              ? "border-black text-black font-semibold"
              : "border-transparent text-muted hover:text-black"
          }`}
        >
          Approved ({list.filter((r) => r.is_approved).length})
        </button>
        <button
          onClick={() => setFilter("all")}
          className={`pb-3 px-4 border-b-2 uppercase tracking-wider transition-colors ${
            filter === "all"
              ? "border-black text-black font-semibold"
              : "border-transparent text-muted hover:text-black"
          }`}
        >
          All ({list.length})
        </button>
      </div>

      {/* Reviews Table */}
      <div className="bg-white border border-line overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-16 text-center text-xs text-muted">
            No reviews found matching the selected filter.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((rev) => (
              <div key={rev.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-sand/10 transition-colors">
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-black text-xs">{rev.customer_name}</span>
                    <span className="text-amber-500 text-xs">
                      {"★".repeat(rev.rating)}
                      <span className="text-stone-300">{"★".repeat(5 - rev.rating)}</span>
                    </span>
                    <span
                      className={`text-[9px] uppercase px-1.5 py-0.2 font-bold border ${
                        rev.is_approved
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {rev.is_approved ? "Approved" : "Pending"}
                    </span>
                  </div>

                  {rev.product && (
                    <div className="text-[11px] text-muted">
                      Product:{" "}
                      <span className="font-medium text-stone-800">
                        {rev.product.name_en} ({rev.product.name_ar})
                      </span>
                    </div>
                  )}

                  <p className="text-xs text-stone-800 leading-relaxed italic bg-sand/15 p-3 border border-line rounded-none">
                    &ldquo;{rev.comment}&rdquo;
                  </p>

                  <div className="text-[10px] text-muted">
                    Submitted on {new Date(rev.created_at).toLocaleString("en-EG")}
                  </div>
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0">
                  {!rev.is_approved && (
                    <button
                      onClick={() => handleApprove(rev.id)}
                      disabled={loadingId === rev.id}
                      className="px-3 py-1.5 bg-emerald-700 text-white text-xs uppercase font-medium hover:bg-emerald-800 transition-colors disabled:opacity-50"
                    >
                      Approve
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(rev.id)}
                    disabled={loadingId === rev.id}
                    className="px-3 py-1.5 border border-rose-200 text-rose-700 text-xs uppercase font-medium hover:bg-rose-50 transition-colors disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

