import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "recruitify-draft:";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function draftStorageKey(key) {
  return `${PREFIX}${key}`;
}

export function readDraft(key, fallback) {
  try {
    const raw = window.localStorage.getItem(draftStorageKey(key));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (isPlainObject(fallback) && isPlainObject(parsed)) return { ...fallback, ...parsed };
    if (Array.isArray(fallback) && Array.isArray(parsed)) return parsed;
    if (typeof fallback === typeof parsed && parsed !== null) return parsed;
    return fallback;
  } catch {
    return fallback;
  }
}

export function removeDraft(key) {
  try {
    window.localStorage.removeItem(draftStorageKey(key));
  } catch {
    /* storage is unavailable or full */
  }
}

/**
 * Form state that survives a page reload.
 *
 * `useFormDraft(key, initialValue)` behaves like useState, but every change is
 * saved to localStorage under the given key. Pass the returned `resetDraft`
 * to a RefillButton so the user can clear the saved details and start fresh.
 */
export function useFormDraft(key, initialValue) {
  const initialRef = useRef(initialValue);
  const keyRef = useRef(key);
  const [value, setValue] = useState(() => readDraft(key, initialValue));

  useEffect(() => {
    if (keyRef.current !== key) {
      keyRef.current = key;
      initialRef.current = initialValue;
      setValue(readDraft(key, initialValue));
    }
  }, [key, initialValue]);

  useEffect(() => {
    try {
      window.localStorage.setItem(draftStorageKey(key), JSON.stringify(value));
    } catch {
      /* storage is unavailable or full */
    }
  }, [key, value]);

  const resetDraft = useCallback(() => {
    removeDraft(key);
    setValue(initialRef.current);
  }, [key]);

  return [value, setValue, resetDraft];
}
