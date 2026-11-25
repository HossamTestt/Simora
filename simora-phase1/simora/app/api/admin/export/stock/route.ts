import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { getPublicSettings } from "@/lib/settings";

function csvCell(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return "";
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const settings = await getPublicSettings();
  const lowStockThreshold = settings.lowStock ?? 5;

  const { data: variants, error } = await supabase
    .from("product_variants")
    .select(
      `
      id, sku, barcode, size, color, stock,
      products (name_en, name_ar)
    `
    )
    .order("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const headers = [
    "variant_id",
    "product_name_en",
    "product_name_ar",
    "sku",
    "barcode",
    "size",
    "color",
    "current_stock",
    "low_stock",
  ];

  const rows = (variants ?? []).map((v) => {
    const prod = Array.isArray(v.products) ? v.products[0] : v.products;
    const isLow = (v.stock ?? 0) <= lowStockThreshold;
    return [
      csvCell(v.id),
      csvCell(prod?.name_en ?? ""),
      csvCell(prod?.name_ar ?? ""),
      csvCell(v.sku ?? ""),
      csvCell(v.barcode ?? ""),
      csvCell(v.size ?? ""),
      csvCell(v.color ?? ""),
      csvCell(v.stock ?? 0),
      csvCell(isLow),
    ].join(",");
  });

  const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stock.csv"`,
    },
  });
}
