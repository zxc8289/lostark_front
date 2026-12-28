import type { RaidGroup } from "@/app/components/tasks/RaidPlannerTab";

export const days = ["수", "목", "금", "토", "일", "월", "화"];
export const durations = [30, 60, 90, 120, 150, 180, 240];
export const halfHour = 30 * 60 * 1000;
export const weekSlots = 7 * 48;
export const times = Array.from({ length: 48 }, (_, i) =>
    String(Math.floor(i / 2)).padStart(2, "0") + (i % 2 ? ":30" : ":00"));
export type Mode = "planner" | "temp_planner";
export type Groups = Record<Mode, RaidGroup[]>;
export type Entry = { group: RaidGroup; mode: Mode };
export type Reply = "참석" | "불참" | "미정";
export type MemberPlan = {
    regular?: number[];
    override?: { week: number; slots: number[] };
    replies?: { week: number; key: string; answer: Reply }[];
};
export type Plans = Record<string, MemberPlan>;
export type ScheduleData = { groups: Groups; plans: Plans };
export type Timing = { scheduleDay: string; scheduleTime: string; scheduleDuration: number };
export type ScheduleChange =
    | { kind: "availability"; scope: "regular" | "week"; slots: number[] | null }
    | { kind: "attendance"; mode: Mode; id: string; expected: string; answer: Reply }
    | { kind: "move"; mode: Mode; id: string; expected: string; timing: Timing };

const epoch = Date.parse("2025-01-01T06:00:00+09:00");
export function weekStart(now: number) {
    const span = halfHour * weekSlots;
    return epoch + Math.floor((now - epoch) / span) * span;
}

export function dateLabel(at: number) {
    const d = new Date(at + 9 * 3600000);
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate();
}

// Keep persisted slot IDs relative to the weekly reset, even though calendar rows start at midnight.
const resetOffset = 12;
export function calendarSlot(day: number, row: number) {
    return (day * 48 + row + weekSlots - resetOffset) % weekSlots;
}

// The last six hours of the reset week fall on a second Wednesday.
export function calendarDay(slot: number) {
    return slot < 0 ? -1 : Math.floor((slot + resetOffset) / 48);
}

export function calendarMidnight(week: number, day: number) {
    return week + (day * 48 - resetOffset) * halfHour;
}

export function startSlot(group: Pick<RaidGroup, "scheduleDay" | "scheduleTime">) {
    const day = days.indexOf(group.scheduleDay ?? "");
    const time = times.indexOf(group.scheduleTime ?? "");
    return day < 0 || time < 0 ? -1 : calendarSlot(day, time);
}

export function when(slot: number) {
    return { scheduleDay: days[calendarDay(slot) % 7], scheduleTime: times[(slot + resetOffset) % 48] };
}

// Midnight as an exclusive end is 24:00, while the first selectable cell is 00:00.
export function availabilityRow(input: string, end = false) {
    const match = input.trim().match(/^(\d{1,2})(?::?(00|30))?$/);
    if (!match) return -1;
    const hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    if (hour > 24 || (hour === 24 && (!end || minute !== 0))) return -1;
    const row = hour * 2 + minute / 30;
    return end && row === 0 ? 48 : row;
}

export function setAvailabilityRange(selected: Set<number>, columns: number[], start: number, end: number, add: boolean) {
    const next = new Set(selected);
    for (const day of columns) {
        for (let row = start; row < (end < start ? end + 48 : end); row++) {
            const slot = calendarSlot(day, row);
            if (add) next.add(slot);
            else next.delete(slot);
        }
    }
    return next;
}

export function duration(group: RaidGroup) {
    return group.scheduleDuration && durations.includes(group.scheduleDuration) ? group.scheduleDuration : 60;
}

export function scheduleEntries(groups: Groups, now: number): Entry[] {
    return (["planner", "temp_planner"] as const).flatMap(mode => groups[mode]
        .filter(g => !g.expiresAt || g.expiresAt > now)
        .map(g => ({
            mode,
            group: mode === "temp_planner" && g.isPinned && g.resetAt && g.resetAt <= now
                ? { ...g, slots: g.slots.map(c => c?.isSlotPinned ? c : null) } : g,
        })));
}

