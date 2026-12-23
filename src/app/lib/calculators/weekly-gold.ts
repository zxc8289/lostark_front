import { raidInformation, type DifficultyKey, type RaidGate, type RaidKind } from "@/server/data/raids";
import { MAX_GOLD_CHARACTERS, getCharacterBoundGold, getRaidGoldMode, isRaidGoldEligible, raidRewardPolicy, type RaidGoldMode } from "@/app/lib/tasks/raid-reward-policy";
import { type RaidSortMode, compareRaidRewards, meetsRaidEntryRequirements } from "@/app/lib/tasks/raid-gates";

export type WeeklyGoldSortMode = RaidSortMode;

export type WeeklyGoldRaidOption = {
    id: string;
    raidName: string;
    difficulty: DifficultyKey;
    kind: RaidKind;
    level: number;
    entryCombatPower?: number;
    gold: number;
    boundGold: number;
    characterBoundGold?: number;
    totalGold: number;
    releaseDate: string;
};

export type WeeklyGoldCharacterInput = {
    id: string;
    name: string;
    itemLevel: number;
    raidIds: string[];
    manualBoundGold?: Record<string, number>;
    earnsGold: boolean;
};

export type WeeklyGoldCharacterResult = {
    id: string;
    name: string;
    itemLevel: number;
    earnsGold: boolean;
    goldMode: RaidGoldMode;
    pendingBoundGold: boolean;
    raids: WeeklyGoldRaidOption[];
    gold: number;
    boundGold: number;
    totalGold: number;
};

export type WeeklyGoldRosterResult = {
    characters: WeeklyGoldCharacterResult[];
    gold: number;
    boundGold: number;
    totalGold: number;
    countedCharacters: number;
    selectedRaidCount: number;
};

export function makeWeeklyGoldRaidId(raidName: string, difficulty: DifficultyKey) {
    return `${raidName}__${difficulty}`;
}

function sumGateGold(
    gates: RaidGate[] | undefined,
    key: "gold" | "boundGold"
) {
    return (gates ?? []).reduce((sum, gate) => sum + (gate[key] ?? 0), 0);
}

export function getWeeklyGoldRaidOptions(): WeeklyGoldRaidOption[] {
    return Object.entries(raidInformation)
        .filter(([raidName]) => isRaidGoldEligible(raidName))
        .flatMap(([raidName, raid]) =>
            (Object.entries(raid.difficulty) as [DifficultyKey, NonNullable<(typeof raid.difficulty)[DifficultyKey]>][])
                .filter(([, difficulty]) => !!difficulty)
                .map(([difficulty, info]) => {
                    const gold = typeof info.gold === "number" ? info.gold : sumGateGold(info.gates, "gold");
                    const boundGold = typeof info.boundGold === "number" ? info.boundGold : sumGateGold(info.gates, "boundGold");

                    return {
                        id: makeWeeklyGoldRaidId(raidName, difficulty),
                        raidName,
                        difficulty,
                        kind: raid.kind,
                        level: info.level,
                        entryCombatPower: info.entryCombatPower,
                        gold,
                        boundGold,
                        characterBoundGold: info.gates.every(gate => gate.characterBoundGold !== undefined)
                            ? info.gates.reduce((sum, gate) => sum + getCharacterBoundGold(gate), 0) : undefined,
                        totalGold: gold + boundGold,
                        releaseDate: raid.releaseDate,
                    };
                })
        )
        .filter((option) => option.totalGold > 0)
        .sort((a, b) => {
            if (b.level !== a.level) return b.level - a.level;
            if (b.totalGold !== a.totalGold) return b.totalGold - a.totalGold;
            return b.releaseDate.localeCompare(a.releaseDate);
        });
}

export function recommendWeeklyGoldRaids(
    itemLevel: number,
    options: WeeklyGoldRaidOption[],
    sortMode: WeeklyGoldSortMode = "trade",
    { limit = raidRewardPolicy.maxGoldRaids, combatPower, boundOnly = false }: { limit?: number; boundOnly?: boolean; combatPower?: string | number } = {},
) {
    const bestByRaid = new Map<string, WeeklyGoldRaidOption>();

    options.forEach((option) => {
        if (!meetsRaidEntryRequirements(option, itemLevel, combatPower)) return;
        if (!isRaidGoldEligible(option.raidName)) return;

        const current = bestByRaid.get(option.raidName);
        if (!current || compareRaidRewards(option, current, sortMode, boundOnly) < 0) {
            bestByRaid.set(option.raidName, option);
        }
    });

    return Array.from(bestByRaid.values())
        .sort((a, b) => compareRaidRewards(a, b, sortMode, boundOnly))
        .slice(0, Math.max(0, Math.min(limit, raidRewardPolicy.maxGoldRaids)));
}

export function calculateWeeklyGoldRoster(
    characters: WeeklyGoldCharacterInput[],
    options: WeeklyGoldRaidOption[],
    goldLimitEnabled: boolean
): WeeklyGoldRosterResult {
    const optionMap = new Map(options.filter((option) => isRaidGoldEligible(option.raidName)).map((option) => [option.id, option]));
    const designated = new Set(characters.filter(c => c.earnsGold).slice(0, MAX_GOLD_CHARACTERS).map(c => c.id));
    const designatedCount = designated.size;
    let gold = 0;
    let boundGold = 0;
    let selectedRaidCount = 0;
    let countedCharacters = 0;

    const results = characters.map((character) => {
        const raids = Array.from(new Set(character.raidIds))
            .map((raidId) => optionMap.get(raidId))
            .filter((option): option is WeeklyGoldRaidOption => !!option)
            .filter((option, i, all) => all.findIndex(other => other.raidName === option.raidName) === i)
            .slice(0, raidRewardPolicy.maxGoldRaids);
        const goldMode = getRaidGoldMode(!goldLimitEnabled || designated.has(character.id), designatedCount);
        const earnsGold = goldMode !== "none";
        const characterGold = goldMode === "standard" ? raids.reduce((sum, raid) => sum + raid.gold, 0) : 0;
        let pendingBoundGold = false;
        const characterBoundGold = raids.reduce((sum, raid) => {
            if (goldMode === "character-bound") {
                const amount = raid.characterBoundGold ?? character.manualBoundGold?.[raid.id];
                if (amount !== undefined && Number.isSafeInteger(amount) && amount >= 0) return sum + amount;
                pendingBoundGold = true;
                return sum;
            }
            return sum + (goldMode === "standard" ? raid.boundGold : 0);
        }, 0);

        if (earnsGold && raids.length > 0) countedCharacters += 1;
        selectedRaidCount += raids.length;
        gold += characterGold;
        boundGold += characterBoundGold;

        return {
            id: character.id,
            name: character.name,
            itemLevel: character.itemLevel,
            earnsGold,
            goldMode, pendingBoundGold,
            raids,
            gold: characterGold,
            boundGold: characterBoundGold,
            totalGold: characterGold + characterBoundGold,
        };
    });

    return {
        characters: results,
        gold,
        boundGold,
        totalGold: gold + boundGold,
        countedCharacters,
        selectedRaidCount,
    };
}
