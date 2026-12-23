export type RewardItem = { name: string; icon: string; grade: string };
export type IslandItem = { name: string; image: string; times: string[]; isGoldIsland: boolean; rewardItems: RewardItem[] };
export type CalendarSchedule = {
    targetDate: string;
    islands: IslandItem[];
    hasFieldBoss: boolean;
    hasChaosGate: boolean;
    adventureIslandTimes?: string[];
    dynamicPortalTimes?: string[];
    worldBossTimes?: string[];
    worldBossImage?: string;
    bossTimes: string[];
    gateTimes: string[];
    bossImage: string | null;
    gateImage: string | null;
};
export type CalendarContent = {
    CategoryName: string;
    ContentsName: string;
    ContentsIcon: string;
    StartTimes?: string[] | null;
    RewardItems?: { Items?: { Name: string; Icon: string; Grade: string }[] | null }[] | null;
};

type CalendarContentRules = {
    bossCategory: string;
    bossLabel: string;
    showChaosGate: boolean;
};

export const DYNAMIC_ISLANDS = [
    "고요한 안식의 섬", "기회의 섬", "라일라이 아일랜드", "메데이아", "몬테섬",
    "볼라르 섬", "블루홀 섬", "수라도", "스노우팡 아일랜드", "우거진 갈대의 섬",
    "잔혹한 장난감 성", "죽음의 협곡", "쿵덕쿵 아일랜드", "포르페", "하모니 섬", "환영 나비 섬",
];
const dynamicNames = new Set([...DYNAMIC_ISLANDS, "볼라르", "블루홀"].map(s => s.replace(/\s/g, "")));

export const PART_TWO_DATE = "2026-12-23";
export const ADVENTURE_ISLANDS = ["니헬타로프의 그늘", "아누스의 보물섬", "트라이얼 아일랜드", "트위스터 섬"];

export function regularAdventureIslandTimes(date: string) {
    if (date < PART_TWO_DATE) return [];
    // 06:30부터 다음 날 05:30까지. 06:00은 초기화 시간.
    return Array.from({ length: 47 }, (_, i) => {
        const slot = 13 + i;
        return String(Math.floor(slot / 2) % 24).padStart(2, "0") + (slot % 2 ? ":30" : ":00");
    });
}

export function regularDynamicPortalTimes(date: string) {
    return date < PART_TWO_DATE ? [] : ["06:00", ...regularAdventureIslandTimes(date)];
}

export function regularWorldBossTimes(date: string) {
    if (date < PART_TWO_DATE || ![0, 2, 5].includes(new Date(date + "T00:00:00Z").getUTCDay())) return [];
    return Array.from({length: 16}, (_, i) => String((11 + i) % 24).padStart(2,"0") + ":00");
}
export const calendarContentRules: CalendarContentRules = {
    bossCategory: "필드보스",
    bossLabel: "필드 보스",
    showChaosGate: false,
};

export function getGameDateString(now: Date) {
    // Korean game days reset at 06:00 KST, regardless of the browser/server zone.
    return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function gameTimeMinutes(time: string) {
    const [hours, minutes] = time.split(":").map(Number);
    return (hours < 6 ? hours + 24 : hours) * 60 + minutes;
}

export function sortGameTimes(times: string[]) {
    return [...new Set(times)].sort((a, b) => gameTimeMinutes(a) - gameTimeMinutes(b));
}

export function isCalendarDate(date: string) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export function buildCalendarSchedule(
    data: CalendarContent[],
    date: string,
    rules = date < PART_TWO_DATE ? { ...calendarContentRules, showChaosGate: true } : calendarContentRules,
): CalendarSchedule {
    const nextDate = new Date(`${date}T00:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const start = `${date}T06:00:00`;
    const end = `${nextDate.toISOString().slice(0, 10)}T06:00:00`;
    const result: CalendarSchedule = { targetDate: date, islands: [], hasFieldBoss: false, hasChaosGate: false, bossTimes: [], gateTimes: [], bossImage: null, gateImage: null };
    const islands = new Map<string, IslandItem>();
    for (const content of data) {
        const times = sortGameTimes((content.StartTimes ?? [])
            .filter(time => time >= start && time < end)
            .map(time => {
                let [hours, minutes] = time.slice(11, 16).split(":").map(Number);
                // Preserve the existing spawn-time display adjustment.
                if (minutes >= 40 && !content.CategoryName.replace(/\s/g, "").includes("월드보스")) { hours++; minutes = 0; }
                return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
            }));
        if (!times.length) continue;
        const category = content.CategoryName.replace(/\s/g, "");
        if (category === "월드보스") {
            result.worldBossTimes = sortGameTimes([...(result.worldBossTimes ?? []), ...times]);
            result.worldBossImage ||= content.ContentsIcon;
        } else if (category === rules.bossCategory.replace(/\s/g, "")) {
            result.bossTimes.push(...times);
            result.bossImage ||= content.ContentsIcon;
        } else if (rules.showChaosGate && content.CategoryName === "카오스게이트") {
            result.gateTimes.push(...times);
            result.gateImage ||= content.ContentsIcon;
        } else if (category === "모험섬") {
            if (date >= PART_TWO_DATE && dynamicNames.has(content.ContentsName.replace(/\s/g, ""))) continue;
            const existing = islands.get(content.ContentsName);
            const rewards = (content.RewardItems ?? []).flatMap(group => group.Items ?? []);
            const rewardItems = [...new Map([
                ...(existing?.rewardItems ?? []),
                ...rewards.map(item => ({ name: item.Name, icon: item.Icon, grade: item.Grade })),
            ].map(item => [`${item.name}-${item.icon}`, item])).values()];
            islands.set(content.ContentsName, {
                name: content.ContentsName, image: content.ContentsIcon,
                times: sortGameTimes([...(existing?.times ?? []), ...times]),
                rewardItems,
                isGoldIsland: rewardItems.some(item => item.name.includes("골드")),
            });
        }
    }
    result.islands = [...islands.values()].sort((a, b) => gameTimeMinutes(a.times[0]) - gameTimeMinutes(b.times[0]));
    result.bossTimes = sortGameTimes(result.bossTimes);
    result.gateTimes = sortGameTimes(result.gateTimes);
    // Use the official dates directly; fixed weekday rules can hide special schedules.
    result.hasFieldBoss = result.bossTimes.length > 0;
    result.hasChaosGate = result.gateTimes.length > 0;
    return result;
}

export async function fetchCalendarDate(date: string, signal: AbortSignal): Promise<CalendarSchedule> {
    for (let attempt = 0; ; attempt++) {
        try {
            signal.throwIfAborted();
            const response = await fetch(`/api/lostark/calendar?date=${encodeURIComponent(date)}`, { signal, cache: "no-store" });
            if (!response.ok) {
                if (attempt === 0 && (response.status === 429 || response.status >= 500)) continue;
                throw new Error("일정을 불러오지 못했습니다.");
            }
            const data: CalendarSchedule = await response.json();
            signal.throwIfAborted();
            if (data.targetDate !== date || !Array.isArray(data.islands) || !Array.isArray(data.bossTimes) || !Array.isArray(data.gateTimes)) throw new Error("잘못된 일정 응답입니다.");
            return data;
        } catch (error) {
            if (signal.aborted || attempt > 0) throw error;
        }
    }
}
