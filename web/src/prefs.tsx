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
  const size = usePrefs((state) => state[panel]);
  const horizontal = panel === "bottom";
  const minimum = horizontal ? 20 : panel === "side" ? 184 : 224;
  const maximum = horizontal
    ? 70
    : panel === "side"
      ? 360
      : Math.max(minimum, innerWidth / 2);
  const reset = () =>
    usePrefs.setState({ [panel]: usePrefs.getInitialState()[panel] });
  const resize = (value: number) =>
    usePrefs.setState({ [panel]: Math.min(maximum, Math.max(minimum, value)) });
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      aria-valuenow={Math.min(maximum, Math.max(minimum, size))}
      aria-valuemin={minimum}
      aria-valuemax={maximum}
      title="Drag or use arrow keys to resize. Double-click to reset."
      onDoubleClick={reset}
      onKeyDown={(e) => {
        const increase = horizontal ? "ArrowUp" : "ArrowRight";
        const decrease = horizontal ? "ArrowDown" : "ArrowLeft";
        if (e.key === "Enter") reset();
        else if (e.key === increase || e.key === decrease)
          resize(size + (e.key === increase ? 1 : -1) * (horizontal ? 4 : 16));
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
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
        resize(
          horizontal
            ? (100 * (bounds.bottom - e.clientY - 1)) / bounds.height
            : e.clientX - bounds.left,
        );
      }}
    />
  );
}
