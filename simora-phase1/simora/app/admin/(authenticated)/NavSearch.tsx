"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { NavGroup } from "./navConfig";

/**
 * Quick "jump to page" search for the admin (Ctrl/⌘ + K).
 * Searches the pages this user is allowed to see, in Arabic and English.
 */
export default function NavSearch({ groups, isAr }: { groups: NavGroup[]; isAr: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);

  const all = useMemo(
    () => groups.flatMap((g) => g.items.map((item) => ({ item, group: g }))),
    [groups]
  );
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return all.slice(0, 8);
    return all
      .filter(
        ({ item, group }) =>
          item.label.ar.includes(needle) ||
          item.label.en.toLowerCase().includes(needle) ||
          group.label.ar.includes(needle) ||
          group.label.en.toLowerCase().includes(needle)
      )
      .slice(0, 8);
  }, [all, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(index: number) {
    const hit = results[index];
    if (!hit) return;
    setOpen(false);
    setQ("");
    inputRef.current?.blur();
    if (hit.item.external) window.location.href = hit.item.href;
    else router.push(hit.item.href);
  }

  return (
    <div className="relative w-full max-w-sm">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="absolute top-1/2 -translate-y-1/2 start-3 text-muted pointer-events-none"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.3-4.3" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={isAr ? "ابحث عن صفحة" : "Search pages"}
        placeholder={isAr ? "ابحث عن صفحة…" : "Search pages…"}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setCursor((c) => Math.min(c + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setCursor((c) => Math.max(c - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            go(cursor);
          } else if (e.key === "Escape") {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        className="w-full h-10 ps-9 pe-14 rounded-xl bg-white/80 border border-line text-[13px] text-ink placeholder:text-muted outline-none focus:border-[var(--accent)] focus:ring-4 focus:ring-[color-mix(in_srgb,var(--accent)_15%,transparent)] transition"
      />
      <kbd
        className="absolute top-1/2 -translate-y-1/2 end-2.5 hidden sm:inline-flex items-center h-6 px-1.5 rounded-md border border-line bg-ivory text-[10px] font-semibold text-muted pointer-events-none"
      >
        <span dir="ltr">Ctrl K</span>
      </kbd>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 top-12 inset-x-0 p-1.5 rounded-2xl bg-white border border-line shadow-2xl shadow-black/10 max-h-80 overflow-y-auto"
        >
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-[13px] text-muted">{isAr ? "مفيش نتايج" : "No matches"}</li>
          ) : (
            results.map(({ item, group }, i) => (
              <li
                key={item.href}
                role="option"
                aria-selected={i === cursor}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(i);
                }}
                onMouseEnter={() => setCursor(i)}
                className={`flex items-center gap-3 px-3 h-11 rounded-xl cursor-pointer ${
                  i === cursor ? "bg-ivory" : ""
                }`}
              >
                <span className="w-8 h-8 rounded-lg bg-[#0A0A0A] flex items-center justify-center" style={{ color: "var(--brand-light)" }}>
                  {item.icon}
                </span>
                <span className="flex-1 min-w-0 text-[13px] font-semibold text-ink truncate">
                  {isAr ? item.label.ar : item.label.en}
                </span>
                <span className="text-[11px] text-muted shrink-0">{isAr ? group.label.ar : group.label.en}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