export function owners(group: RaidGroup): string[] {
    return [...new Set<string>(group.slots.flatMap(c => c?.ownerId && !c.isGuest ? [String(c.ownerId)] : []))];
}

export function eventKey({ mode, group }: Entry) {
    return JSON.stringify([mode, group.id, group.raidName, group.scheduleDay || "", group.scheduleTime || "", duration(group), group.scheduleVersion]);
}

export function replyFor(plan: MemberPlan | undefined, week: number, entry: Entry): Reply {
    return plan?.replies?.find(r => r.week === week && r.key === eventKey(entry))?.answer ?? "미정";
}

export function availableSlots(plan: MemberPlan | undefined, week: number) {
    return plan?.override?.week === week ? plan.override.slots : plan?.regular;
}

export function changePlan(plan: MemberPlan, week: number, change: Exclude<ScheduleChange, {kind:"move"}>): MemberPlan {
    if (change.kind === "attendance") {
        const replies = (plan.replies ?? []).filter(r => r.week === week && r.key !== change.expected);
        if (change.answer !== "미정") replies.push({ week, key: change.expected, answer: change.answer });
        return { ...plan, replies };
    }
    if (change.scope === "regular") return { ...plan, regular: change.slots ?? undefined };
    return { ...plan, override: change.slots ? { week, slots: change.slots } : undefined };
}

export function conflicts(entry: Entry, entries: Entry[]) {
    const start = startSlot(entry.group);
    if (start < 0) return [];
    const ids = new Set(owners(entry.group));
    return entries.filter(other => {
        if (entry.mode === other.mode && entry.group.id === other.group.id) return false;
        const time = startSlot(other.group);
        if (time < 0) return false;
        // A recurring raid may cross midnight or the weekly reset.
        const gap = (time - start + weekSlots) % weekSlots;
        return (gap < duration(entry.group) / 30 || weekSlots - gap < duration(other.group) / 30)
            && owners(other.group).some(id => ids.has(id));
    });
}

export function scheduleMembers(entry: Entry, entries: Entry[], plans: Plans, week: number) {
    const { group } = entry;
    const start = startSlot(group);
    const busy = new Set<string>();
    for (const other of conflicts(entry, entries)) {
        for (const id of owners(other.group)) {
            if (replyFor(plans[id], week, other) !== "불참") busy.add(id);
        }
    }

    function status(id: string) {
        const slots = availableSlots(plans[id], week);
        if (start < 0) return slots ? "입력 완료" : "미입력";
        const reply = replyFor(plans[id], week, entry);
        if (reply === "불참") return "불참";
        if (busy.has(id)) return "일정 중복";
        if (reply === "참석") return "참석";
        if (!slots) return "미입력";
        for (let i = start; i < start + duration(group) / 30; i++) {
            if (!slots.includes(i % weekSlots)) return "불가";
        }
        return "가능";
    }

    return owners(group).map(id => {
        const character = group.slots.find(c => c && !c.isGuest && String(c.ownerId) === id);
        return { id, name: String(character.ownerName || character.name), status: status(id) };
    });
}

export function recommendations(entry: Entry, entries: Entry[], plans: Plans, now: number) {
    const week = weekStart(now);
    const calendars = owners(entry.group).map(id => availableSlots(plans[id], week))
        .filter((slots): slots is number[] => !!slots).map(slots => new Set(slots));
    const length = duration(entry.group) / 30;
    const candidates: { slot: number; count: number }[] = [];
    for (let slot = Math.ceil((now - week) / halfHour); slot + length <= weekSlots; slot++) {
        const count = calendars.filter(slots => {
            for (let i = 0; i < length; i++) if (!slots.has(slot + i)) return false;
            return true;
        }).length;
        if (!count || conflicts({ ...entry, group: { ...entry.group, ...when(slot) } }, entries).length) continue;
        candidates.push({ slot, count });
    }
    const result: typeof candidates = [];
    for (const candidate of candidates.sort((a, b) => b.count - a.count || a.slot - b.slot)) {
        if (result.every(r => Math.abs(r.slot - candidate.slot) >= length)) result.push(candidate);
        if (result.length === 4) break;
    }
    return result;
}
