import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useState } from "react";
interface Sizes {
  side: number;
  files: number;
  bottom: number;
}
export const usePrefs = create<Sizes>()(
  persist(() => ({ side: 224, files: 320, bottom: 40 }), { name: "panels" }),
);
export function Split({ panel }: { panel: keyof Sizes }) {
  const [active, set] = useState(false);
  return (
    <div
      role="separator"
      aria-label={"Resize " + panel}
      className={"split " + panel + (active ? " active" : "")}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onLostPointerCapture={() => set(false)}
      onPointerMove={(e) => {
        if (!active) return;
        const bounds = e.currentTarget.parentElement!.getBoundingClientRect();
        const value =
          panel === "bottom"
            ? Math.min(
                70,
                Math.max(
                  20,
                  (100 * (bounds.bottom - e.clientY - 1)) / bounds.height,
                ),
              )
            : panel === "side"
              ? Math.min(360, Math.max(150, e.clientX))
              : Math.min(
                  innerWidth * 0.5,
                  Math.max(200, e.clientX - bounds.left),
                );
        usePrefs.setState({ [panel]: value });
      }}
    />
  );
}
