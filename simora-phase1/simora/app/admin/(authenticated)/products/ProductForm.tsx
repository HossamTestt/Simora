"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveProductAction, saveVariantAction, deleteVariantAction } from "./actions";
import { optimizeProductImage, MAX_PRODUCT_IMAGES } from "@/lib/image-optimizer";

interface CategoryOption {
  id: string;
  name_en: string;
  name_ar: string;
}

interface VariantItem {
  id: string;
  size: string | null;
  color: string | null;
  color_hex: string | null;
  sku: string | null;
  stock: number;
  barcode?: string | null;
}

interface ImageItem {
  id: string;
  url: string;
  alt: string | null;
  sort_order: number;
}

interface ProductFormProps {
  categories: CategoryOption[];
  product?: {
    id: string;
    slug: string;
    name_ar: string;
    name_en: string;
    description_ar: string | null;
    description_en: string | null;
    price: number;
    sale_price: number | null;
    cost_price: number | null;
    is_featured: boolean;
    is_best_seller: boolean;
    status: "active" | "draft" | "archived";
    category_id: string | null;
  };
  variants?: VariantItem[];
  images?: ImageItem[];
}

export default function ProductForm({
  categories,
  product,
  variants = [],
  images = [],
}: ProductFormProps) {
  const router = useRouter();
  const isEditing = !!product;

  const [savingProduct, setSavingProduct] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Variant editing state
  const [variantList, setVariantList] = useState<VariantItem[]>(variants);
  const [newSize, setNewSize] = useState("");
  const [newColor, setNewColor] = useState("");
  const [newHex, setNewHex] = useState("#000000");
  const [newSku, setNewSku] = useState("");
  const [newStock, setNewStock] = useState(10);
  const [newBarcode, setNewBarcode] = useState("");
  const [addingVariant, setAddingVariant] = useState(false);

  // Image upload state
  const [imageList, setImageList] = useState<ImageItem[]>(images);
  const [uploadingImage, setUploadingImage] = useState(false);

  async function handleProductSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingProduct(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    if (product) formData.append("id", product.id);

    try {
      const res = await saveProductAction(formData);
      if (res?.error) {
        setError(res.error);
      } else {
        router.push("/admin/products");
        router.refresh();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleAddVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!product?.id) {
      alert("Please save the product first before adding extra variants.");
      return;
    }
    setAddingVariant(true);
    try {
      const fd = new FormData();
      fd.append("product_id", product.id);
      fd.append("size", newSize);
      fd.append("color", newColor);
      fd.append("color_hex", newHex);
      fd.append("sku", newSku);
      fd.append("stock", String(newStock));
      fd.append("barcode", newBarcode);

      await saveVariantAction(fd);
      router.refresh();
      setNewSize("");
      setNewColor("");
      setNewSku("");
      setNewBarcode("");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to add variant");
    } finally {
      setAddingVariant(false);
    }
  }

  async function handleDeleteVariant(variantId: string) {
    if (!product?.id) return;
    if (!confirm("Are you sure you want to delete this variant?")) return;
    try {
      await deleteVariantAction(variantId, product.id);
      setVariantList((prev) => prev.filter((v) => v.id !== variantId));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to delete variant");
    }
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!product?.id) {
      alert("Please save the product details first before uploading images.");
      return;
    }
    if (imageList.length >= MAX_PRODUCT_IMAGES) {
      alert(`الحد الأقصى للصور هو ${MAX_PRODUCT_IMAGES} صور لكل منتج`);
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    try {
      const { mainBlob, ext } = await optimizeProductImage(file, { maxSize: 1600, quality: 0.82 });
      const optimizedFile = new File([mainBlob], `${Date.now()}.${ext}`, {
        type: ext === "webp" ? "image/webp" : "image/jpeg",
      });

      const fd = new FormData();
      fd.append("file", optimizedFile);
      fd.append("product_id", product.id);

      const res = await fetch("/api/admin/products/images", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Image upload failed");
      }
      setImageList((prev) => [...prev, data.image]);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  }

  async function handleDeleteImage(imgId: string) {
    if (!confirm("Remove this image?")) return;
    try {
      const res = await fetch(`/api/admin/products/images?id=${imgId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete image");
      setImageList((prev) => prev.filter((i) => i.id !== imgId));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to remove image");
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <div className="p-4 text-xs bg-rose-50 border border-rose-200 text-rose-700">
          {error}
        </div>
      )}

      {/* Main Details Form */}
      <form onSubmit={handleProductSubmit} className="bg-white border border-line p-6 space-y-6">
        <div className="border-b border-line pb-4 flex items-center justify-between">
          <h2 className="text-xs uppercase tracking-wider font-semibold text-muted">
            General Product Information
          </h2>
          <span className="text-[11px] text-muted font-mono">
            {isEditing ? `ID: ${product.id}` : "New Product Draft"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              English Name *
            </label>
            <input
              type="text"
              name="name_en"
              required
              defaultValue={product?.name_en || ""}
              placeholder="e.g. Linen Tailored Blazer"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium font-arabic">
              الاسم بالعربية *
            </label>
            <input
              type="text"
              name="name_ar"
              required
              dir="rtl"
              defaultValue={product?.name_ar || ""}
              placeholder="مثال: بليزر كتان مفصل"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-arabic"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              URL Slug *
            </label>
            <input
              type="text"
              name="slug"
              required
              pattern="^[a-z0-9-]+$"
              defaultValue={product?.slug || ""}
              placeholder="e.g. linen-tailored-blazer"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-mono lowercase"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Category
            </label>
            <select
              name="category_id"
              defaultValue={product?.category_id || ""}
              className="w-full h-10 px-3 border border-line text-sm bg-white focus:outline-none focus:border-black"
            >
              <option value="">-- No Category --</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en} ({c.name_ar})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pricing & Costs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-line">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Base Price (EGP) *
            </label>
            <input
              type="number"
              step="0.01"
              name="price"
              required
              defaultValue={product?.price || 0}
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-mono"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Sale Price (Optional, EGP)
            </label>
            <input
              type="number"
              step="0.01"
              name="sale_price"
              defaultValue={product?.sale_price || ""}
              placeholder="Leave empty if not on sale"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-mono"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Unit Cost Price (EGP)
            </label>
            <input
              type="number"
              step="0.01"
              name="cost_price"
              defaultValue={product?.cost_price || 0}
              placeholder="Used for profit calculation"
              className="w-full h-10 px-3 border border-line text-sm focus:outline-none focus:border-black font-mono"
            />
            <span className="text-[10px] text-muted">Internal: subtracted from net sales for profit reports</span>
          </div>
        </div>

        {/* Descriptions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-line">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Description (English)
            </label>
            <textarea
              rows={4}
              name="description_en"
              defaultValue={product?.description_en || ""}
              className="w-full p-3 border border-line text-sm focus:outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium font-arabic">
              الوصف (عربي)
            </label>
            <textarea
              rows={4}
              name="description_ar"
              dir="rtl"
              defaultValue={product?.description_ar || ""}
              className="w-full p-3 border border-line text-sm focus:outline-none focus:border-black font-arabic"
            />
          </div>
        </div>

        {/* Flags & Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-line items-center">
          <div>
            <label className="block text-xs uppercase tracking-wider text-muted mb-1 font-medium">
              Status
            </label>
            <select
              name="status"
              defaultValue={product?.status || "active"}
              className="w-full h-10 px-3 border border-line text-sm bg-white focus:outline-none focus:border-black"
            >
              <option value="active">Active (Visible on Storefront)</option>
              <option value="draft">Draft (Hidden)</option>
              <option value="archived">Archived (Discontinued)</option>
            </select>
          </div>

          <div className="flex items-center gap-6 pt-5">
            <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-wider font-medium">
              <input
                type="checkbox"
                name="is_featured"
                value="true"
                defaultChecked={product?.is_featured}
                className="w-4 h-4 accent-black"
              />
              <span>Featured</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-wider font-medium">
              <input
                type="checkbox"
                name="is_best_seller"
                value="true"
                defaultChecked={product?.is_best_seller}
                className="w-4 h-4 accent-black"
              />
              <span>Best Seller</span>
            </label>
          </div>

          <div className="text-end pt-5">
            <button
              type="submit"
              disabled={savingProduct}
              className="w-full sm:w-auto h-11 px-8 bg-black text-white hover:bg-gold text-xs uppercase tracking-widest font-medium transition-colors disabled:opacity-50"
            >
              {savingProduct ? "Saving..." : isEditing ? "Update Product" : "Save & Continue"}
            </button>
          </div>
        </div>
      </form>

      {/* Image Gallery Management */}
      {isEditing && (
        <div className="bg-white border border-line p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <h2 className="text-xs uppercase tracking-wider font-semibold text-muted">
                Product Photography ({imageList.length})
              </h2>
              <p className="text-[11px] text-muted">
                Supports JPEG, PNG, WebP up to 5MB. Uploaded to public bucket `product-images`.
              </p>
            </div>
            <div>
              <label className="cursor-pointer h-9 px-4 bg-black text-white hover:bg-gold text-xs tracking-wider uppercase font-medium inline-flex items-center gap-2 transition-colors">
                <span>{uploadingImage ? "Uploading..." : "+ Upload Image"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {imageList.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-line text-xs text-muted">
              No images uploaded yet. Click &ldquo;Upload Image&rdquo; above to add photography.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
              {imageList.map((img) => (
                <div key={img.id} className="relative group border border-line bg-sand/10 overflow-hidden">
                  <img
                    src={img.url}
                    alt={img.alt || "Product image"}
                    className="w-full h-36 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteImage(img.id)}
                    className="absolute top-1 end-1 w-6 h-6 bg-black/80 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-700"
                    title="Delete image"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Variants Management */}
      {isEditing && (
        <div className="bg-white border border-line p-6 space-y-6">
          <div className="pb-3 border-b border-line">
            <h2 className="text-xs uppercase tracking-wider font-semibold text-muted">
              Product Variants & Stock ({variantList.length})
            </h2>
            <p className="text-[11px] text-muted">
              Configure sizing, colors, SKUs, and warehouse stock units.
            </p>
          </div>

          {/* Existing Variants List */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-muted uppercase text-[10px]">
                  <th className="py-2.5 px-3 text-start">Size</th>
                  <th className="py-2.5 px-3 text-start">Color</th>
                  <th className="py-2.5 px-3 text-start">SKU</th>
                  <th className="py-2.5 px-3 text-start">Barcode</th>
                  <th className="py-2.5 px-3 text-center">Stock</th>
                  <th className="py-2.5 px-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {variantList.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 px-3 font-semibold">{v.size || "Standard"}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        {v.color_hex && (
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-line"
                            style={{ backgroundColor: v.color_hex }}
                          />
                        )}
                        <span>{v.color || "Standard"}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-muted">{v.sku || "—"}</td>
                    <td className="py-2.5 px-3 font-mono text-muted text-[10px]">{v.barcode || "—"}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold">
                      {v.stock} pcs
                    </td>
                    <td className="py-2.5 px-3 text-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteVariant(v.id)}
                        className="text-rose-700 hover:underline text-[11px]"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Add Variant Form */}
          <form onSubmit={handleAddVariant} className="bg-sand/15 border border-line p-4 space-y-3">
            <div className="text-xs uppercase tracking-wider font-semibold text-stone-800">
              + Add New Variant
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">Size</label>
                <input
                  type="text"
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                  placeholder="e.g. S, M, L, XL"
                  className="w-full h-8 px-2 border border-line text-xs bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">Color Name</label>
                <input
                  type="text"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  placeholder="e.g. Ivory, Noir"
                  className="w-full h-8 px-2 border border-line text-xs bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">Color Hex</label>
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={newHex}
                    onChange={(e) => setNewHex(e.target.value)}
                    className="w-8 h-8 p-0 border border-line cursor-pointer"
                  />
                  <input
                    type="text"
                    value={newHex}
                    onChange={(e) => setNewHex(e.target.value)}
                    className="w-full h-8 px-2 border border-line text-xs font-mono bg-white uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">SKU</label>
                <input
                  type="text"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="e.g. SIM-01-M-BLK"
                  className="w-full h-8 px-2 border border-line text-xs bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">Barcode</label>
                <input
                  type="text"
                  value={newBarcode}
                  onChange={(e) => setNewBarcode(e.target.value)}
                  placeholder="e.g. 6281234567890"
                  className="w-full h-8 px-2 border border-line text-xs bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] text-muted uppercase mb-1">Stock</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    value={newStock}
                    onChange={(e) => setNewStock(parseInt(e.target.value || "0", 10))}
                    className="w-full h-8 px-2 border border-line text-xs font-mono bg-white"
                  />
                  <button
                    type="submit"
                    disabled={addingVariant}
                    className="h-8 px-3 bg-black text-white hover:bg-gold text-[10px] uppercase tracking-wider font-semibold whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
