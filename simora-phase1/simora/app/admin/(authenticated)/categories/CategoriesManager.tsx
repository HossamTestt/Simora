"use client";

import { useState } from "react";
import { saveCategoryAction, deleteCategoryAction } from "./actions";

interface Category {
  id: string;
  name_en: string;
  name_ar: string;
  slug: string;
  gender: string | null;
  sort_order: number | null;
  is_active: boolean | null;
}

export default function CategoriesManager({ categories }: { categories: Category[] }) {
  const [list, setList] = useState<Category[]>(categories);
  const [editing, setEditing] = useState<Category | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    if (editing) fd.append("id", editing.id);

    try {
      const res = await saveCategoryAction(fd);
      if (res.error) {
        setError(res.error);
      } else {
        window.location.reload();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this category?")) return;
    setLoading(true);
    setError(null);
    try {
      const res = await deleteCategoryAction(id);
      if (res?.error) {
        setError(res.error);
      } else {
        setList((prev) => prev.filter((c) => c.id !== id));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {error}
        </div>
      )}

      {/* Action Header */}
      <div className="flex justify-between items-center">
        <span className="text-xs text-muted">
          Organize storefront navigation and collection grouping
        </span>
        <button
          onClick={() => {
            setEditing(null);
            setCreating(!creating);
          }}
          className="h-9 px-4 bg-black text-white hover:bg-gold text-xs uppercase tracking-wider font-medium transition-colors"
        >
          {creating ? "Cancel" : "+ Add Category"}
        </button>
      </div>

      {/* Create / Edit Form Modal/Drawer */}
      {(creating || editing) && (
        <form onSubmit={handleSubmit} className="bg-sand/15 border border-line p-5 space-y-4">
          <div className="font-semibold text-xs uppercase tracking-wider text-black">
            {editing ? `Edit Category: ${editing.name_en}` : "Create New Category"}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                English Name *
              </label>
              <input
                type="text"
                name="name_en"
                required
                defaultValue={editing?.name_en || ""}
                placeholder="e.g. Silk Dresses"
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1 font-arabic">
                الاسم بالعربية *
              </label>
              <input
                type="text"
                name="name_ar"
                required
                dir="rtl"
                defaultValue={editing?.name_ar || ""}
                placeholder="مثال: فساتين حرير"
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none font-arabic"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Slug *
              </label>
              <input
                type="text"
                name="slug"
                required
                defaultValue={editing?.slug || ""}
                placeholder="silk-dresses"
                className="w-full h-9 px-3 border border-line text-xs bg-white focus:outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Gender / Section
              </label>
              <select
                name="gender"
                defaultValue={editing?.gender || "women"}
                className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none"
              >
                <option value="women">Women</option>
                <option value="men">Men</option>
                <option value="unisex">Unisex</option>
                <option value="accessories">Accessories</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted mb-1">
                Sort Order
              </label>
              <input
                type="number"
                name="sort_order"
                defaultValue={editing?.sort_order ?? 0}
                className="w-full h-9 px-2 border border-line text-xs bg-white focus:outline-none font-mono"
              />
            </div>

            <div className="flex items-center gap-2 pt-5">
              <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-wider font-medium">
                <input
                  type="checkbox"
                  name="is_active"
                  value="true"
                  defaultChecked={editing ? !!editing.is_active : true}
                  className="w-4 h-4 accent-black"
                />
                <span>Active</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setCreating(false);
              }}
              className="px-4 py-2 border border-line text-xs uppercase"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-black text-white hover:bg-gold text-xs uppercase font-medium tracking-wider"
            >
              {loading ? "Saving..." : "Save Category"}
            </button>
          </div>
        </form>
      )}

      {/* Categories Table */}
      <div className="bg-white border border-line overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line bg-sand/20 text-muted uppercase text-[10px]">
              <th className="py-3 px-4 text-start">Category</th>
              <th className="py-3 px-4 text-start">Slug</th>
              <th className="py-3 px-4 text-center">Gender</th>
              <th className="py-3 px-4 text-center">Order</th>
              <th className="py-3 px-4 text-center">Status</th>
              <th className="py-3 px-4 text-end">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((c) => (
              <tr key={c.id} className="hover:bg-sand/10">
                <td className="py-3 px-4">
                  <div className="font-semibold text-black">{c.name_en}</div>
                  <div className="text-[11px] text-stone-600 font-arabic">{c.name_ar}</div>
                </td>
                <td className="py-3 px-4 font-mono text-muted">/{c.slug}</td>
                <td className="py-3 px-4 text-center capitalize">{c.gender || "—"}</td>
                <td className="py-3 px-4 text-center font-mono">{c.sort_order ?? 0}</td>
                <td className="py-3 px-4 text-center">
                  <span
                    className={`inline-block text-[9px] px-2 py-0.5 font-bold uppercase border ${
                      c.is_active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-stone-100 text-stone-500 border-stone-200"
                    }`}
                  >
                    {c.is_active ? "Active" : "Inactive"}
                  </span>
                </td>
                <td className="py-3 px-4 text-end">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => {
                        setEditing(c);
                        setCreating(false);
                      }}
                      className="px-2.5 py-1 bg-black text-white hover:bg-gold text-[11px]"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="px-2.5 py-1 border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px]"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

