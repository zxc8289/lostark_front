"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import ScheduleSelect from "./ScheduleSelect";
import {
    days, times, availableSlots, availabilityRow, calendarSlot, setAvailabilityRange, type MemberPlan, type ScheduleChange,
} from "@/app/lib/tasks/party-schedule";

export const primary = "rounded-lg bg-[#5B69FF] text-white hover:bg-[#4a57e0] px-4 py-2.5 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed";
export const secondary = "rounded-lg bg-[var(--overlay-ink)]/5 hover:bg-[var(--overlay-ink)]/10 px-3 py-2 text-xs font-semibold text-gray-300";
export const segments = "inline-flex gap-1 rounded-lg bg-[var(--surface-121418)] p-1 border border-[var(--overlay-ink)]/5";
export const segment = (active: boolean) => "rounded-md px-3 py-1.5 font-semibold text-xs " +
    (active ? "bg-[#5B69FF] text-white" : "text-gray-400 hover:bg-[var(--overlay-ink)]/5");

export type DialogActions = {
    week: number;
    close: () => void;
    busy: boolean;
    error: string;
    save: (change: ScheduleChange) => void;
};

export function ScheduleDialog({ title, children, close, busy, error, footer }: DialogActions & {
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

type Stroke = { start: number; base: Set<number>; add: boolean };

const boundaries = [...times, "24:00"];
const presets = [
    { label: "평일", columns: [0, 1, 2, 5, 6] },
    { label: "주말", columns: [3, 4] },
    { label: "매일", columns: days.map((_, i) => i) },
];
const rowHeight = 28;

function RangePicker({ apply }: { apply: (days: number[], from: number, to: number, add: boolean) => void }) {
    const [columns, setColumns] = useState<number[]>([]);
    const [from, setFrom] = useState("20:00");
    const [to, setTo] = useState("23:00");
    const start = availabilityRow(from), end = availabilityRow(to, true);
    const problem = start < 0 || end < 0 ? "30분 단위로 입력해 주세요. 예) 20:00, 2030"
        : end === start ? "시작과 종료 시간을 다르게 선택해 주세요." : "";
    const disabled = !columns.length || !!problem;
    function timeField(isEnd: boolean) {
        return <ScheduleSelect label={isEnd ? "종료" : "시작"} value={isEnd ? to : from}
            values={isEnd ? boundaries.slice(1) : boundaries.slice(0, -1)}
            onChange={isEnd ? setTo : setFrom}
            hint={isEnd && end >= 0 && end < start ? "다음 날" : undefined}
            normalizeInput={v => boundaries[availabilityRow(v, isEnd)] ?? v}
            format={v => (isEnd && availabilityRow(v, true) < start ? "다음 날 " : "") + v}/>;
    }
    return <div className="space-y-2">
        <div className="flex items-center gap-1">
            <span className="mr-auto text-xs font-semibold text-gray-300">요일 선택</span>
            {presets.map(({ label, columns: set }) => {
                const on = columns.length === set.length && set.every(i => columns.includes(i));
                return <button key={label} aria-pressed={on} onClick={() => setColumns(on ? [] : set)}
                    className={"rounded-md px-2.5 py-1 text-xs font-medium " + (on
                        ? "bg-[#5B69FF]/15 text-[#7f8aff]" : "bg-[var(--overlay-ink)]/5 text-gray-400 hover:text-gray-200")}>
                    {label}
                </button>;
            })}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
            {days.map((day, i) => {
                const on = columns.includes(i);
                return <button key={day} aria-pressed={on} aria-label={day + "요일"}
                    onClick={() => setColumns(on ? columns.filter(d => d !== i) : [...columns, i])}
                    className={"rounded-md border py-2 text-xs font-bold transition-colors " + (on
                        ? "border-[#5B69FF] bg-[#5B69FF] text-white"
                        : "border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1115)] text-gray-400 hover:border-[#5B69FF]/60")}>
                    {day}
                </button>;
            })}
        </div>
        <div className="grid grid-cols-[1fr_1fr_auto_auto] items-end gap-1.5 sm:gap-2">
            {timeField(false)}
            {timeField(true)}
            <button aria-label="시간 빼기" disabled={disabled} onClick={() => apply(columns, start, end, false)}
                className="flex h-9 items-center justify-center gap-1 rounded-md bg-[var(--overlay-ink)]/5 px-2 text-xs font-semibold text-gray-300 hover:bg-[var(--overlay-ink)]/10 disabled:opacity-40">
                <Minus size={13} className="hidden sm:block"/>빼기
            </button>
            <button aria-label="시간 추가" disabled={disabled} onClick={() => apply(columns, start, end, true)}
                className="flex h-9 items-center justify-center gap-1 rounded-md bg-[#5B69FF] px-2.5 text-xs font-bold text-white hover:bg-[#4a57e0] disabled:opacity-40">
                <Plus size={13} className="hidden sm:block"/>추가
            </button>
        </div>
        {problem && <p role="alert" className="text-xs text-red-400">{problem}</p>}
    </div>;
}

function Hours({ selected, update }: { selected: Set<number>; update: (next: Set<number>) => void }) {
    const viewport = useRef<HTMLDivElement>(null);
    const stroke = useRef<Stroke | null>(null);
    const touch = useRef(false);
    useEffect(() => { if (viewport.current) viewport.current.scrollTop = 36 * rowHeight; }, []);

    function paint(end: number, { start, base, add }: Stroke) {
        const a = Math.floor(start / 48), b = Math.floor(end / 48);
        const columns = Array.from({ length: Math.abs(a - b) + 1 }, (_, i) => Math.min(a, b) + i);
        update(setAvailabilityRange(base, columns, Math.min(start % 48, end % 48), Math.max(start % 48, end % 48) + 1, add));
    }

    return <>
        <RangePicker apply={(columns, start, end, add) => {
            update(setAvailabilityRange(selected, columns, start, end, add));
            if (viewport.current) viewport.current.scrollTop = Math.max(0, start - 1) * rowHeight;
        }}/>
        <div>
        <div className="mb-2 flex items-center justify-between text-xs text-gray-400">
            <span>시간표에서 직접 선택 · 30분 단위</span>
            <span aria-live="polite" className="text-[#7f8aff] font-semibold">{Math.floor(selected.size / 2)}시간{selected.size % 2 ? " 30분" : ""}</span>
        </div>
        <div ref={viewport} className="max-h-[clamp(180px,90dvh-425px,380px)] overflow-y-auto rounded-lg border border-[var(--overlay-ink)]/10 select-none">
            <div className="sticky top-0 grid grid-cols-[60px_repeat(7,1fr)] bg-[var(--surface-1e2028)] py-2 text-center text-xs font-bold">
                <span className="text-gray-400">KST</span>{days.map(day => <span key={day}>{day}</span>)}
            </div>
            <div className="grid grid-cols-[60px_repeat(7,1fr)]" style={{ gridAutoRows: rowHeight }}
                onPointerMove={e => {
                    if (!stroke.current) return;
                    const target = document.elementFromPoint(e.clientX, e.clientY);
                    const value = target?.getAttribute("data-slot");
                    if (value && e.currentTarget.contains(target)) paint(Number(value), stroke.current);
                }}
                onLostPointerCapture={() => { stroke.current = null; }}
                onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }}>
                {times.map((time, row) => {
                    return <React.Fragment key={time}>
                        <span className="self-center text-center text-[11px] tabular-nums text-gray-400">{time}</span>
                        {days.map((day, col) => {
                            const cell = col * 48 + row;
                            const on = selected.has(calendarSlot(col, row));
                            return <button key={day} data-slot={cell} aria-pressed={on}
                                aria-label={day + " " + time}
                                className={"m-px rounded-sm touch-pan-y hover:brightness-125 " + (on ? "bg-[#5B69FF]" : "bg-[var(--overlay-ink)]/5")}
                                onPointerDown={e => {
                                    touch.current = e.pointerType === "touch";
                                    if (e.button !== 0 || touch.current) return;
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                    stroke.current = { start: cell, base: selected, add: !on };
                                    paint(cell, stroke.current);
                                }}
                                onClick={e => {
                                    if (!e.detail || touch.current)
                                        paint(cell, { start: cell, base: selected, add: !on });
                                }}/>;
                        })}
                    </React.Fragment>;
                })}
            </div>
        </div>
        </div>
    </>;
}

