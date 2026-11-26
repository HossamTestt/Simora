import { create } from 'zustand';
import type { CartItem, Variant } from '../types/pos';

const DRAFT_CART_KEY = 'simora_pos_draft_cart_v1';

interface ComputedTotals {
  subtotal: number;
  discount_total: number;
  total: number;
}

interface CartState {
  items: CartItem[];
  discount: number;
}

interface CartActions {
  addItem: (variant: Variant, qty: number, price: number) => void;
  removeItem: (variantId: string) => void;
  updateQty: (variantId: string, qty: number) => void;
  setItemDiscount: (variantId: string, discount: number) => void;
  setDiscount: (amount: number) => void;
  clearCart: () => void;
  computedTotals: () => ComputedTotals;
}

type CartStore = CartState & CartActions;

function loadDraftCart(): CartState {
  if (typeof localStorage === 'undefined') return { items: [], discount: 0 };
  try {
    const raw = localStorage.getItem(DRAFT_CART_KEY);
    if (!raw) return { items: [], discount: 0 };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.items)) {
      return {
        items: parsed.items,
        discount: typeof parsed.discount === 'number' ? parsed.discount : 0,
      };
    }
  } catch {
    // Ignore corrupt draft
  }
  return { items: [], discount: 0 };
}

function saveDraftCart(state: CartState) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DRAFT_CART_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

const initial = loadDraftCart();

export const useCartStore = create<CartStore>((set, get) => ({
  items: initial.items,
  discount: initial.discount,

  addItem: (variant: Variant, qty: number, price: number) => {
    set((state) => {
      const existing = state.items.find((i) => i.variant.id === variant.id);
      const nextItems = existing
        ? state.items.map((i) =>
            i.variant.id === variant.id ? { ...i, qty: i.qty + qty } : i
          )
        : [
            ...state.items,
            {
              variant,
              qty,
              unit_price: price,
              discount: 0,
            } satisfies CartItem,
          ];
      const next = { items: nextItems, discount: state.discount };
      saveDraftCart(next);
      return next;
    });
  },

  removeItem: (variantId: string) => {
    set((state) => {
      const next = {
        items: state.items.filter((i) => i.variant.id !== variantId),
        discount: state.discount,
      };
      saveDraftCart(next);
      return next;
    });
  },

  updateQty: (variantId: string, qty: number) => {
    set((state) => {
      const nextItems =
        qty <= 0
          ? state.items.filter((i) => i.variant.id !== variantId)
          : state.items.map((i) =>
              i.variant.id === variantId ? { ...i, qty } : i
            );
      const next = { items: nextItems, discount: state.discount };
      saveDraftCart(next);
      return next;
    });
  },

  setItemDiscount: (variantId: string, discount: number) => {
    set((state) => {
      const nextItems = state.items.map((i) =>
        i.variant.id === variantId ? { ...i, discount: Math.max(0, discount) } : i
      );
      const next = { items: nextItems, discount: state.discount };
      saveDraftCart(next);
      return next;
    });
  },

  setDiscount: (amount: number) => {
    set((state) => {
      const next = { items: state.items, discount: Math.max(0, amount) };
      saveDraftCart(next);
      return next;
    });
  },

  clearCart: () => {
    const next = { items: [], discount: 0 };
    saveDraftCart(next);
    set(next);
  },

  computedTotals: (): ComputedTotals => {
    const { items, discount } = get();
    const subtotal = items.reduce(
      (sum, item) => sum + item.unit_price * item.qty - item.discount,
      0
    );
    const discount_total = discount;
    const total = Math.max(0, subtotal - discount_total);
    return { subtotal, discount_total, total };
  },
}));

export default useCartStore;
