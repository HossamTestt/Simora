import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth/staff";
import CustomersManager from "./CustomersManager";

export default async function AdminCustomersPage() {
  await requireStaff();
  const supabase = await createClient();

  const { data: customers } = await supabase
    .from("customers")
    .select(`
      id, full_name, phone, email, marketing_consent, created_at,
      orders (id, total, created_at, status)
    `)
    .order("created_at", { ascending: false });

  const formatted = (customers || []).map((c) => {
    const custOrders = Array.isArray(c.orders) ? c.orders : [];
    const validOrders = custOrders.filter((o) => o.status !== "cancelled");
    const lifetimeSpend = validOrders.reduce((acc, o) => acc + Number(o.total || 0), 0);
    const sortedOrders = [...custOrders].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return {
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
      email: c.email,
      marketing_consent: c.marketing_consent,
      created_at: c.created_at,
      ordersCount: custOrders.length,
      lifetimeSpend,
      lastOrderDate: sortedOrders[0]?.created_at || null,
    };
  });

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-line">
        <h1 className="text-2xl font-display tracking-wider">Customer Profiles</h1>
        <p className="text-xs text-muted mt-1">
          Review customer lifetime value, order frequency, contact details, and marketing subscriptions
        </p>
      </div>

      <CustomersManager customers={formatted} />
    </div>
  );
}

