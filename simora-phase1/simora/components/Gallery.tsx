"use client";

import { useState } from "react";
import { Placeholder } from "./ProductCard";

export default function Gallery({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0);
  if (images.length === 0) {
    return (
      <div className="aspect-[3/4]">
        <Placeholder label={name} />
      </div>
    );
  }
  return (
    <div className="grid gap-3 md:grid-cols-[72px_1fr]">
      <div className="order-2 md:order-1 flex md:flex-col gap-2 overflow-x-auto">
        {images.map((src, n) => (
          <button
            key={src + n}
            onClick={() => setI(n)}
            className={`shrink-0 w-16 aspect-[3/4] border ${n === i ? "border-ink" : "border-line"}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      <div className="order-1 md:order-2 aspect-[3/4] bg-sand overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[i]} alt={name} className="w-full h-full object-cover" />
      </div>
    </div>
  );
}
