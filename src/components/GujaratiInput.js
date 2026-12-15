"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { fetchSuggestions, getCachedSuggestions } from "@/lib/transliterate";

const TYPING_DELAY = 120;
const MENU_HEIGHT = 250;

const isWordCharacter = (character) => /[A-Za-z0-9]/.test(character || "");
// Codes such as MDF, PVC or LED stay in English unless a suggestion is chosen.
const isCode = (word) => word === word.toUpperCase();

const findWord = (text, word) => {
  let index = text.lastIndexOf(word);
  while (index !== -1) {
    if (
      !isWordCharacter(text[index - 1]) &&
      !isWordCharacter(text[index + word.length])
    ) {
      return index;
    }
    index = index > 0 ? text.lastIndexOf(word, index - 1) : -1;
  }
  return -1;
};

/**
 * Text input that turns English-typed words into Gujarati ("sofa" -> "સોફા"),
 * either from the suggestion list or automatically when the word is finished.
 */
export default function GujaratiInput({ value, onChange, ...inputProps }) {
  const listId = useId();
  const inputRef = useRef(null);
  const timerRef = useRef(null);
  const typedWordRef = useRef("");
  const keptWordsRef = useRef(new Set());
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

  const replaceWord = (word, replacement) => {
    const input = inputRef.current;
    if (!input) return;
    const text = input.value;
    const index = findWord(text, word);
    if (index === -1) return;

    const caret = input.selectionStart ?? text.length;
    const wordEnd = index + word.length;
    caretRef.current =
      caret >= wordEnd
        ? caret + replacement.length - word.length
        : Math.min(caret, index + replacement.length);
    onChange(text.slice(0, index) + replacement + text.slice(wordEnd));
  };

  const closeMenu = () => {
    window.clearTimeout(timerRef.current);
    typedWordRef.current = "";
    setMenu(null);
  };

  const convertWord = async (word) => {
    const isKept = () => keptWordsRef.current.has(word.toLowerCase());
    if (isCode(word) || isKept()) return;
    const suggestions =
      getCachedSuggestions(word) || (await fetchSuggestions(word));
    if (suggestions[0] && !isKept()) replaceWord(word, suggestions[0]);
  };

  const selectOption = (option) => {
    const { word } = menu;
    if (option === word) {
      keptWordsRef.current.add(word.toLowerCase());
    } else {
      keptWordsRef.current.delete(word.toLowerCase());
      replaceWord(word, option);
    }
    closeMenu();
  };

  const showSuggestions = async (word) => {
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
    const keepEnglish =
      isCode(word) || keptWordsRef.current.has(word.toLowerCase());
    setMenu({
      word,
      options: [...suggestions, word],
      active: keepEnglish ? suggestions.length : 0,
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
    const text = event.target.value;
    const caret = event.target.selectionStart ?? text.length;
    const beforeCaret = text.slice(0, caret);
    const isDeleting = event.nativeEvent.inputType?.startsWith("delete");
    onChange(text);
    closeMenu();

    const typing = beforeCaret.match(/(?:^|[^A-Za-z0-9])([A-Za-z]{2,40})$/);
    if (typing && !isWordCharacter(text[caret])) {
      const word = typing[1];
      typedWordRef.current = word;
      timerRef.current = window.setTimeout(
        () => showSuggestions(word),
        TYPING_DELAY,
      );
      return;
    }

    const finished = beforeCaret.match(
      /(?:^|[^A-Za-z0-9])([A-Za-z]{2,40})[^A-Za-z0-9]$/,
    );
    if (finished && !isDeleting) convertWord(finished[1]);
  };

  const handleBlur = () => {
    const word = typedWordRef.current;
    if (menu) {
      selectOption(menu.options[menu.active]);
    } else if (word) {
      closeMenu();
      convertWord(word);
    }
  };

  const handleKeyDown = (event) => {
    if (!menu || event.nativeEvent.isComposing) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const count = menu.options.length;
      setMenu({ ...menu, active: (menu.active + step + count) % count });
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectOption(menu.options[menu.active]);
    } else if (event.key === " " && menu.active !== 0) {
      // Space finishes the word with the highlighted option.
      selectOption(menu.options[menu.active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      selectOption(menu.word);
    }
  };

  return (
    <>
      <input
        {...inputProps}
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        autoComplete="off"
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
