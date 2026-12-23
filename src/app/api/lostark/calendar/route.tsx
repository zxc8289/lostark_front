import { NextResponse } from "next/server";
import { regularAdventureIslandTimes, regularDynamicPortalTimes, regularWorldBossTimes, getGameDateString, isCalendarDate, type CalendarSchedule } from "@/app/lib/calendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    const date = new URL(request.url).searchParams.get("date") ?? getGameDateString(new Date());
    if (!isCalendarDate(date)) return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    // Open API v11에서 캘린더가 제거되어 공식 정규 시간표만 제공한다.
    return NextResponse.json({
        targetDate: date, islands: [], adventureIslandTimes: regularAdventureIslandTimes(date),
        worldBossTimes: regularWorldBossTimes(date), dynamicPortalTimes: regularDynamicPortalTimes(date), hasFieldBoss: false, hasChaosGate: false,
        bossTimes: [], gateTimes: [], bossImage: null, gateImage: null,
    } satisfies CalendarSchedule);
}
