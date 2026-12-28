import { raidInformation, isPartyDifficulty } from "@/server/data/raids";
import { getSelectedRaidGates, getSelectionEntryRequirements, hasMatchingGateDifficulties, meetsRaidEntryRequirements, type GateDifficulties, type RaidDifficultySelection } from "./raid-gates";
import type { CharacterTaskPrefs } from "./raid-prefs";

export type PlannerCharacter = {
    name: string;
    ownerId: string;
    ownerName?: string;
    className?: string;
    jobEngraving?: string;
    styleName?: string;
    synergy?: string;
    itemLevelNum?: number;
    itemLevel?: string;
    combatPower?: number | string;
    isGuest?: boolean;
};
export type Selection = { raidName: string; difficulty: string; gateDifficulties?: GateDifficulties };
export type PlannerGroup = Selection & {
    scheduleVersion?: number;
    expiresAt?: number;
    id: string; groupName: string; maxMembers: number;
    slots: (PlannerCharacter | null)[];
};
type RaidPref = CharacterTaskPrefs["raids"][string];

// Filter before sorting so companion and solo entry levels never rank a party.
export const plannerRaidEntries = Object.entries(raidInformation).map(([raidName, info]): [string, typeof info] => [
    raidName,
    {
        ...info,
        difficulty: Object.fromEntries(Object.entries(info.difficulty).filter(([key]) => isPartyDifficulty(raidName, key))),
    },
]).filter(([, info]) => Object.keys(info.difficulty).length > 0);

export function parseCP(value?: number | string) {
    const n = Number(String(value ?? "").replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

export function plannerStats(char: Pick<PlannerCharacter,"itemLevelNum"|"itemLevel"|"combatPower">, manual?: string) {
    return {
        itemLevelNum: parseCP(char.itemLevelNum) || parseCP(char.itemLevel),
        combatPower: String(parseCP(char.combatPower) || parseCP(manual)),
    };
}

export function getRaidMaxMembers(name: string) {
    return raidInformation[name]?.kind === "어비스" || name === "세르카" || name === "쿠크세이튼" ? 4 : 8;
}

export function validPartySelection({raidName, difficulty, gateDifficulties}: Selection) {
    if (!Object.hasOwn(raidInformation, raidName)) return false;
    const data = raidInformation[raidName].difficulty;
    const allowed = (key: string) => Object.hasOwn(data, key) && isPartyDifficulty(raidName, key);
    return allowed(difficulty) && Object.entries(gateDifficulties ?? {}).every(([gate, key]) =>
        !!key && allowed(key) && data[key]?.gates.some(g => String(g.index) === gate)
    );
}

export function canEnter(group: Selection, char: PlannerCharacter) {
    return validPartySelection(group) && meetsRaidEntryRequirements(
        getSelectionEntryRequirements(group.raidName, group as RaidDifficultySelection),
        plannerStats(char).itemLevelNum, char.combatPower
    );
}

export function matchesTask(group: Selection, pref?: RaidPref) {
    return !!pref?.enabled && validPartySelection(group) && validPartySelection({ ...pref, raidName: group.raidName })
        && hasMatchingGateDifficulties(group.raidName, group as RaidDifficultySelection, pref);
}

export function pendingTask(group: Selection, pref?: RaidPref) {
    return matchesTask(group, pref) && getSelectedRaidGates(group.raidName, group as RaidDifficultySelection)
        .some(g => !pref?.gates?.includes(g.index));
}

export function checkedTask(group: Selection, pref: RaidPref | undefined, gate: number, checked: boolean) {
    if (!pref || !matchesTask(group, pref)) return pref;
    const gates = getSelectedRaidGates(group.raidName, pref).map(g => g.index);
    if (!gates.includes(gate)) return pref;
    const previous = pref.gates ?? [];
    return { ...pref, gates: checked
        ? Array.from(new Set([...previous, ...gates.filter(g => g <= gate)]))
        : previous.filter(g => g < gate || !gates.includes(g)) };
}

export function groupWarning(group: PlannerGroup) {
    return validPartySelection(group) ? "" : "난이도 재설정 필요";
}

export function isAssigned(groups: PlannerGroup[], raidName: string, name: string, exceptId?: string) {
    return groups.some(g => g.id !== exceptId && g.raidName === raidName && g.slots.some(c => c?.name === name));
}

// Old parties remain editable. Only unchanged assignments can retain a retired difficulty or a missing profile.
export function validatePlanner(groups: PlannerGroup[], previous: PlannerGroup[] = [], other: PlannerGroup[] = []) {
    const ids = new Set<string>();
    const seen = new Set<string>();
    for (const group of groups) {
        if (!group?.id || typeof group.id !== "string" || ids.has(group.id) || typeof group.raidName !== "string"
            || typeof group.difficulty !== "string" || !Array.isArray(group.slots)
            || group.maxMembers !== group.slots.length) return "그룹 정보를 다시 확인해주세요.";
        ids.add(group.id);
        const old = previous.find(g => g.id === group.id);
        const same = old && old.raidName === group.raidName && old.difficulty === group.difficulty
            && JSON.stringify(old.gateDifficulties ?? {}) === JSON.stringify(group.gateDifficulties ?? {});
        if (!same && !validPartySelection(group)) return group.groupName + " · 난이도를 다시 선택해주세요.";
        if (group.maxMembers !== getRaidMaxMembers(group.raidName) && !(same && old.maxMembers === group.maxMembers))
            return group.groupName + " · 레이드 인원이 맞지 않습니다.";
        const owners = new Set<string>();
        for (const char of group.slots) {
            if (char === null) continue;
            if (!char?.name || !char.ownerId || typeof char.name !== "string" || typeof char.ownerId !== "string")
                return "캐릭터 정보를 다시 확인해주세요.";
            const kept = same && old.slots.some(c => c?.name === char.name && c.ownerId === char.ownerId && !!c.isGuest === !!char.isGuest);
            if (!kept && !canEnter(group, char)) return group.groupName + " · " + char.name + " 입장 조건 미달";
            const key = JSON.stringify([group.raidName, char.name]);
            if (owners.has(char.ownerId) || seen.has(key) || (!kept && isAssigned(other, group.raidName, char.name)))
                return group.groupName + " · " + char.name + " 중복 편성";
            owners.add(char.ownerId);
            seen.add(key);
        }
    }
    return "";
}

export function reassignSlots<T extends PlannerCharacter>(group: Selection, slots: (T | null)[], others: PlannerGroup[]) {
    const size = getRaidMaxMembers(group.raidName);
    const removed: T[] = [];
    const kept: (T | null)[] = Array(size).fill(null);
    slots.forEach((c, index) => {
        if (!c) return;
        if (!canEnter(group, c) || isAssigned(others, group.raidName, c.name)) {
            removed.push(c);
            return;
        }
        const seat = index < size ? index : kept.indexOf(null);
        if (seat === -1) removed.push(c);
        else kept[seat] = c;
    });
    return { kept, removed };
}
