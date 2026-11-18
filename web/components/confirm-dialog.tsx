"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { WarningCircleIcon } from "@phosphor-icons/react";

/**
 * "Are you sure?" before something that cannot be undone: a sheet from the
 * bottom on phones, a centred card on wider screens. Cancel has the focus, so
 * Enter or Escape never deletes by accident; a tap outside also cancels.
 * Rendered into <body> so no card, bottom bar or transform can sit over it.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();
  // The latest handler, so the setup below runs once however the caller passes it.
  const cancel = useRef(onCancel);
  useLayoutEffect(() => {
    cancel.current = onCancel;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel.current();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="presentation">
      <div className="aw-page-fade-in absolute inset-0 bg-black/40" onClick={onCancel} aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="aw-sheet-up relative w-full max-w-sm rounded-t-[20px] border border-border bg-surface p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-xl sm:rounded-card"
      >
        <div className="flex items-start gap-3">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-pill"
            style={{ background: "var(--negative-soft)", color: "var(--negative)" }}
            aria-hidden
          >
            <WarningCircleIcon size={20} weight="fill" />
          </span>
          <div className="min-w-0 pt-0.5">
            <h2 id={titleId} className="text-[16px] font-semibold">
              {title}
            </h2>
            <div id={bodyId} className="mt-1 text-[13px] leading-relaxed text-dim">
              {body}
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="h-10 rounded-control border border-border text-[13px] font-medium hover:bg-row-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-10 rounded-control text-[13px] font-semibold text-white"
            style={{ background: "var(--negative)" }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
