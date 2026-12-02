"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { loginAction } from "../actions";
import type { Lang } from "@/lib/i18n";

export default function LoginForm({ next, lang = "ar" }: { next: string; lang?: Lang }) {
  const [state, formAction, isPending] = useActionState(loginAction, null);
  const router = useRouter();
  const isAr = lang === "ar";

  function toggleLang() {
    const nextLang = isAr ? "en" : "ar";
    document.cookie = `lang=${nextLang}; path=/; max-age=31536000; SameSite=Lax`;
    router.refresh();
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="next" value={next} />

      <div className="flex justify-end">
        <button
          type="button"
          onClick={toggleLang}
          className="px-2.5 py-1 text-[11px] font-semibold border border-line text-stone-700 hover:text-black hover:bg-sand/30 cursor-pointer"
        >
          {isAr ? "English" : "العربية"}
        </button>
      </div>

      {state?.error && (
        <div className="p-3 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {state.error}
        </div>
      )}

      <div>
        <label className="block text-xs uppercase tracking-wider text-muted mb-1.5 font-medium">
          {isAr ? "البريد الإلكتروني" : "Email Address"}
        </label>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          dir="ltr"
          placeholder="Enter your email"
          className="w-full h-11 px-3.5 border border-line bg-transparent text-sm focus:outline-none focus:border-black transition-colors"
        />
      </div>

      <div>
        <label className="block text-xs uppercase tracking-wider text-muted mb-1.5 font-medium">
          {isAr ? "كلمة المرور" : "Password"}
        </label>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          dir="ltr"
          placeholder="••••••••••••"
          className="w-full h-11 px-3.5 border border-line bg-transparent text-sm focus:outline-none focus:border-black transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full h-11 bg-black text-white text-xs tracking-widest uppercase hover:bg-gold transition-colors disabled:opacity-60 disabled:cursor-not-allowed font-medium cursor-pointer"
      >
        {isPending
          ? isAr
            ? "جارٍ التحقق..."
            : "Authenticating..."
          : isAr
          ? "دخول إلى لوحة التحكم"
          : "Sign In to Admin"}
      </button>
    </form>
  );
}

