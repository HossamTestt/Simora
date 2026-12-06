"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Brand911Logo from "@/components/Brand911Logo";
import { superAdminLogoutAction } from "../login/actions";

const NAV_ITEMS = [
  { href: "/platform", label: "Overview", exact: true },
  { href: "/platform/tenants", label: "Clients" },
  { href: "/platform/subscriptions", label: "Subscriptions" },
  { href: "/platform/licenses", label: "Licenses & Devices" },
  { href: "/platform/users", label: "Users" },
  { href: "/platform/audit", label: "Audit Logs" },
  { href: "/platform/monitoring", label: "System Monitoring" },
  { href: "/platform/settings", label: "Settings" },
];

export default function PlatformNav({ email }: { email: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Mobile Bar */}
      <div className="lg:hidden bg-[#0A0A0A] text-white border-b border-[#2A2A2E] px-4 h-14 flex items-center justify-between sticky top-0 z-40">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="p-1.5 text-stone-300 hover:text-white"
          aria-label="Open navigation"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <Brand911Logo variant="compact" theme="dark" />
        <span className="text-[10px] uppercase tracking-wider text-[#D4AF37] font-bold">
          Super Admin
        </span>
      </div>

      {open && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 start-0 w-64 bg-[#0A0A0A] text-white border-e border-[#2A2A2E] z-50 flex flex-col transition-transform duration-150 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-20 px-5 border-b border-[#2A2A2E] flex items-center justify-between">
          <div>
            <Brand911Logo variant="compact" theme="dark" />
            <div className="text-[10px] text-[#D4AF37] tracking-[0.18em] uppercase font-semibold mt-1">
              Simora POS · Super Admin
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="lg:hidden text-stone-400 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[#2A2A2E] bg-[#151515]">
          <div className="text-[10px] uppercase tracking-wider text-[#1677FF] font-bold">
            911 Systems Root
          </div>
          <div className="text-xs text-stone-300 truncate mt-0.5">{email}</div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#D4AF37] text-[#0A0A0A] font-bold"
                    : "text-stone-300 hover:bg-[#151515] hover:text-white"
                }`}
              >
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#2A2A2E] space-y-2">
          <Link
            href="/admin"
            className="block w-full text-center px-3 py-2 text-xs border border-[#2A2A2E] text-stone-300 hover:text-white hover:border-[#D4AF37]"
          >
            Store Admin ↗
          </Link>
          <form action={superAdminLogoutAction}>
            <button
              type="submit"
              className="w-full h-9 text-xs uppercase tracking-wider font-semibold border border-rose-800 text-rose-300 hover:bg-rose-950/60 cursor-pointer"
            >
              Sign Out
            </button>
          </form>
          <div className="text-[10px] text-center text-stone-500 pt-1">
            © 2026 911 Systems
          </div>
        </div>
      </aside>
    </>
  );
}
