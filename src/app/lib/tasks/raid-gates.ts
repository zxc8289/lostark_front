import { isPartyDifficulty, raidDifficultyLabel, historicalRaids, raidInformation, type DifficultyKey } from "@/server/data/raids";

export type GateDifficulties = Partial<Record<number, DifficultyKey>>;
export type RaidDifficultySelection = {
    difficulty: DifficultyKey;
    gateDifficulties?: GateDifficulties;
    manualBoundGold?: Record<string, number>;
};

type RaidEntryRequirements = {
    // 2부의 level은 기존 레이드 정렬용으로만 남겨 둔다.
    level: number;
    entryCombatPower?: number;
};

export function raidEntryLabel({ level, entryCombatPower }: RaidEntryRequirements) {
    return entryCombatPower !== undefined
        ? `전투력 ${entryCombatPower.toLocaleString("ko-KR")}`
        : level > 0 ? `Lv. ${level}` : "";
}

export function meetsRaidEntryRequirements(
    requirements: RaidEntryRequirements,
    itemLevel: number,
    combatPower?: string | number,
) {
    // 12/30 이후 2부 엔드 콘텐츠는 입장 전투력만 검사한다. 1부는 기존 레벨 조건을 유지한다.
    if (requirements.entryCombatPower === undefined) {
        return Number.isFinite(itemLevel) && itemLevel >= requirements.level;
    }

    const power = Number(String(combatPower ?? "").replace(/,/g, ""));
    return Number.isFinite(power) && power >= requirements.entryCombatPower;
}

export function getGateDifficulty(selection: RaidDifficultySelection, gate: number): DifficultyKey {
    return selection.gateDifficulties?.[gate] ?? selection.difficulty;
}

export function getCommonGateDifficulty(raidName: string, selection: RaidDifficultySelection): DifficultyKey | null {
    const gates = getRaidGateIndices(raidName);
    if (!gates.length) return null;
    const first = getGateDifficulty(selection, gates[0]);
    return gates.every(gate => getGateDifficulty(selection, gate) === first) ? first : null;
}

// 첫 관문을 기본값으로 저장하고, 다른 관문은 실제 선택이 다를 때만 따로 저장한다.
export function withGateDifficulty<T extends RaidDifficultySelection>(
    raidName: string, selection: T, gate: number, key: DifficultyKey,
): Omit<T, "difficulty" | "gateDifficulties"> & RaidDifficultySelection {
    const indices = getRaidGateIndices(raidName);
    if (!indices.includes(gate)) return selection;
    const pick = (index: number) => index === gate ? key : getGateDifficulty(selection, index);
    const difficulty = pick(indices[0]);
    const gateDifficulties: GateDifficulties = {};
    for (const index of indices) {
        const selected = pick(index);
        if (selected !== difficulty) gateDifficulties[index] = selected;
    }
    return { ...selection, difficulty, gateDifficulties };
}

export function getRaidGateIndices(raidName: string): number[] {
    const info = raidInformation[raidName];
    if (!info) return [];
    return [...new Set(Object.values(info.difficulty).flatMap(diff => diff?.gates.map(gate => gate.index) ?? []))]
        .sort((a, b) => a - b);
}

function getStoredDifficulty(raidName: string, key: DifficultyKey) {
    const active = raidInformation[raidName]?.difficulty[key];
    if (active) return active;
    const old = historicalRaids[raidName]?.difficulty[key];
    if (!old) return undefined;
    return { ...old, pending: true, gold: 0, boundGold: 0,
        gates: old.gates.map(gate => ({ ...gate, gold: 0, boundGold: 0, bonusCost: 0, rewards: "", bonusRewards: "" })),
    };
}

export function getSelectedRaidGates(raidName: string, selection: RaidDifficultySelection) {
    const info = raidInformation[raidName];
    if (!info) return [];
    return getRaidGateIndices(raidName).flatMap(index => {
        const difficulty = getGateDifficulty(selection, index);
        const data = getStoredDifficulty(raidName, difficulty);
        const gate = data?.gates.find(candidate => candidate.index === index);
        if (!gate) return [];
        const amount = selection.manualBoundGold?.[difficulty + ":" + index];
        const manual = Number.isSafeInteger(amount) && amount! >= 0 && !data?.pending ? amount : undefined;
        return [{ ...gate, difficulty, pending: !!data?.pending,
            characterBoundGold: gate.characterBoundGold ?? manual }];

    });
}

export function getSelectionLevel(raidName: string, selection: RaidDifficultySelection): number {
    const info = raidInformation[raidName];
    if (!info) return 0;
    return Math.max(0, ...getSelectedRaidGates(raidName, selection).map(gate => getStoredDifficulty(raidName, gate.difficulty)?.level ?? 0));
}

