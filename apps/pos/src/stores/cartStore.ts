import { create } from 'zustand';
import type { CartItem, Variant } from '../types/pos';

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
  setDiscount: (amount: number) => void;
  clearCart: () => void;
  computedTotals: () => ComputedTotals;
}

type CartStore = CartState & CartActions;

export const useCartStore = create<CartStore>((set, get) => ({
  items: [],
  discount: 0,

  addItem: (variant: Variant, qty: number, price: number) => {
    set((state) => {
      const existing = state.items.find((i) => i.variant.id === variant.id);
      if (existing) {
        return {
          items: state.items.map((i) =>
            i.variant.id === variant.id ? { ...i, qty: i.qty + qty } : i
          ),
        };
      }
      const newItem: CartItem = {
        variant,
        qty,
        unit_price: price,
        discount: 0,
      };
      return { items: [...state.items, newItem] };
    });
  },

  removeItem: (variantId: string) => {
    set((state) => ({
      items: state.items.filter((i) => i.variant.id !== variantId),
    }));
  },

  updateQty: (variantId: string, qty: number) => {
    set((state) => ({
      items:
        qty <= 0
          ? state.items.filter((i) => i.variant.id !== variantId)
          : state.items.map((i) =>
              i.variant.id === variantId ? { ...i, qty } : i
            ),
    }));
  },

  setDiscount: (amount: number) => {
    set({ discount: Math.max(0, amount) });
  },

  clearCart: () => {
    set({ items: [], discount: 0 });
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
