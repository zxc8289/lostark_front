import { raidDifficultyLabel, historicalRaids, raidInformation, type DifficultyKey } from "@/server/data/raids";

export type GateDifficulties = Partial<Record<number, DifficultyKey>>;
export type RaidDifficultySelection = {
    difficulty: DifficultyKey;
    gateDifficulties?: GateDifficulties;
};

type RaidEntryRequirements = {
    level: number;
    entryCombatPower?: number;
};

export function meetsRaidEntryRequirements(
    requirements: RaidEntryRequirements,
    itemLevel: number,
    combatPower?: string | number,
) {
    if (itemLevel < requirements.level) return false;
    if (requirements.entryCombatPower === undefined) return true;

    const power = Number(String(combatPower ?? "").replace(/,/g, ""));
    return Number.isFinite(power) && power >= requirements.entryCombatPower;
}

export function getGateDifficulty(selection: RaidDifficultySelection, gate: number): DifficultyKey {
    return selection.gateDifficulties?.[gate] ?? selection.difficulty;
}

export function getRaidGateIndices(raidName: string): number[] {
    const info = raidInformation[raidName];
    if (!info) return [];
    return [...new Set(Object.values(info.difficulty).flatMap(diff => diff?.gates.map(gate => gate.index) ?? []))]
        .sort((a, b) => a - b);
}

function getStoredDifficulty(raidName: string, key: DifficultyKey) {
    return raidInformation[raidName]?.difficulty[key] ?? historicalRaids[raidName]?.difficulty[key];
}

export function getSelectedRaidGates(raidName: string, selection: RaidDifficultySelection) {
    const info = raidInformation[raidName];
    if (!info) return [];
    return getRaidGateIndices(raidName).flatMap(index => {
        const difficulty = getGateDifficulty(selection, index);
        const data = getStoredDifficulty(raidName, difficulty);
        const gate = data?.gates.find(candidate => candidate.index === index);
        return gate ? [{ ...gate, difficulty, pending: !!data?.pending }] : [];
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

export function getSelectionLabel(raidName: string, selection: RaidDifficultySelection): string {
    const gates = getSelectedRaidGates(raidName, selection);
    const labels = gates.map(gate => gate.difficulty);
    const display = (difficulty: DifficultyKey) => raidDifficultyLabel(raidName, difficulty);
    if (new Set(labels).size <= 1) return display(labels[0] ?? selection.difficulty);
    return gates.map((gate, index) => `${gate.index}관 ${display(labels[index])}`).join(" · ");
}

export function bestAvailableDifficulty(raid: string, ilvl: number, power?: string | number): DifficultyKey | undefined {
    const options = raidInformation[raid].difficulty;
    const keys = Object.keys(options) as DifficultyKey[];
    return keys.filter(key => {
        const d = options[key];
        return d && !d.pending && meetsRaidEntryRequirements(d, ilvl, power);
    }).sort((a,b) => {
        const x = options[a]!, y = options[b]!;
        return (y.gold + y.boundGold) - (x.gold + x.boundGold) || y.level - x.level;
    })[0];
}
