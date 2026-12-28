import React from "react";

export default function ConfirmDialog({ title, children, confirmLabel, busy, onConfirm, onCancel, noCancel }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 bg-ink/60 flex items-center justify-center p-5">
      <div className="bg-paper rounded-2xl p-6 w-full max-w-sm shadow-2xl">
        <p className="font-display text-xl font-semibold mb-3">{title}</p>
        <div className="text-sm space-y-1 mb-5">{children}</div>
        <div className="flex justify-end gap-3">
          {!noCancel && <button type="button" onClick={onCancel} className="border border-ink/20 rounded-lg px-5 py-2.5 text-sm">Không</button>}
          <button type="button" autoFocus disabled={busy} onClick={onConfirm} className="bg-amber rounded-lg px-5 py-2.5 text-sm font-medium disabled:opacity-50">{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
