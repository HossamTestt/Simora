import { requireSuperAdmin } from "@/lib/auth/super-admin";
import PlatformNav from "./PlatformNav";

export default async function SuperAdminAuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSuperAdmin("/platform/login");

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#0A0A0A] flex flex-col lg:flex-row overflow-x-hidden">
      <PlatformNav email={session.email} />
      <div className="flex-1 min-w-0 lg:ms-64 flex flex-col min-h-screen">
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
