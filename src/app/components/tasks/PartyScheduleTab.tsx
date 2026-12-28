"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Clock3, Users } from "lucide-react";
import {
    calendarDay, calendarMidnight, changePlan, dateLabel, days, duration, eventKey, owners,
    scheduleEntries, scheduleMembers, startSlot, weekStart, type Entry, type Groups, type ScheduleChange,
    type ScheduleData, type Timing,
} from "@/app/lib/tasks/party-schedule";
import { AvailabilityDialog, primary, segment, segments } from "./ScheduleDialog";
import ScheduleGroupDialog, { ScheduleBadge } from "./ScheduleGroupDialog";

type Props = { userId: string } & (
    { partyId: number; demo?: never; onMove: (groups: Groups) => void } |
    { demo: ScheduleData; onDemoChange: (data: ScheduleData) => void; partyId?: never }
);
type Popup = "hours" | { key: string; initial: Timing } | null;

export function ScheduleSkeleton() {
    return <div role="status" aria-label="스케줄 불러오는 중" className="w-full min-w-0 space-y-4 px-4 sm:px-0">
        <section aria-hidden="true" className="rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)]">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 motion-safe:animate-pulse">
                <div className="h-5 w-48 rounded-md bg-[var(--overlay-ink)]/10"/>
                <div className="flex gap-2">
                    <div className="h-10 w-28 rounded-lg bg-[var(--overlay-ink)]/5"/>
                    <div className="h-10 w-28 rounded-lg bg-[var(--overlay-ink)]/10"/>
                </div>
            </div>
            <div className="grid lg:grid-cols-7">
                {days.map(day => <div key={day} className="flex lg:flex-col lg:min-h-64 border-t lg:border-l lg:first:border-l-0 border-[var(--overlay-ink)]/10">
                    <div className="flex w-16 lg:w-auto justify-center items-center py-3 lg:border-b border-[var(--overlay-ink)]/5">
                        <div className="h-5 w-12 rounded-md bg-[var(--overlay-ink)]/10 motion-safe:animate-pulse"/>
                    </div>
                    <div className="m-2 space-y-2 rounded-lg bg-[var(--overlay-ink)]/5 p-3 flex-1 lg:flex-none motion-safe:animate-pulse">
                        <div className="h-3 w-1/3 rounded bg-[var(--overlay-ink)]/10"/>
                        <div className="h-4 w-2/3 rounded bg-[var(--overlay-ink)]/10"/>
                        <div className="hidden lg:block h-4 w-1/2 rounded bg-[var(--overlay-ink)]/10"/>
                        <div className="hidden lg:block h-3 w-1/3 rounded bg-[var(--overlay-ink)]/10"/>
                    </div>
                </div>)}
            </div>
        </section>
        <div aria-hidden="true" className="rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)] p-4">
            <div className="h-5 w-24 rounded bg-[var(--overlay-ink)]/10 motion-safe:animate-pulse"/>
        </div>
    </div>;
}

