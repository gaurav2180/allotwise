"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { z } from "zod";

/**
 * A small piece of state kept on this device, in localStorage, shared by every
 * component that reads it and kept in step across open tabs. Nothing here is
 * ever sent anywhere.
 *
 * Reads are parsed against a schema, so a value written by an older version of
 * the app, or tampered with, reads as the fallback instead of breaking a page.
 * The parsed value is cached per raw string, so React sees the same object
 * until the stored value actually changes.
 */
const EVENT = "allotwise:local-store";
const cache = new Map<string, { raw: string; schema: unknown; value: unknown }>();

function read<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {}
  // Nothing stored: the caller's own fallback, never another caller's.
  if (!raw) return fallback;
  const hit = cache.get(key);
  if (hit && hit.raw === raw && hit.schema === schema) return hit.value as T;
  let value: T = fallback;
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    if (parsed.success) value = parsed.data;
  } catch {}
  cache.set(key, { raw, schema, value });
  return value;
}

/** Read, change and keep in sync one stored value. */
export function useLocalStore<T>(key: string, schema: z.ZodType<T>, fallback: T) {
  const subscribe = useCallback((onChange: () => void) => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key) onChange();
    };
    const onLocal = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) onChange();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(EVENT, onLocal);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(EVENT, onLocal);
    };
  }, [key]);

  const value = useSyncExternalStore(
    subscribe,
    () => read(key, schema, fallback),
    () => fallback
  );

  const update = useCallback(
    (change: (current: T) => T) => writeLocal(key, change(read(key, schema, fallback))),
    [key, schema, fallback]
  );

  return [value, update] as const;
}

/** Write a stored value from outside a component, and tell every reader. */
export function writeLocal<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

/** Read a stored value from outside a component. */
export function readLocal<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
  return read(key, schema, fallback);
}
