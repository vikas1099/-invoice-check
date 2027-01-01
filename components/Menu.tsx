"use client";
import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "./Icon";

export type MenuItem = { label: string; icon: IconName; run: () => void };

/** The "more actions" button for things a clerk rarely needs. */
export default function Menu({ items, disabled }: { items: MenuItem[]; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const closeOutside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === "Escape") {
      setOpen(false);
      trigger.current?.focus();
    }
    if (e.key === "Tab") setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const buttons = [...box.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const step = e.key === "ArrowDown" ? 1 : -1;
      buttons[(buttons.indexOf(document.activeElement as HTMLElement) + step + buttons.length) % buttons.length].focus();
    }
  }

  return (
    <div className="menu" ref={box} onKeyDown={onKeyDown}>
      <button type="button" ref={trigger} className="button" aria-label="More actions" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <Icon name="more" />
      </button>
      {open && (
        <div role="menu" aria-label="More actions">
          {items.map((item) => (
            <button
              type="button" role="menuitem" tabIndex={-1} key={item.label}
              onClick={() => {
                setOpen(false);
                trigger.current?.focus(); // so a dialog opened from here returns focus to this button
                item.run();
              }}
            >
              <Icon name={item.icon} /> {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
