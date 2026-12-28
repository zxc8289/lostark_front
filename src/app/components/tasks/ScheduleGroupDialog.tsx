"use client";

import { useMemo, useState } from "react";
import { Clock3 } from "lucide-react";
import {
    availableSlots, dateLabel, days, durations, eventKey, halfHour, recommendations,
    replyFor, scheduleMembers, startSlot, times, when, type Entry, type Plans, type Timing,
} from "@/app/lib/tasks/party-schedule";
import { getGateDifficulty, getSelectionLabel, type RaidDifficultySelection } from "@/app/lib/tasks/raid-gates";
import { difficultyTone, masterStyle } from "@/app/lib/tasks/raid-display";
import { ScheduleDialog, primary, secondary, segment, segments, type DialogActions } from "./ScheduleDialog";
import ScheduleSelect from "./ScheduleSelect";

const badges = {
    하드: "bg-[#FF5252]/10 text-[#FF5252]",
    노말: "bg-[#5B69FF]/10 text-[#5B69FF]",
    마스터: masterStyle.badge,
    나메: "bg-[#6D28D9]/20 text-[#D6BCFA]",
    싱글: "bg-gray-500/10 text-gray-400",
};

export function ScheduleBadge({ group }: Pick<Entry, "group">) {
    const selection = group as RaidDifficultySelection;
    const tone = difficultyTone(getGateDifficulty(selection, 1));
    return <span className={"inline-block max-w-full rounded px-1.5 py-0.5 text-[10px] font-bold break-keep " + badges[tone]}>
        {getSelectionLabel(group.raidName, selection, "planner")}
    </span>;
}

