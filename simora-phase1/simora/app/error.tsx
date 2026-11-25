"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log error to console or error reporting service
    console.error("SIMORA application error:", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center container-x py-20">
      <div className="max-w-md w-full text-center space-y-6">
        <span className="text-xs uppercase tracking-[0.3em] text-red-700 font-medium">
          Notice
        </span>
        <h1 className="font-display text-4xl md:text-5xl text-ink tracking-tight">
          Something went wrong
        </h1>
        <p className="text-stone text-sm leading-relaxed">
          An unexpected error occurred while processing your request. Please try again or return to the shop.
        </p>
        {error?.digest && (
          <p className="text-[10px] text-stone font-mono">
            Reference code: {error.digest}
          </p>
        )}

        <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => reset()}
            className="btn btn-dark w-full sm:w-auto px-8 cursor-pointer"
          >
            Try Again
          </button>
          <Link href="/" className="btn btn-light w-full sm:w-auto px-8">
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
