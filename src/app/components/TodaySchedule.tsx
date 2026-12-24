"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, Compass, Waves, Swords } from "lucide-react";
import { ADVENTURE_ISLANDS, DYNAMIC_ISLANDS, PART_TWO_DATE, regularAdventureIslandTimes, regularDynamicPortalTimes, regularWorldBossTimes, fetchCalendarDate, getGameDateString, gameTimeMinutes, type CalendarSchedule } from "../lib/calendar";


export default function TodaySchedule() {
    const [weekDays, setWeekDays] = useState<{ day: string; dateStr: string; displayDate: string }[]>([]);
    const [selectedDate, setSelectedDate] = useState<string>("");

    const [schedule, setSchedule] = useState<CalendarSchedule | null>(null);
    const [loading, setLoading] = useState(true);
    const [errorDate, setErrorDate] = useState("");
    const [retry, setRetry] = useState(0);
    const [nowTime, setNowTime] = useState(new Date());
    const error = errorDate === selectedDate && !!selectedDate;
    const pending = !error && (loading || schedule?.targetDate !== selectedDate);
    const current = !pending && !error && schedule?.targetDate === selectedDate ? schedule : null;
    const gameToday = getGameDateString(nowTime);
    const previousToday = useRef(gameToday);
    const scheduleRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const closeOutside = (event: PointerEvent) => {
            const card = scheduleRef.current?.querySelector<HTMLDetailsElement>("details[open]");
            if (card && event.target instanceof Node && !card.contains(event.target)) card.open = false;
        };
        document.addEventListener("pointerdown", closeOutside);
        return () => document.removeEventListener("pointerdown", closeOutside);
    }, []);

    const isToday = (targetDateStr: string) => {
        return targetDateStr === getGameDateString(nowTime);
    };

    const isPastDate = (targetDateStr: string) => {
        return targetDateStr < getGameDateString(nowTime);
    };

    useEffect(() => {
        const days = ["일", "월", "화", "수", "목", "금", "토"];
        const weekData: typeof weekDays = [];
        for (let i = -3; i <= 3; i++) {
            const date = new Date(`${gameToday}T12:00:00Z`);
            date.setUTCDate(date.getUTCDate() + i);
            weekData.push({ day: days[date.getUTCDay()], dateStr: date.toISOString().slice(0, 10), displayDate: String(date.getUTCDate()) });
        }
        setWeekDays(weekData);
        const previous = previousToday.current;
        previousToday.current = gameToday;
        setSelectedDate(current => current === previous || !weekData.some(day => day.dateStr === current) ? gameToday : current);
    }, [gameToday]);

    useEffect(() => {
        if (!selectedDate) return;
        const controller = new AbortController();
        setLoading(true);
        setErrorDate("");
        void fetchCalendarDate(selectedDate, controller.signal).then(data => {
            if (!controller.signal.aborted) setSchedule(data);
        }).catch(() => {
            if (!controller.signal.aborted) setErrorDate(selectedDate);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [selectedDate, retry]);

    useEffect(() => {
        const timer = setInterval(() => setNowTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    const getNextTime = (times: string[]) => {
        if (!times || times.length === 0) return null;
        if (isPastDate(selectedDate)) return "END";

        // 미래 날짜일 경우 무조건 첫 번째 스케줄 반환 (API에서 이미 시간순 정렬해줌)
        if (!isToday(selectedDate)) return times[0];

        const kst = new Date(nowTime.getTime() + 9 * 60 * 60 * 1000);
        const currentTotalMin = gameTimeMinutes(`${kst.getUTCHours()}:${kst.getUTCMinutes()}`);
        const next = times.find(t => {
            const [h, m] = t.split(":").map(Number);
            return gameTimeMinutes(`${h}:${m}`) > currentTotalMin;
        });

        return next || "END";
    };

    const getTimeLeftStr = (targetTimeStr: string | null) => {
        if (!isToday(selectedDate) || !targetTimeStr || targetTimeStr === "END" || targetTimeStr === "종료") return "";

        const dayStart = new Date(`${selectedDate}T06:00:00+09:00`);
        const targetDate = new Date(dayStart.getTime() + (gameTimeMinutes(targetTimeStr) - 360) * 60000);

        const diff = targetDate.getTime() - nowTime.getTime();
        if (diff < 0) return "";

        const totalSec = Math.floor(diff / 1000);
        const hh = String(Math.floor(totalSec / 3600)).padStart(2, "0");
        const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
        const ss = String(totalSec % 60).padStart(2, "0");

        return `${hh}:${mm}:${ss}`;
    };

    const getDisplayTime = (times: string[], nextTime: string | null) => {
        if (!times || times.length === 0) return "일정 없음";
        if (isPastDate(selectedDate)) return "종료";
        if (!isToday(selectedDate)) return times[0];
        if (nextTime === "END") return "종료";
        return nextTime;
    };

    const world = current?.worldBossTimes ?? regularWorldBossTimes(selectedDate);
    const cards = [
        {
            title: "월드 보스", icon: Swords, times: world, color: "#F39A86", tint: "#D95846",
            subtitle: "화·금·일 11:00 ~ 다음 날 02:00", detail: "매시 정각 · 계정당 주 1회 입장",
            hint: "등장", names: [],
        },
        {
            title: "모험 섬", icon: Compass, times: current?.adventureIslandTimes ?? regularAdventureIslandTimes(selectedDate),
            color: "#73DCC3", tint: "#14B897", subtitle: "매일 06:30 ~ 다음 날 05:30",
            detail: "30분 간격 · 계정당 하루 1회 보상. 오늘의 섬은 게임에서 확인하세요.",
            hint: "입장", names: ADVENTURE_ISLANDS,
        },
        {
            title: "다이나믹 섬", icon: Waves, times: current?.dynamicPortalTimes ?? regularDynamicPortalTimes(selectedDate),
            color: "#A7B4FF", tint: "#6275FF", subtitle: "상시 입장 · 매시 정각과 30분",
            detail: "16개 섬의 협동 퀘스트 포털이 열리는 시간입니다.",
            hint: "포털", names: DYNAMIC_ISLANDS,
        },
    ];

    return (
        <div className="flex w-full flex-col gap-4">
            <div className="flex flex-col justify-between gap-4 border-b border-[var(--overlay-ink)]/5 pb-4 md:flex-row md:items-center">
                <div className="flex items-center gap-2.5">
                    <CalendarDays size={19} className="text-[#8994ff]" />
                    <h2 className="text-base font-bold text-white">게임 일정</h2>
                    <span className="text-xs text-gray-400">{selectedDate.slice(5).replace("-", ".")} · KST</span>
                    {selectedDate !== gameToday && <button type="button" onClick={() => setSelectedDate(gameToday)}
                        className="rounded-md bg-[#5B69FF]/15 px-2 py-1 text-xs font-bold text-[#99A5FF]">오늘</button>}
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-3 md:w-[390px]">
                    {weekDays.map(day => {
                        const active = selectedDate === day.dateStr;
                        return <button type="button" key={day.dateStr} aria-pressed={active} aria-label={day.dateStr + " " + day.day + "요일"}
                            onClick={() => setSelectedDate(day.dateStr)}
                            className="flex min-w-0 flex-col items-center gap-1">
                            <span className={`text-xs font-medium ${active ? "text-[#99A5FF]" : "text-gray-400"}`}>{day.day}</span>
                            <span className={`grid h-9 w-full place-items-center rounded-lg border text-sm font-bold transition-colors ${active
                                ? "border-[#6674ff] bg-[#5B69FF] text-white"
                                : "border-[var(--overlay-ink)]/10 bg-[var(--surface-15171c)] text-gray-300 hover:border-[#7680f2]"}`}>{day.displayDate}</span>
                        </button>;
                    })}
                </div>
            </div>
            {pending ? <div className="h-28 animate-pulse rounded-xl bg-[var(--overlay-ink)]/5" /> : selectedDate < PART_TWO_DATE
                ? <p className="py-6 text-center text-sm text-gray-400">12월 23일부터 정규 일정을 제공합니다.</p>
                : <div ref={scheduleRef} className="grid items-start gap-3 md:grid-cols-3"
                    onKeyDown={event => {
                        if (event.key !== "Escape") return;
                        const card = event.currentTarget.querySelector<HTMLDetailsElement>("details[open]");
                        if (card) card.open = false;
                    }}>
                    {cards.map(({ title, times, icon: Icon, color, tint, subtitle, hint, names, detail }) => {
                        const next = getNextTime(times);
                        const remaining = getTimeLeftStr(next);
                        return <details key={title} name="game-schedule"
                            className="group relative rounded-xl open:z-30 open:rounded-b-none border border-[var(--overlay-ink)]/10 bg-[var(--surface-1a1d24)] transition-colors hover:border-[var(--overlay-ink)]/25 open:border-[var(--overlay-ink)]/25">
                            <summary className="relative cursor-pointer list-none overflow-hidden rounded-[inherit] p-4 [&::-webkit-details-marker]:hidden"
                                style={{ background: `radial-gradient(ellipse at 95% 85%, ${tint}29, transparent 72%)` }}>
                                <Icon aria-hidden size={106} strokeWidth={1.1} color={tint}
                                    className="pointer-events-none absolute -bottom-5 -right-2 -rotate-12 opacity-[0.14] transition-transform group-open:scale-110" />
                                <span className="relative flex items-center gap-2.5">
                                    <span className="grid h-9 w-9 place-items-center rounded-xl border" style={{backgroundColor:tint+"20", borderColor:tint+"40"}}>
                                        <Icon size={19} color={color} aria-hidden />
                                    </span>
                                    <span className="text-sm font-bold text-white sm:text-base">{title}</span>
                                    <ChevronDown size={16} aria-hidden className="ml-auto text-gray-400 transition-transform group-open:rotate-180" />
                                </span>
                                <span className="relative mt-4 flex items-baseline gap-2 text-sm font-bold tabular-nums">
                                    {next && next !== "END" && <span className="text-xs text-gray-400">{isToday(selectedDate) ? "다음" : "첫"} {hint}</span>}
                                    <span className="text-xl tracking-tight" style={{color: remaining || next && next !== "END" ? color : undefined}}>
                                        {getDisplayTime(times, next)}
                                    </span>
                                    {remaining && <span className="text-xs font-medium text-gray-300">{remaining} 후</span>}
                                </span>
                                <span className="relative mt-1 block text-xs text-gray-400">{subtitle}</span>
                            </summary>
                            <div className="absolute -inset-x-px top-full max-h-[min(60dvh,28rem)] space-y-3 overflow-y-auto rounded-b-xl border border-[var(--overlay-ink)]/25 border-t-[var(--overlay-ink)]/5 bg-[var(--surface-1a1d24)] p-4 text-xs leading-relaxed text-gray-400 shadow-xl">
                                <p>{detail}</p>
                                {names.length > 0 && <p className="break-keep text-gray-300">{names.join(" · ")}</p>}
                                {times.length > 0 && <div className="grid grid-cols-4 gap-1.5 tabular-nums sm:grid-cols-6 md:grid-cols-4 lg:grid-cols-6">
                                    {times.map(time => <span key={time} style={time === next ? { color, backgroundColor:tint+"20" } : undefined}
                                        className="rounded bg-[var(--overlay-ink)]/5 py-1 text-center">{time}</span>)}
                                </div>}
                            </div>
                        </details>;
                    })}
                </div>}
            {error && <button type="button" className="text-xs text-gray-400" onClick={() => setRetry(n => n+1)}>정규 시간표 표시 중 · 다시 조회</button>}
        </div>
    );
}
