"use client";

import React, { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

export function TaskDialog({ title, children, close, busy, error, footer }: { close: () => void; busy?: boolean; error?: string;
    title: string; children: React.ReactNode; footer: React.ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const el = ref.current!;
        el.showModal();
        return () => el.close();
    }, []);
    return (
        <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); if (!busy) close(); }}
            onClick={e => { if (e.target === e.currentTarget && !busy) close(); }}
            className="m-auto w-[calc(100%-24px)] max-w-lg rounded-2xl bg-[var(--surface-16181d)] text-white border border-[var(--overlay-ink)]/10 shadow-2xl backdrop:bg-black/70">
            <div className="flex max-h-[90dvh] flex-col text-sm">
                <header className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--overlay-ink)]/10">
                    <h3 className="truncate text-base font-bold">{title}</h3>
                    <button aria-label="창 닫기" disabled={busy} className="text-gray-400 hover:text-white" onClick={close}><X size={19}/></button>
                </header>
                <div className="min-h-0 overflow-auto overscroll-contain p-4 sm:p-5 space-y-4">{children}</div>
                <footer className="border-t border-[var(--overlay-ink)]/10 p-4">
                    {error && <p role="alert" className="mb-3 text-xs text-red-400">{error}</p>}
                    <div className="flex items-center gap-2 justify-end">{footer}</div>
                </footer>
            </div>
        </dialog>
    );
}
