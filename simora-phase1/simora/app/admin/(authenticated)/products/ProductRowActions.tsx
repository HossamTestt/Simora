"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteProductAction } from "./actions";

export default function ProductRowActions({
  productId,
  slug,
}: {
  productId: string;
  slug: string;
}) {
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    if (
      !confirm(
        "Are you sure you want to delete this product? (If it has associated order history, it will be safely archived instead of removed)."
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      const res = await deleteProductAction(productId);
      if (res.message) {
        alert(res.message);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Deletion failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <Link
        href={`/product/${slug}`}
        target="_blank"
        className="px-2.5 py-1 border border-line hover:bg-sand/30 text-stone-600 transition-colors text-[11px]"
        title="View on Customer Storefront"
      >
        Store ↗
      </Link>
      <Link
        href={`/admin/products/${productId}`}
        className="px-2.5 py-1 bg-black text-white hover:bg-gold transition-colors text-[11px] font-medium"
      >
        Edit
      </Link>
      <button
        onClick={handleDelete}
        disabled={loading}
        className="px-2.5 py-1 border border-rose-200 text-rose-700 hover:bg-rose-50 transition-colors text-[11px] disabled:opacity-50"
      >
        {loading ? "..." : "Delete"}
      </button>
    </div>
  );
}
