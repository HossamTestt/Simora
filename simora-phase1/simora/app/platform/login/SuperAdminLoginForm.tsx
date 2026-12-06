"use client";

import { useActionState } from "react";
import { superAdminLoginAction } from "./actions";

export default function SuperAdminLoginForm() {
  const [state, formAction, isPending] = useActionState(superAdminLoginAction, null);

  return (
    <form action={formAction} className="space-y-5">
      {state?.error && (
        <div className="p-3 text-xs bg-rose-950/60 border border-rose-700 text-rose-200" dir="rtl">
          {state.error}
        </div>
      )}

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-stone-400 mb-1.5 font-semibold">
          Super Admin Email
        </label>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="Enter your email"
          className="w-full h-11 px-3.5 bg-[#0A0A0A] border border-[#2A2A2E] text-white text-sm focus:outline-none focus:border-[#D4AF37]"
        />
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-stone-400 mb-1.5 font-semibold">
          Password
        </label>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
          className="w-full h-11 px-3.5 bg-[#0A0A0A] border border-[#2A2A2E] text-white text-sm focus:outline-none focus:border-[#D4AF37]"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full h-11 bg-[#D4AF37] text-[#0A0A0A] hover:bg-[#F2D675] text-xs tracking-widest uppercase font-bold transition-colors disabled:opacity-50 cursor-pointer"
      >
        {isPending ? "Verifying Privileges..." : "Sign In to 911 Systems Portal"}
      </button>
    </form>
  );
}