async function request(url: string, body?: { change: ScheduleChange; week: number }) {
    const response = await fetch(url, body ? {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    } : { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "일정을 불러오지 못했어요.");
    return data as ScheduleData;
}

export default function PartyScheduleTab(props: Props) {
    const { userId, partyId } = props;
    const [now, setNow] = useState(Date.now);
    const [remote, setRemote] = useState<ScheduleData | null>(null);
    const [mine, setMine] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [popup, setPopup] = useState<Popup>(null);
    const [hover, setHover] = useState<number | null>(null);
    const sequence = useRef({ value: 0 });
    const url = "/api/party-tasks/" + partyId + "/schedule";
    const week = weekStart(now);
    const data = props.demo ?? remote;
    const refresh = useCallback(async () => {
        setNow(Date.now());
        if (partyId === undefined || document.hidden) return;
        const seq = ++sequence.current.value;
        try {
            const result = await request(url);
            if (seq === sequence.current.value) { setRemote(result); setError(""); }
        } catch {
            if (seq === sequence.current.value) setError("스케줄을 불러오지 못했어요.");
        }
    }, [partyId, url]);

    useEffect(() => {
        if (popup || busy) return;
        const pending = sequence.current;
        refresh();
        const interval = setInterval(refresh, 30000);
        window.addEventListener("focus", refresh);
        return () => {
            pending.value++;
            clearInterval(interval);
            window.removeEventListener("focus", refresh);
        };
    }, [refresh, popup, busy]);

    if (!data) return error
        ? <div className="p-8 text-center text-sm text-gray-400"><button onClick={refresh}>{error} 다시 시도</button></div>
        : <ScheduleSkeleton/>;
    const { groups, plans } = data;
    const entries = scheduleEntries(groups, now);
    const own = (entry: Entry) => owners(entry.group).includes(userId);
    const visible = entries.filter(entry => !mine || own(entry))
        .sort((a, b) => startSlot(a.group) - startSlot(b.group));
    const selected = popup && popup !== "hours" ? entries.find(entry => eventKey(entry) === popup.key) : undefined;
    const close = () => { setPopup(null); setError(""); };

    async function save(change: ScheduleChange) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            if (props.demo) {
                if (change.kind === "move") {
                    const updated = groups[change.mode].map(g => g.id === change.id
                        ? { ...g, ...change.timing, scheduleVersion: Date.now() } : g);
                    props.onDemoChange({ groups: { ...groups, [change.mode]: updated }, plans });
                } else {
                    props.onDemoChange({ groups, plans: { ...plans, [userId]: changePlan(plans[userId] ?? {}, week, change) } });
                }
            } else {
                const result = await request(url, { week, change });
                setRemote(result);
                if (change.kind === "move") props.onMove(result.groups);
            }
            close();
        } catch (e) {
            setError(e instanceof Error ? e.message : "저장하지 못했어요. 다시 시도해주세요.");
        } finally { setBusy(false); }
    }

    function open(entry: Entry, day?: number) {
        const { group } = entry;
        const timing = day === undefined ? { scheduleDay: group.scheduleDay || "", scheduleTime: group.scheduleTime || "" }
            : day < 0 ? { scheduleDay: "", scheduleTime: "" }
            : { scheduleDay: days[day], scheduleTime: group.scheduleTime || "20:00" };
        setPopup({ key: eventKey(entry), initial: { ...timing, scheduleDuration: duration(group) } });
    }

    function dropZone(day: number) {
        return {
            onDragOver: (e: React.DragEvent) => {
                if (!e.dataTransfer.types.includes("application/x-loacheck-group")) return;
                e.preventDefault();
                setHover(day);
            },
            onDragLeave: (e: React.DragEvent) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover(null);
            },
            onDrop: (e: React.DragEvent) => {
                e.preventDefault();
                setHover(null);
                const key = e.dataTransfer.getData("application/x-loacheck-group");
                const entry = visible.find(g => eventKey(g) === key);
                if (entry) open(entry, day);
            },
        };
    }

    function card(entry: Entry) {
        const { group, mode } = entry;
        const key = eventKey(entry);
        const slot = startSlot(group);
        const members = slot < 0 ? [] : scheduleMembers(entry, entries, plans, week);
        const absent = members.filter(m => m.status === "불참").map(m => m.name);
        const unavailable = members.filter(m => m.status === "불가" || m.status === "일정 중복").map(m => m.name);
        return <button key={key} draggable onClick={() => open(entry)}
            onDragStart={e => { e.dataTransfer.setData("application/x-loacheck-group", key); e.dataTransfer.effectAllowed = "move"; }}
            onDragEnd={() => setHover(null)}
            className={"w-full min-w-0 rounded-lg border text-left p-2.5 transition-colors hover:border-[#5B69FF] " +
                (own(entry) ? "border-[#5B69FF]/50 bg-[#5B69FF]/10" : "border-[var(--overlay-ink)]/10 bg-[var(--surface-1e2028)]")}>
            <span className="flex items-center gap-1 text-xs font-bold tabular-nums">
                {slot < 0 ? group.scheduleDay || group.scheduleTime || "미정" : group.scheduleTime}
                <span className="ml-auto text-[10px] font-medium text-gray-400">{mode === "planner" ? "레이드" : "자율"}</span>
            </span>
            <strong className="block text-sm mt-1.5 break-keep wrap-anywhere">{group.groupName || group.raidName}</strong>
            {group.groupName && !group.groupName.includes(group.raidName) && <span className="block text-xs text-gray-400">{group.raidName}</span>}
            <ScheduleBadge group={group}/>
            <span className="mt-2 flex items-center gap-1 text-[11px] text-gray-400">
                <Users size={12}/>{group.slots.filter(Boolean).length}/{group.maxMembers}
                {own(entry) && <span className="ml-auto text-[#7f8aff] font-semibold">나</span>}
            </span>
            {absent.length > 0 && <span className="mt-1 block break-keep wrap-anywhere text-[11px] text-red-400">
                <strong>불참</strong> {absent.join(", ")}
            </span>}
            {unavailable.length > 0 && <span className="mt-1 block break-keep wrap-anywhere text-[11px] text-[var(--raid-master-text)]">
                <strong>불가</strong> {unavailable.join(", ")}
            </span>}
        </button>;
    }

    const actions = { busy, error, week, close, save };
    const finalMorning = calendarMidnight(week, days.length);
    const byDate: Entry[][] = Array.from({ length: days.length + 1 }, () => []);
    const unscheduled: Entry[] = [];
    for (const entry of visible) {
        const date = calendarDay(startSlot(entry.group));
        if (date < 0) unscheduled.push(entry);
        else byDate[date].push(entry);
    }
    const splitWednesday = byDate[days.length].length > 0 || now >= finalMorning;

    function dateSection(index: number) {
        const start = calendarMidnight(week, index);
        const today = now >= start && now < calendarMidnight(week, index + 1);
        const list = byDate[index];
        return <div className={"flex lg:flex-col grow min-w-0 border-t first:border-t-0 border-[var(--overlay-ink)]/10 " +
            (today ? "bg-[#5B69FF]/5" : "")}>
            <div className="w-16 lg:w-auto shrink-0 flex flex-col lg:flex-row items-center justify-center gap-1 py-3 lg:border-b border-[var(--overlay-ink)]/5">
                <span className={"rounded-md px-2 py-0.5 text-xs font-bold " + (today ? "bg-[#5B69FF] text-white" : "text-gray-300")}>{days[index % days.length]}</span>
                <span className="text-xs text-gray-400">{dateLabel(start)}</span>
            </div>
            {list.length ? (
                <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 content-start items-start gap-2 p-2">
                    {list.map(card)}
                </div>
            ) : (
                <span className="flex flex-1 items-center justify-center py-4 text-xs text-gray-500">일정 없음</span>
            )}
        </div>;
    }

    return <div className="w-full min-w-0 space-y-4 px-4 sm:px-0 text-white">
        <section className="rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)]">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex gap-2 items-center">
                    <CalendarDays size={18} className="text-[#7f8aff]"/>
                    <h3 className="font-bold">{dateLabel(week)} ~ {dateLabel(finalMorning)}</h3>
                    <span className="text-[11px] text-gray-400">수요일 06시 초기화 · KST</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className={segments}>
                        <button className={segment(!mine)} onClick={() => setMine(false)}>전체</button>
                        <button className={segment(mine)} onClick={() => setMine(true)}>내 일정</button>
                    </div>
                    <button onClick={() => setPopup("hours")} className={primary + " flex items-center gap-1.5"}>
                        <Clock3 size={14}/>내 가능 시간
                    </button>
                </div>
            </div>
            {error && !popup && <button onClick={refresh} className="px-4 pb-3 text-xs text-red-400">{error} 다시 시도</button>}
            <div className="grid lg:grid-cols-7">
                {days.map((day, index) => (
                    <div key={day} {...dropZone(index)} className={"flex flex-col min-w-0 border-t lg:border-l lg:first:border-l-0 border-[var(--overlay-ink)]/10 lg:min-h-64 " +
                        (hover === index ? "bg-[#5B69FF]/15" : "")}>
                        {dateSection(index)}
                        {index === 0 && splitWednesday && dateSection(days.length)}
                    </div>
                ))}
            </div>
        </section>
        <section {...dropZone(-1)} className={"rounded-xl border p-4 bg-[var(--surface-16181d)] " +
            (hover === -1 ? "border-[#5B69FF]" : "border-[var(--overlay-ink)]/10")}>
            <h3 className="font-bold text-sm">시간 미정 <span className="ml-1 text-xs text-gray-400">{unscheduled.length}</span></h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7 gap-2 mt-3">
                {unscheduled.map(card)}
                {!visible.length && <span className="col-span-full text-xs text-gray-400">{mine ? "참여 중인 그룹이 없어요." : "그룹을 만들면 여기에 표시돼요."}</span>}
            </div>
        </section>
        {popup === "hours" && <AvailabilityDialog {...actions} plan={plans[userId] ?? {}}/>}
        {selected && popup && popup !== "hours" && <ScheduleGroupDialog {...actions} entry={selected} entries={entries}
            initial={popup.initial} userId={userId} plans={plans} now={now}/>}
    </div>;
}