export function AvailabilityDialog({ plan, ...actions }: DialogActions & { plan: MemberPlan }) {
    const { week, busy, save } = actions;
    const weekly = plan.override?.week === week;
    const [scope, setScope] = useState<"regular" | "week">(weekly ? "week" : "regular");
    const [draft, setDraft] = useState(() => ({
        regular: new Set(plan.regular), week: new Set(availableSlots(plan, week)),
    }));
    const update = (slots: Set<number>) => setDraft(prev => ({ ...prev, [scope]: slots }));
    return <ScheduleDialog {...actions} title="내 가능 시간" footer={<>
        {weekly && scope === "week" && <button disabled={busy} className={secondary}
            onClick={() => save({ kind: "availability", scope, slots: null })}>반복 일정 적용</button>}
        <button className={primary} disabled={busy} onClick={() => save({
            kind: "availability", scope, slots: Array.from(draft[scope]).sort((a,b) => a-b),
        })}>{scope === "week" ? "이번 주만 저장" : "매주 반복 저장"}</button>
    </>}>
        <div className="flex items-center justify-between">
            <div className={segments}>
                <button className={segment(scope === "regular")} onClick={() => setScope("regular")}>매주 반복</button>
                <button className={segment(scope === "week")} onClick={() => setScope("week")}>이번 주만</button>
            </div>
            <button className="text-xs text-gray-400 hover:text-white" onClick={() => update(new Set())}>전체 해제</button>
        </div>
        <Hours selected={draft[scope]} update={update}/>
        <p className="text-xs text-gray-400">현재 파티에만 공유돼요.{weekly && " 이번 주에는 ‘이번 주만’ 설정이 우선 적용돼요."}</p>
    </ScheduleDialog>;
}
