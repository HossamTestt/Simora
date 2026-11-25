import { getProducts } from "@/lib/catalog";
import { getLang } from "@/lib/lang";
import { getDict } from "@/lib/i18n";
import WishlistGrid from "./WishlistGrid";

export const metadata = {
  title: "My Wishlist",
};

export default async function WishlistPage() {
  const lang = await getLang();
  const t = getDict(lang);
  const products = await getProducts();

  return (
    <div className="container-x py-12 space-y-8">
      <div className="border-b border-line pb-4">
        <h1 className="font-display text-3xl md:text-4xl tracking-wider">{t.wishlist}</h1>
        <p className="text-xs text-muted mt-1">
          Curated wardrobe items saved for later review
        </p>
      </div>

      <WishlistGrid allProducts={products} />
    </div>
  );
}

