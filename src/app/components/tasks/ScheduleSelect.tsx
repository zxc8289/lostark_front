"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

type Props = {
    label: string;
    values: string[];
    value: string;
    onChange: (value: string) => void;
    format?: (value: string) => string;
    normalizeInput?: (value: string) => string;
    hint?: string;
    compact?: boolean;
};

export default function ScheduleSelect({ label, values, value, onChange, format = v => v, normalizeInput, hint, compact = false }: Props) {
    const id = useId();
    const field = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const [active, setActive] = useState<number | null>(null);
    const open = active !== null;
    const selected = Math.max(0, values.indexOf(value));

    // Keep the list inside the native dialog but outside its scrolling content's clipping area.
    useLayoutEffect(() => {
        if (!open) return;
        const list = menu.current!;
        const root = field.current!;
        function position() {
            const rect = root.getBoundingClientRect();
            const width = Math.max(108, rect.width);
            const above = rect.top - 12;
            const below = window.innerHeight - rect.bottom - 12;
            const up = below < 192 && above > below;
            list.style.width = width + "px";
            list.style.left = Math.min(rect.left, window.innerWidth - width - 12) + "px";
            list.style.maxHeight = Math.min(192, up ? above : below) + "px";
            list.style.top = (up ? rect.top - list.offsetHeight - 6 : rect.bottom + 6) + "px";
        }
        function dismiss(e: Event) {
            if (!root.contains(e.target as Node)) setActive(null);
        }
        position();
        document.addEventListener("pointerdown", dismiss);
        window.addEventListener("resize", position);
        document.addEventListener("scroll", dismiss, true);
        return () => {
            document.removeEventListener("pointerdown", dismiss);
            window.removeEventListener("resize", position);
            document.removeEventListener("scroll", dismiss, true);
        };
    }, [open]);

    useLayoutEffect(() => {
        if (active === null || !menu.current) return;
        const list = menu.current;
        const item = list.children[active] as HTMLElement;
        if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
        }
    }, [active]);

    function choose(index: number) {
        onChange(values[index]);
        setActive(null);
    }

    const combo = {
        role: "combobox", "aria-label": label, "aria-expanded": open, "aria-controls": open ? id : undefined,
        "aria-activedescendant": open ? id + "-" + active : undefined,
    };
    const arrow = <ChevronDown size={14} className={"shrink-0 opacity-70 transition-transform " + (open ? "rotate-180" : "")}/>;
    return <div className="min-w-0">
        {!compact && <span className="mb-1 flex justify-between text-xs text-gray-400">{label}{hint && <span className="text-[#7f8aff]">{hint}</span>}</span>}
        <div ref={field}
            className={"flex items-center rounded-md border bg-[var(--surface-0f1115)] text-xs font-medium transition-colors focus-within:border-[#5B69FF] " +
                (compact ? "h-[30px] " : "h-9 ") +
                (open ? "border-[#5B69FF] text-[#5B69FF] ring-1 ring-[#5B69FF]/50" : "border-[var(--overlay-ink)]/10 text-gray-300 hover:border-[var(--overlay-ink)]/20")}
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setActive(null); }}
            onKeyDown={e => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive(active === null ? selected : Math.max(0, Math.min(values.length-1, active + (e.key === "ArrowUp" ? -1 : 1))));
                } else if (open && e.key === "Escape") {
                    e.preventDefault();
                    setActive(null);
                } else if (active !== null && e.key === "Enter") {
                    e.preventDefault();
                    choose(active);
                }
            }}>
            {normalizeInput ? <>
                <input {...combo} inputMode="numeric" maxLength={5} value={value}
                    className="h-full w-full min-w-0 pl-2.5 tabular-nums outline-none"
                    onFocus={e => e.target.select()} onClick={() => setActive(null)}
                    onChange={e => { onChange(e.target.value); setActive(null); }}
                    onBlur={() => onChange(normalizeInput(value))}/>
                <button type="button" aria-label={label + " 선택"} aria-expanded={open}
                    className="flex h-full w-8 shrink-0 items-center justify-center"
                    onClick={() => setActive(open ? null : selected)}>{arrow}</button>
            </> : <button type="button" {...combo} className={"flex h-full w-full items-center justify-between " + (compact ? "gap-1 px-2" : "px-2.5")}
                onClick={() => setActive(open ? null : selected)}>{format(value)}{arrow}</button>}
            {open && <div ref={menu} id={id} role="listbox" aria-label={label}
                className="fixed z-[60] flex flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-1e2128)] p-1.5 shadow-xl custom-scrollbar">
                {values.map((v, index) => <button type="button" key={v} tabIndex={-1}
                    id={id + "-" + index} role="option" aria-selected={v === value}
                    onMouseDown={e => e.preventDefault()} onClick={() => choose(index)}
                    className={"shrink-0 rounded-md px-2 py-1.5 text-left text-xs tabular-nums transition-colors " +
                        (v === value ? "bg-[#5B69FF]/10 text-[#5B69FF] font-bold" :
                            "text-gray-400 hover:bg-[var(--overlay-ink)]/5 hover:text-gray-200 " +
                            (active === index ? "bg-[var(--overlay-ink)]/5" : ""))}>
                    {compact ? <span className="flex items-center gap-1.5"><Check size={14} className={v === value ? "" : "invisible"}/>{format(v)}</span> : format(v)}
                </button>)}
            </div>}
        </div>
    </div>;
}
