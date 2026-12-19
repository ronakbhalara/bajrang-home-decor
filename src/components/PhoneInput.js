"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getPhoneKey, matchPhoneOptions } from "@/lib/accounts";

const MENU_HEIGHT = 250;

/**
 * Mobile number input that offers known people after three digits.
 * `options` are { key, name, phone, address }; `onSelect` gets the chosen one.
 */
export default function PhoneInput({
  value,
  onChange,
  options,
  onSelect,
  ...inputProps
}) {
  const listId = useId();
  const inputRef = useRef(null);
  // The position of the open menu, or null.
  const [menu, setMenu] = useState(null);
  const [active, setActive] = useState(0);
  const matches = menu ? matchPhoneOptions(options, value) : [];
  const isOpen = matches.length > 0;

  // The menu is fixed to the viewport, so it cannot follow a scroll.
  useEffect(() => {
    if (!isOpen) return;
    const close = (event) => {
      if (event.target?.id !== listId) setMenu(null);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [isOpen, listId]);

  const handleChange = (event) => {
    onChange(event.target.value);
    const rect = inputRef.current.getBoundingClientRect();
    const openUp =
      rect.bottom + MENU_HEIGHT > window.innerHeight && rect.top > MENU_HEIGHT;
    const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
    setActive(0);
    setMenu({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    });
  };

  const select = (option) => {
    setMenu(null);
    onSelect(option);
  };

  const handleKeyDown = (event) => {
    if (!isOpen) return;
    if (event.key === "Enter") {
      event.preventDefault();
      select(matches[active]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + matches.length) % matches.length);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setMenu(null);
    }
  };

  return (
    <>
      <input
        {...inputProps}
        ref={inputRef}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={value}
        onChange={handleChange}
        onBlur={() => setMenu(null)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={isOpen ? `${listId}-${active}` : undefined}
      />
      {isOpen ? (
        <ul
          id={listId}
          className="suggestion-menu phone-menu"
          role="listbox"
          style={menu}
        >
          {matches.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(option)}
            >
              <strong>
                {getPhoneKey(option.phone).replace(/^91(?=\d{10}$)/, "")}
              </strong>
              <span>{option.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