export function getSelectionEntryRequirements(
    raidName: string,
    selection: RaidDifficultySelection,
): RaidEntryRequirements {
    const selectedDifficulties = getSelectedRaidGates(raidName, selection)
        .map((gate) => getStoredDifficulty(raidName, gate.difficulty));
    const combatPower = Math.max(0, ...selectedDifficulties.map((entry) => entry?.entryCombatPower ?? 0));
    return {
        level: Math.max(0, ...selectedDifficulties.map((entry) => entry?.level ?? 0)),
        entryCombatPower: combatPower > 0 ? combatPower : undefined,
    };
}

export function hasMatchingGateDifficulties(
    raidName: string,
    left: RaidDifficultySelection,
    right: RaidDifficultySelection,
): boolean {
    const leftGates = getSelectedRaidGates(raidName, left);
    const rightGates = getSelectedRaidGates(raidName, right);
    return leftGates.length > 0 && leftGates.length === rightGates.length
        && leftGates.every((gate, index) => gate.index === rightGates[index].index && gate.difficulty === rightGates[index].difficulty);
}

export function getSelectionSignature(raidName: string, selection: RaidDifficultySelection): string {
    return getSelectedRaidGates(raidName, selection).map(gate => `${gate.index}:${gate.difficulty}`).join("|");
}

export function plannerDifficultyLabel(raidName: string, difficulty: string): string {
    return raidDifficultyLabel(raidName, difficulty).replace(/^파티 /, "");
}

export function getSelectionLabel(raidName: string, selection: RaidDifficultySelection, format: "full" | "compact" | "planner" = "full"): string {
    const gates = getSelectedRaidGates(raidName, selection);
    const labels = gates.map(gate => gate.difficulty);
    const display = (difficulty: DifficultyKey) => {
        if (format === "planner") return plannerDifficultyLabel(raidName, difficulty);
        if (format === "compact") return difficulty.replace(/^동료 /, "");
        return raidDifficultyLabel(raidName, difficulty);
    };
    if (new Set(labels.map(display)).size <= 1) return display(labels[0] ?? selection.difficulty);
    return gates.map((gate, index) => `${gate.index}관 ${display(labels[index])}`).join(" · ");
}

export const RAID_SORT_OPTIONS = [
    { value: "latest", label: "최신순" },
    { value: "gold", label: "골드순" },
    { value: "trade", label: "거골순" },
] as const;
export type RaidSortMode = typeof RAID_SORT_OPTIONS[number]["value"];

export function readRaidSortMode(saved: unknown): RaidSortMode {
    return RAID_SORT_OPTIONS.find(option => option.value === saved)?.value ?? "trade";
}

type Recommendation = { raidName: string; difficulty: DifficultyKey; gold: number; totalGold: number };

export function compareRaidRewards(a: Recommendation, b: Recommendation, sort: RaidSortMode, boundOnly: boolean) {
    const date = raidInformation[b.raidName].releaseDate.localeCompare(raidInformation[a.raidName].releaseDate);
    return (sort === "latest" ? date : 0)
        || (!boundOnly && sort === "trade" ? b.gold - a.gold : 0)
        || b.totalGold - a.totalGold
        || Number(isPartyDifficulty(b.raidName, b.difficulty)) - Number(isPartyDifficulty(a.raidName, a.difficulty))
        || date;
}

export function bestAvailableDifficulty(raidName: string, ilvl: number, power?: string | number, boundOnly = false, sort: RaidSortMode = "trade"): DifficultyKey | undefined {
    const options = raidInformation[raidName].difficulty;
    return (Object.keys(options) as DifficultyKey[]).flatMap(difficulty => {
        const d = options[difficulty];
        if (!d || d.pending || !meetsRaidEntryRequirements(d, ilvl, power)) return [];
        return [{ raidName, difficulty, gold: d.gold, totalGold: d.gold + d.boundGold, threshold: d.entryCombatPower ?? d.level }];
    }).sort((a,b) => compareRaidRewards(a,b,sort,boundOnly) || b.threshold - a.threshold)[0]?.difficulty;
}

// 기존 16인 파티를 읽을 때 두 번째 8명의 배정과 예약을 유지한다.
export function normalizeRaidGroups<T extends {
    id: string; raidName: string; groupName: string; maxMembers: number;
    slots: unknown[]; gateDifficulties?: GateDifficulties;
}>(groups: T[]): T[] {
    return groups.flatMap(group => {
        if (group.raidName !== "베히모스" || group.maxMembers !== 16) return [group];
        const gate = group.gateDifficulties?.[2];
        const first = {
            ...group, maxMembers: 8, slots: group.slots.slice(0, 8),
            gateDifficulties: gate ? { 1: gate } : {},
        };
        const remaining = group.slots.slice(8);
        if (!remaining.some(Boolean)) return [first];
        return [first, {
            ...first, id: group.id + "-second", groupName: group.groupName + " (2)", slots: remaining,
        }];
    });
}
