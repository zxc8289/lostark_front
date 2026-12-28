import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getDb } from "@/db/client";
import {
    availableSlots, changePlan, days, durations, eventKey, owners, scheduleEntries,
    startSlot, times, weekSlots, weekStart, type Groups, type MemberPlan,
} from "@/app/lib/tasks/party-schedule";

type Context = { params: Promise<{ partyId: string }> };
const target = { mode: z.enum(["planner", "temp_planner"]), id: z.string().min(1), expected: z.string() };
const schema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("availability"), scope: z.enum(["regular", "week"]),
        slots: z.array(z.number().int().min(0).max(weekSlots - 1)).max(weekSlots).nullable(),
    }),
    z.object({ kind: z.literal("attendance"), ...target, answer: z.enum(["참석", "불참", "미정"]) }),
    z.object({
        kind: z.literal("move"), ...target,
        timing: z.object({
            scheduleDay: z.string(), scheduleTime: z.string(),
            scheduleDuration: z.number().refine(n => durations.includes(n)),
        }).refine(t => (!t.scheduleDay && !t.scheduleTime)
            || (days.includes(t.scheduleDay) && times.includes(t.scheduleTime))),
    }),
]);

function error(message: string, status: number) {
    return NextResponse.json({ message }, { status });
}

async function handle(request: Request, context: Context) {
    const session = await getServerSession(authOptions);
    const user = session?.user?.id;
    if (!user) return error("로그인이 필요합니다.", 401);
    const id = Number((await context.params).partyId);
    if (!Number.isSafeInteger(id) || id < 1) return error("잘못된 파티입니다.", 400);

    const db = await getDb();
    const members = db.collection("party_members");
    const records = await members.find({ party_id: id }, { projection: { user_id: 1, schedule: 1 } }).toArray();
    const me = records.find(m => m.user_id === user);
    if (!me) return error("파티원만 스케줄을 확인할 수 있습니다.", 403);
    const parties = db.collection("parties");
    const row = await parties.findOne({ id }, { projection: { planner_data: 1, temp_planner_data: 1 } });
    if (!row) return error("파티를 찾을 수 없습니다.", 404);

    const now = Date.now();
    const week = weekStart(now);
    const groups: Groups = { planner: row.planner_data ?? [], temp_planner: row.temp_planner_data ?? [] };
    const entries = scheduleEntries(groups, now);
    const stale = () => error("일정이 변경됐습니다. 최신 내용을 확인한 후 다시 시도해주세요.", 409);
    if (request.method === "PATCH") {
        const parsed = z.object({ week: z.number(), change: schema }).safeParse(await request.json().catch(() => null));
        if (!parsed.success) return error("입력한 일정을 확인해주세요.", 400);
        if (parsed.data.week !== week) return error("새 주가 시작됐습니다. 다시 열어주세요.", 409);
        const { change } = parsed.data;
        if (change.kind !== "availability") {
            const entry = entries.find(e => e.mode === change.mode && e.group.id === change.id);
            if (!entry || eventKey(entry) !== change.expected) return stale();
            if (change.kind === "move") {
                const field = change.mode === "planner" ? "planner_data" : "temp_planner_data";
                const index = groups[change.mode].findIndex(g => g.id === change.id);
                const updated = { ...groups[change.mode][index], ...change.timing, scheduleVersion: now };
                // Do not overwrite concurrent edits to the group or its roster.
                const result = await parties.updateOne({
                    _id: row._id, [field + "." + index]: groups[change.mode][index],
                }, { $set: { [field + "." + index]: updated } });
                if (!result.matchedCount) return stale();
                groups[change.mode][index] = updated;
            } else if (!owners(entry.group).includes(user) || startSlot(entry.group) < 0) {
                return error("배정된 일정에만 응답할 수 있습니다.", 403);
            }
        }
        if (change.kind !== "move") {
            const plan = changePlan(me.schedule ?? {}, week, change);
            if (!plan.override || plan.override.week !== week) delete plan.override;
            if (!plan.regular) delete plan.regular;
            const result = await members.updateOne(
                { _id: me._id, party_id: id, user_id: user, schedule: me.schedule ?? null },
                { $set: { schedule: plan } },
            );
            if (!result.matchedCount) return stale();
            me.schedule = plan;
        }
    }

    const plans = Object.fromEntries(records.map(m => {
        const plan: MemberPlan = m.schedule ?? {};
        const replies = plan.replies?.filter(r => r.week === week);
        return [m.user_id, m.user_id === user
            ? { regular: plan.regular, override: plan.override?.week === week ? plan.override : undefined, replies }
            : { regular: availableSlots(plan, week), replies }];
    }));
    return NextResponse.json({ groups, plans }, { headers: { "Cache-Control": "private, no-store" } });
}

export { handle as GET, handle as PATCH };
