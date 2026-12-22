"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";

/*
 * "Tell me when allotment is out", by web push.
 *
 * This browser's followed issues are kept here (localStorage) and sent whole
 * to the backend with the browser's push subscription each time they change;
 * the backend notifies once the registrar publishes (scripts/
 * notify-allotment.js) and forgets an issue once it is done. No PAN, name or
 * account is involved.
 */

const KEY = "allotwise.alerts.v1";
const CHANGED = "allotwise:alerts-changed";
/** The backend's PUSH_MAX_SLUGS default; the oldest are let go past it. */
const MAX = 40;

let snapshot: string[] | null = null;
const EMPTY: string[] = [];

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

function write(slugs: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(slugs));
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  snapshot = null;
  const changed = () => {
    snapshot = null;
    onChange();
  };
  window.addEventListener(CHANGED, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener("storage", changed);
  };
}

const getSnapshot = () => (snapshot ??= read());
const getServerSnapshot = () => null;

/**
 * What this browser can do:
 *   "ready"         push works here
 *   "install"       an iPhone or iPad in Safari: push needs the installed app
 *   "unsupported"   no push at all
 *   "denied"        the person blocked notifications for this site
 */
export type AlertSupport = "ready" | "install" | "unsupported" | "denied";

function support(): AlertSupport {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return ios && !standalone ? "install" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  return "ready";
}

const noop = () => () => {};

/** "BASE64URL" -> bytes, as pushManager.subscribe wants the server key. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function serverKey(): Promise<string | null> {
  const res = await fetch("/api/push", { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { enabled?: boolean; publicKey?: string | null } | null;
  return body?.enabled && body.publicKey ? body.publicKey : null;
}

async function send(slugs: string[]): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && slugs.length === 0) return;
  if (!sub) {
    const key = await serverKey();
    if (!key) throw new Error("Notifications are not available right now.");
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  }
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON(), slugs }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "Could not save the notification.");
  }
}

export function useAllotmentAlerts() {
  const stored = useSyncExternalStore<string[] | null>(subscribe, getSnapshot, getServerSnapshot);
  const supportState = useSyncExternalStore<AlertSupport | null>(noop, support, () => null);
  // Off on the server (no VAPID keys) means no option to offer at all.
  const server = useQuery({
    queryKey: ["push-key"],
    queryFn: async () => ((await serverKey()) ? true : false),
    staleTime: 60 * 60 * 1000,
    enabled: supportState !== null && supportState !== "unsupported",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const following = stored ?? EMPTY;

  const setFollowing = useCallback(async (slug: string, on: boolean) => {
    setError(null);
    setBusy(true);
    try {
      if (on && Notification.permission !== "granted") {
        const answer = await Notification.requestPermission();
        if (answer !== "granted") {
          throw new Error(answer === "denied" ? "Notifications are blocked for this site in your browser settings." : "Notifications were not allowed.");
        }
      }
      const current = read().filter((s) => s !== slug);
      const next = on ? [...current, slug].slice(-MAX) : current;
      await send(next);
      write(next);
    } catch (e) {
      // The browser's own failures ("Registration failed - push service
      // error") mean nothing to a person; say what happened instead.
      const browserFailure = e instanceof DOMException || (e instanceof Error && /registration failed|push service/i.test(e.message));
      setError(
        browserFailure
          ? "This browser could not set up notifications. Try again, or use Chrome, Edge, Firefox or Safari."
          : e instanceof Error
            ? e.message
            : "Could not save the notification."
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const ready =
    stored !== null && supportState !== null && (supportState === "unsupported" || server.data !== undefined);
  return {
    ready,
    // Nothing is offered, not even "install the app", when the server cannot notify.
    support: server.data === false ? "unsupported" : supportState,
    following,
    setFollowing,
    busy,
    error,
  };
}
