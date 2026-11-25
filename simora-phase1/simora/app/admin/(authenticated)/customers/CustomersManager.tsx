"use client";

import { useState } from "react";
import Link from "next/link";

interface CustomerItem {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  marketing_consent: boolean | null;
  created_at: string;
  ordersCount: number;
  lifetimeSpend: number;
  lastOrderDate: string | null;
}

export default function CustomersManager({ customers }: { customers: CustomerItem[] }) {
  const [search, setSearch] = useState("");

  const filtered = customers.filter((c) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.full_name.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Search Input */}
      <div className="bg-white border border-line p-4 flex items-center justify-between">
        <div className="w-full sm:w-80">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, phone, or email..."
            className="w-full h-9 px-3 border border-line text-xs bg-transparent focus:outline-none focus:border-black"
          />
        </div>
        <span className="text-xs text-muted">
          Showing {filtered.length} customer profile(s)
        </span>
      </div>

      {/* Customers Table */}
      <div className="bg-white border border-line overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-16 text-center text-xs text-muted">No customer profiles found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
                  <th className="py-3 px-4 text-start font-semibold">Customer</th>
                  <th className="py-3 px-4 text-start font-semibold">Contact Info</th>
                  <th className="py-3 px-4 text-center font-semibold">Orders Count</th>
                  <th className="py-3 px-4 text-end font-semibold">Total Spend</th>
                  <th className="py-3 px-4 text-center font-semibold">Last Order</th>
                  <th className="py-3 px-4 text-center font-semibold">Marketing</th>
                  <th className="py-3 px-4 text-end font-semibold">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-sand/10">
                    <td className="py-3.5 px-4 font-semibold text-black">{c.full_name}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-stone-900">{c.phone}</div>
                      {c.email && <div className="text-[11px] text-muted">{c.email}</div>}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-medium">
                      {c.ordersCount}
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono font-bold text-black">
                      {c.lifetimeSpend.toLocaleString()} EGP
                    </td>
                    <td className="py-3.5 px-4 text-center text-muted whitespace-nowrap">
                      {c.lastOrderDate ? new Date(c.lastOrderDate).toLocaleDateString("en-EG") : "—"}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block text-[9px] px-1.5 py-0.5 font-bold uppercase border ${
                          c.marketing_consent
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-stone-100 text-stone-400 border-stone-200"
                        }`}
                      >
                        {c.marketing_consent ? "Subscribed" : "Opted Out"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-end">
                      <Link
                        href={`/admin/orders?q=${encodeURIComponent(c.phone)}`}
                        className="px-2.5 py-1 border border-line hover:bg-black hover:text-white transition-colors text-[11px]"
                      >
                        View Orders →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

