"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EllipsisVertical } from "lucide-react";

const WIDTH = 230;
const ITEM_HEIGHT = 44;
const PADDING = 12;
const GAP = 4;

/**
 * The less used actions of a row, behind one button. `items` are
 * { icon, label, onClick, danger, disabled }; empty ones are left out.
 */
export default function ActionMenu({ label, items }) {
  const id = useId();
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const actions = items.filter(Boolean);

  // It stays in place on the screen, so it must not outlive its row moving away.
  useEffect(() => {
    if (!open) return;
    const close = () => menuRef.current?.hidePopover();
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const place = (event) => {
    if (event.newState !== "open") return;
    const button = buttonRef.current.getBoundingClientRect();
    const height = actions.length * ITEM_HEIGHT + PADDING;
    const fitsBelow = button.bottom + GAP + height <= window.innerHeight;
    const { style } = menuRef.current;
    style.left = `${Math.max(8, button.right - WIDTH)}px`;
    style.top = `${Math.max(8, fitsBelow ? button.bottom + GAP : button.top - GAP - height)}px`;
  };

  if (!actions.length) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="action-menu-button"
        popoverTarget={id}
        aria-label={label}
        title={label}
      >
        <EllipsisVertical size={20} />
      </button>
      <div
        ref={menuRef}
        id={id}
        popover="auto"
        className="action-menu"
        style={{ width: WIDTH }}
        onBeforeToggle={place}
        onToggle={(event) => setOpen(event.newState === "open")}
      >
        {actions.map(({ icon: Icon, label: text, onClick, danger, disabled }) => (
          <button
            key={text}
            type="button"
            className={danger ? "danger" : undefined}
            disabled={disabled}
            onClick={() => {
              menuRef.current.hidePopover();
              onClick();
            }}
          >
            <Icon size={18} aria-hidden="true" />
            {text}
          </button>
        ))}
      </div>
    </>
  );
}
