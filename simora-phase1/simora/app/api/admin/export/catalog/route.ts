import { NextResponse } from "next/server";
import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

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

  const { data: products, error } = await supabase
    .from("products")
    .select(
      `
      id, name_ar, name_en, price, sale_price, cost_price, status,
      categories (name_en),
      product_variants (id, sku, barcode, size, color, stock)
    `
    )
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const headers = [
    "product_id",
    "product_name_ar",
    "product_name_en",
    "category",
    "price",
    "sale_price",
    "cost_price",
    "variant_id",
    "sku",
    "barcode",
    "size",
    "color",
    "stock",
    "is_active",
  ];

  const rows: string[] = [];

  for (const p of products ?? []) {
    const catData = Array.isArray(p.categories) ? p.categories[0] : p.categories;
    const categoryName = catData?.name_en ?? "";
    const variants = Array.isArray(p.product_variants) ? p.product_variants : [];

    if (variants.length === 0) {
      rows.push(
        [
          csvCell(p.id),
          csvCell(p.name_ar),
          csvCell(p.name_en),
          csvCell(categoryName),
          csvCell(p.price),
          csvCell(p.sale_price ?? ""),
          csvCell(p.cost_price ?? 0),
          "",
          "",
          "",
          "",
          "",
          "",
          csvCell(p.status === "active"),
        ].join(",")
      );
    } else {
      for (const v of variants) {
        rows.push(
          [
            csvCell(p.id),
            csvCell(p.name_ar),
            csvCell(p.name_en),
            csvCell(categoryName),
            csvCell(p.price),
            csvCell(p.sale_price ?? ""),
            csvCell(p.cost_price ?? 0),
            csvCell(v.id),
            csvCell(v.sku ?? ""),
            csvCell(v.barcode ?? ""),
            csvCell(v.size ?? ""),
            csvCell(v.color ?? ""),
            csvCell(v.stock ?? 0),
            csvCell(p.status === "active"),
          ].join(",")
        );
      }
    }
  }

  const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");

  return new NextResponse(csvContent, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="catalog.csv"`,
    },
  });
}
