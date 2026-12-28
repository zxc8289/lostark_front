import type { Db } from "mongodb";
import { normalizeRaidGroups } from "@/app/lib/tasks/raid-gates";
import { plannerStats, validatePlanner, type PlannerCharacter, type PlannerGroup } from "@/app/lib/tasks/planner";

export async function checkPlannerSave(db: Db, partyId: number, userId: string, groups: PlannerGroup[], temporary: boolean,
    snapshot?: Record<string, unknown>) {
    const members = await db.collection("party_members").find({ party_id: partyId }, { projection: { user_id: 1 } }).toArray();
    const owners = members.map(m => m.user_id);
    if (!owners.includes(userId)) return { status: 403, message: "파티 멤버만 편성을 저장할 수 있습니다." };
    const row = await db.collection("parties").findOne({ id: partyId }, { projection: { planner_data: 1, temp_planner_data: 1 } });
    if (!row) return { status: 404, message: "파티를 찾지 못했습니다." };
    const fixed = normalizeRaidGroups<PlannerGroup>(row.planner_data ?? []);
    const temp = normalizeRaidGroups<PlannerGroup>(row.temp_planner_data ?? []).filter(g => !g.expiresAt || g.expiresAt > Date.now());
    const [previous, other] = temporary ? [temp, fixed] : [fixed, temp];
    const issue = validatePlanner(groups, previous, other);
    if (issue) return { status: 400, message: issue };
    for (const group of groups) {
        const saved = previous.find(g => g.id === group.id);
        if (saved && saved.scheduleVersion !== group.scheduleVersion) {
            return { status: 409, message: "스케줄이 변경됐습니다. 그룹 탭을 다시 열어 최신 일정을 확인해주세요." };
        }
    }
    if (snapshot) {
        snapshot.planner_data = row.planner_data ?? null;
        snapshot.temp_planner_data = row.temp_planner_data ?? null;
    }

    // Use server-side rosters even if the browser sends a stale profile.
    const chars = groups.flatMap(g => g.slots).filter((c): c is PlannerCharacter => !!c);
    const guestNames = [...new Set(chars.flatMap(c => c.isGuest && typeof c.ownerName === "string" ? [c.ownerName] : []))];
    const [states, guests] = await Promise.all([
        db.collection("raid_task_state").find({ user_id: { $in: owners } }, { projection: { user_id: 1, state_json: 1 } }).toArray(),
        db.collection("characters").find({ name: { $in: guestNames } }, { projection: { name: 1, "data.roster": 1, plannerRoster: 1 } }).toArray(),
    ]);
    const profiles = new Map<string, Map<string, ReturnType<typeof plannerStats>>>();
    for (const state of states) {
        const data = JSON.parse(state.state_json || "{}");
        const accounts = data.accounts ?? [];
        const id = data.activeAccountByParty?.[String(partyId)] || data.activeAccountId;
        const selected = accounts.find((a: {id: string}) => a.id === id)
            ?? accounts.find((a: {isSelected?: boolean}) => a.isSelected)
            ?? accounts.find((a: {isPrimary?: boolean}) => a.isPrimary) ?? accounts[0];
        const roster: PlannerCharacter[] = id === "ALL" && accounts.length
            ? accounts.flatMap((a: {summary?: {roster?: PlannerCharacter[]}}) => a.summary?.roster ?? [])
            : selected?.summary?.roster ?? data.summary?.roster ?? [];
        profiles.set(state.user_id, new Map(roster.map(c => [c.name, plannerStats(c, data.prefsByChar?.[c.name]?.manualCombatPower)])));
    }
    for (const c of chars) {
        const cache = c.isGuest ? guests.find(g => g.name === c.ownerName) : undefined;
        const guest = (cache?.plannerRoster ?? cache?.data?.roster)?.find((v: PlannerCharacter) => v.name === c.name);
        const stats = c.isGuest ? guest && plannerStats(guest) : profiles.get(c.ownerId)?.get(c.name);
        if (stats) Object.assign(c, stats);
        else {
            // Keep previous members and schedules when a profile is unavailable, never add an unverified slot.
            const group = groups.find(g => g.slots.includes(c))!;
            const old = previous.find(g => g.id === group.id && g.raidName === group.raidName
                && g.difficulty === group.difficulty && JSON.stringify(g.gateDifficulties ?? {}) === JSON.stringify(group.gateDifficulties ?? {}))
                ?.slots.find(s => s?.ownerId === c.ownerId && s.name === c.name && !!s.isGuest === !!c.isGuest);
            if (!old) return { status: 400, message: c.name + " 캐릭터 정보를 갱신한 뒤 다시 편성해주세요." };
            Object.assign(c, plannerStats(old));
        }
    }
    const error = validatePlanner(groups, previous, other);
    return error ? { status: 400, message: error } : null;
}
