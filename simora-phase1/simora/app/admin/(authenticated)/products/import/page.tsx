import { requireStaff } from "@/lib/auth/staff";
import ImportManager from "./ImportManager";

export const metadata = {
  title: "Import Products & Stock | Admin",
};

export default async function ImportPage() {
  await requireStaff();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-display tracking-wider">Import Products & Stock</h1>
        <p className="text-xs text-muted mt-1">
          Upload CSV files to bulk import products & variants, or set opening stock levels.
        </p>
      </div>

      {/* Import Manager Client Component */}
      <div className="bg-white border border-line p-6">
        <ImportManager />
      </div>
    </div>
  );
}
