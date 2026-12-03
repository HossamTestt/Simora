import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import ImportManager from "./ImportManager";

export const metadata = {
  title: "Import Products & Stock | 911 Systems · Simora",
};

export default async function ImportPage() {
  const session = await requireStaff();
  const supabase = await createClient();

  let batches: Array<{
    id: string;
    file_name: string;
    total_rows: number;
    imported_count: number;
    auto_completed_count: number;
    rejected_count: number;
    status: string;
    created_at: string;
  }> = [];

  try {
    const { data } = await supabase
      .from("import_batches")
      .select("id, file_name, total_rows, imported_count, auto_completed_count, rejected_count, status, created_at")
      .eq("tenant_id", session.tenantId)
      .order("created_at", { ascending: false })
      .limit(15);
    if (data) batches = data;
  } catch {
    // import_batches pending phase10 migration
  }

  return <ImportManager initialBatches={batches} />;
}