type Props = DialogActions & {
    entry: Entry; entries: Entry[]; initial: Timing; plans: Plans; userId: string; now: number;
};
export default function ScheduleGroupDialog({ entry, entries, initial, plans, userId, now, ...actions }: Props) {
    const [timing, setTiming] = useState(initial);
    const { week, save, busy } = actions;
    const { group, mode } = entry;
    const candidate = { ...entry, group: { ...group, ...timing } };
    const slot = startSlot(candidate.group);
    const members = scheduleMembers(candidate, entries, plans, week);
    const ids = members.map(m => m.id);
    const availableCount = members.filter(m => m.status === "참석" || m.status === "가능").length;
    const expected = eventKey(entry);
    const changed = expected !== eventKey(candidate);
    const complete = slot >= 0 || (!timing.scheduleDay && !timing.scheduleTime);
    const length = timing.scheduleDuration;
    const suggested = useMemo(() => recommendations({
        ...entry, group: { ...entry.group, scheduleDuration: length },
    }, entries, plans, now), [entry, entries, plans, now, length]);
    const myReply = replyFor(plans[userId], week, entry);
    const active = group.slots.filter(Boolean);
    return <ScheduleDialog {...actions} title={group.groupName || group.raidName} footer={<>
        <button className={secondary + " mr-auto"} disabled={busy || (!timing.scheduleDay && !timing.scheduleTime)}
            onClick={() => setTiming({ ...timing, scheduleDay: "", scheduleTime: "" })}>시간 해제</button>
        <button className={secondary} disabled={busy} onClick={actions.close}>닫기</button>
        <button className={primary} disabled={busy || !changed || !complete}
            onClick={() => save({ kind: "move", mode, id: group.id, timing, expected })}>일정 저장</button>
    </>}>
        <div className="flex items-center gap-2 text-xs">
            {group.groupName && group.groupName !== group.raidName && <strong>{group.raidName}</strong>}<ScheduleBadge group={group}/>
            <span className="ml-auto text-gray-400">{mode === "planner" ? "레이드" : "자율편성"} 그룹</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs text-gray-400">
            <ScheduleSelect label="요일" values={["", ...days]} value={timing.scheduleDay}
                format={day => day ? day + "요일" : "미정"} onChange={scheduleDay => setTiming({ ...timing, scheduleDay })}/>
            <ScheduleSelect label="시작 시간" values={["", ...times]} value={timing.scheduleTime}
                format={time => time || "미정"} onChange={scheduleTime => setTiming({ ...timing, scheduleTime })}/>
            <ScheduleSelect label="소요 시간" values={durations.map(String)} value={String(length)}
                format={n => n + "분"} onChange={value => setTiming({ ...timing, scheduleDuration: Number(value) })}/>
        </div>
        {ids.length > 0 && <section>
            <h4 className="flex items-center gap-1.5 text-xs font-bold mb-2"><Clock3 size={14} className="text-[#7f8aff]"/>이번 주 추천 시간</h4>
            <div className="grid grid-cols-2 gap-2">
                {suggested.map(({slot: start, count}) => {
                    const choice = when(start);
                    return <button key={start} className={"flex items-center justify-between rounded-lg border p-2.5 text-xs font-bold " +
                        (slot === start ? "border-[#5B69FF] bg-[#5B69FF]/15" : "border-[var(--overlay-ink)]/10 hover:border-[#5B69FF]/60")}
                        onClick={() => setTiming({ ...timing, ...choice })}>
                        <span className="text-left">
                            <span className="block text-[11px] font-medium text-gray-400">{dateLabel(week + start * halfHour)} ({choice.scheduleDay})</span>
                            {choice.scheduleTime}
                        </span>
                        <span className={count === ids.length ? "text-emerald-500" : "text-gray-400"}>{count}/{ids.length}명</span>
                    </button>;
                })}
            </div>
            {!suggested.length && <p className="text-xs text-gray-400">{ids.some(id => availableSlots(plans[id], week))
                ? "이번 주 남은 시간 중 추천할 일정이 없어요." : "파티원이 가능 시간을 입력하면 추천 시간이 표시돼요."}</p>}
        </section>}
        <section className="border-t border-[var(--overlay-ink)]/10 pt-3">
            <div className="flex justify-between items-center mb-2">
                <strong className="text-xs">참여 인원 {active.length}/{group.maxMembers}</strong>
                {slot >= 0 && <span className="text-xs text-gray-400">{dateLabel(week + slot * halfHour)} ({timing.scheduleDay}) {timing.scheduleTime}
                    {ids.length > 0 && " · " + availableCount + "/" + ids.length + "명 가능"}</span>}
            </div>
            {active.length === 0 && <p className="text-xs text-gray-400">편성된 캐릭터가 없습니다.</p>}
            {group.slots.map((c, i) => {
                if (!c) return null;
                const status = c.isGuest ? "용병" : members.find(m => m.id === String(c.ownerId))?.status ?? "미입력";
                const color = status === "불참" ? "text-red-400"
                    : status === "불가" || status === "일정 중복" ? "text-[var(--raid-master-text)]"
                    : status === "가능" || status === "참석" ? "text-emerald-500" : "text-gray-400";
                return <div key={i} className="flex gap-2 items-center py-1.5 text-xs">
                    <span className="text-gray-500">{Math.floor(i/4)+1}팟</span>
                    <span className={"truncate font-semibold " + (c.ownerId === userId ? "text-[#7f8aff]" : "")}>{c.name}</span>
                    <span className="min-w-0 flex-1 truncate text-gray-400">{c.ownerName !== c.name && c.ownerName}</span>
                    <span className={"shrink-0 font-semibold " + color}>{status}</span>
                </div>;
            })}
        </section>
        {slot >= 0 && !changed && ids.includes(userId) && <div className="flex justify-between items-center">
            <strong className="text-xs">이번 주 참석 여부</strong>
            <div className={segments}>{(["참석","불참","미정"] as const).map(answer =>
                <button key={answer} className={segment(myReply === answer)} disabled={busy || myReply === answer}
                    onClick={() => save({ kind: "attendance", mode, id: group.id, expected, answer })}>{answer}</button>)}</div>
        </div>}
        {changed && slot >= 0 && <p className="text-xs text-gray-400">저장하면 그룹의 요일과 시간이 변경되고 참석 여부는 미정으로 바뀝니다.</p>}
    </ScheduleDialog>;
}
