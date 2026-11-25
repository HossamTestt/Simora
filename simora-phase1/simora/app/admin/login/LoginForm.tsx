"use client";

import { useActionState } from "react";
import { loginAction } from "../actions";

export default function LoginForm({ next }: { next: string }) {
  const [state, formAction, isPending] = useActionState(loginAction, null);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="next" value={next} />

      {state?.error && (
        <div className="p-3 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {state.error}
        </div>
      )}

      <div>
        <label className="block text-xs uppercase tracking-wider text-muted mb-1.5 font-medium">
          Email Address
        </label>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="admin@simora.eg"
          className="w-full h-11 px-3.5 border border-line bg-transparent text-sm focus:outline-none focus:border-black transition-colors"
        />
      </div>

      <div>
        <label className="block text-xs uppercase tracking-wider text-muted mb-1.5 font-medium">
          Password
        </label>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
          className="w-full h-11 px-3.5 border border-line bg-transparent text-sm focus:outline-none focus:border-black transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full h-11 bg-black text-white text-xs tracking-widest uppercase hover:bg-gold transition-colors disabled:opacity-60 disabled:cursor-not-allowed font-medium"
      >
        {isPending ? "Authenticating..." : "Sign In to Admin"}
      </button>
    </form>
  );
}

