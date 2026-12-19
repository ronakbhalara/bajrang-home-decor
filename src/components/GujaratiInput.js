"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { fetchSuggestions } from "@/lib/transliterate";

const TYPING_DELAY = 120;
const MENU_HEIGHT = 250;

const isWordCharacter = (character) => /[A-Za-z0-9]/.test(character || "");

// The English word that ends at the caret, if there is one.
const getWordAtCaret = (input) => {
  const caret = input.selectionStart ?? input.value.length;
  const match = input.value
    .slice(0, caret)
    .match(/(?:^|[^A-Za-z0-9])([A-Za-z]{2,40})$/);
  return match && !isWordCharacter(input.value[caret])
    ? { word: match[1], start: caret - match[1].length }
    : null;
};

/**
 * Text input (or textarea, with `multiline`) that offers Gujarati for words
 * typed in English ("sofa" -> "સોફા"). Enter or a click on a suggestion
 * converts the word; Space, or leaving the field, keeps it in English. In a
 * textarea, Shift+Enter keeps the word in English and starts a new line.
 */
export default function GujaratiInput({
  value,
  onChange,
  multiline = false,
  ...inputProps
}) {
  const Field = multiline ? "textarea" : "input";
  const listId = useId();
  const inputRef = useRef(null);
  const timerRef = useRef(null);
  const typedWordRef = useRef("");
  const caretRef = useRef(null);
  const [menu, setMenu] = useState(null);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // Changing the value from code moves the caret to the end; put it back.
  useLayoutEffect(() => {
    const caret = caretRef.current;
    caretRef.current = null;
    if (caret !== null && document.activeElement === inputRef.current) {
      inputRef.current.setSelectionRange(caret, caret);
    }
  }, [value]);

  // The menu is fixed to the viewport, so it cannot follow a scroll.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const replaceWord = ({ word, start }, replacement) => {
    const input = inputRef.current;
    if (!input) return;
    const text = input.value;
    const wordEnd = start + word.length;
    // The text may have changed while the suggestions were loading.
    if (text.slice(start, wordEnd) !== word) return;

    const caret = input.selectionStart ?? text.length;
    caretRef.current =
      caret >= wordEnd
        ? caret + replacement.length - word.length
        : Math.min(caret, start + replacement.length);
    onChange(text.slice(0, start) + replacement + text.slice(wordEnd));
  };

  const closeMenu = () => {
    window.clearTimeout(timerRef.current);
    typedWordRef.current = "";
    setMenu(null);
  };

  const convertWord = async (target) => {
    const suggestions = await fetchSuggestions(target.word);
    if (suggestions[0]) {
      replaceWord(target, suggestions[0]);
    } else if (multiline) {
      // Nothing to convert, so Enter starts a new line as usual.
      replaceWord(target, `${target.word}\n`);
    }
  };

  const selectOption = (option) => {
    replaceWord(menu, option);
    closeMenu();
  };

  const showSuggestions = async ({ word, start }) => {
    const suggestions = await fetchSuggestions(word);
    const input = inputRef.current;
    if (
      !input ||
      typedWordRef.current !== word ||
      document.activeElement !== input
    ) {
      return;
    }
    if (!suggestions.length) {
      setMenu(null);
      return;
    }

    const rect = input.getBoundingClientRect();
    const openUp =
      rect.bottom + MENU_HEIGHT > window.innerHeight && rect.top > MENU_HEIGHT;
    setMenu({
      word,
      start,
      options: suggestions,
      active: 0,
      style: {
        left: rect.left,
        width: rect.width,
        ...(openUp
          ? { bottom: window.innerHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
      },
    });
  };

  const handleChange = (event) => {
    onChange(event.target.value);
    closeMenu();

    const target = getWordAtCaret(event.target);
    if (!target) return;
    typedWordRef.current = target.word;
    timerRef.current = window.setTimeout(
      () => showSuggestions(target),
      TYPING_DELAY,
    );
  };

  const handleKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Enter" && event.shiftKey && multiline) {
      closeMenu();
    } else if (event.key === "Enter") {
      // Enter can come before the suggestions have loaded.
      const target = menu ? null : getWordAtCaret(event.target);
      if (!menu && !target) return;
      event.preventDefault();
      if (menu) {
        selectOption(menu.options[menu.active]);
      } else {
        closeMenu();
        convertWord(target);
      }
    } else if (menu && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const count = menu.options.length;
      setMenu({ ...menu, active: (menu.active + step + count) % count });
    } else if (menu && event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    }
  };

  return (
    <>
      <Field
        {...inputProps}
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onBlur={closeMenu}
        onKeyDown={handleKeyDown}
        autoComplete="off"
        enterKeyHint="enter"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={Boolean(menu)}
        aria-controls={listId}
        aria-activedescendant={menu ? `${listId}-${menu.active}` : undefined}
      />
      {menu ? (
        <ul
          id={listId}
          className="suggestion-menu"
          role="listbox"
          style={menu.style}
        >
          {menu.options.map((option, index) => (
            <li
              key={option}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === menu.active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectOption(option)}
            >
              {option}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
