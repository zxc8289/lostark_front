import { raidInformation, type RaidGate } from "@/server/data/raids";
import type { CharacterTaskPrefs } from "./raid-prefs";

type RaidRewardPolicy = {
    maxGoldRaids: number;
    goldRaidNames?: readonly string[];
    bonusRaidNames?: readonly string[];
    characterBoundForUndesignated: boolean;
};

// 패치노트와 인게임 보상표를 반영한 뒤 확정 횟수로 전환합니다.
const verifiedWinterGoldRaidLimit: number | null = null;

export function getRaidRewardPolicy(winterGoldRaidLimit: number | null): RaidRewardPolicy {
    if (winterGoldRaidLimit === null) {
        return { maxGoldRaids: 3, characterBoundForUndesignated: false };
    }

    const endContent = ["세르카", "벨가르딘", "지평의 성당"];
    return {
        maxGoldRaids: winterGoldRaidLimit,
        goldRaidNames: endContent,
        bonusRaidNames: endContent,
        characterBoundForUndesignated: true,
    };
}

export const raidRewardPolicy = getRaidRewardPolicy(verifiedWinterGoldRaidLimit);
export const MAX_GOLD_CHARACTERS = 6;

export function isRaidGoldEligible(name: string, policy = raidRewardPolicy) {
    return Object.hasOwn(raidInformation, name) && (policy.goldRaidNames?.includes(name) ?? true);
}

export function isRaidBonusAvailable(name: string, policy = raidRewardPolicy) {
    return Object.hasOwn(raidInformation, name) && (policy.bonusRaidNames?.includes(name) ?? true);
}

export type RaidGoldMode = "standard" | "character-bound" | "none";

export function getRaidGoldMode(
    designated: boolean,
    designatedCount: number,
    policy = raidRewardPolicy,
): RaidGoldMode {
    if (designated) return "standard";
    return policy.characterBoundForUndesignated && designatedCount >= MAX_GOLD_CHARACTERS
        ? "character-bound"
        : "none";
}

export function countGoldDesignations(designations: Record<string, boolean>, roster: readonly { name: string }[]) {
    return new Set(roster.filter(({ name }) => designations[name]).map(({ name }) => name)).size;
}

export function selectGoldRaidNames(
    names: readonly string[],
    isSelected: (name: string) => boolean,
    policy = raidRewardPolicy,
) {
    return new Set([...new Set(names)]
        .filter((name) => isSelected(name) && isRaidGoldEligible(name, policy))
        .slice(0, policy.maxGoldRaids));
}

export function getSelectedGoldRaids(prefs: CharacterTaskPrefs, defaultSelected = false) {
    const names = [...(prefs.order ?? []), ...Object.keys(prefs.raids)];
    return selectGoldRaidNames(names, (name) => {
        const raid = prefs.raids[name];
        return !!raid?.enabled && (raid.isGold ?? defaultSelected);
    });
}

export function getNetGateGold(
    raidName: string,
    gate: RaidGate,
    mode: RaidGoldMode,
    buyBonus: boolean,
    policy = raidRewardPolicy,
) {
    if (mode === "none" || !isRaidGoldEligible(raidName, policy)) {
        return { gold: 0, boundGold: 0 };
    }

    const gold = mode === "standard" ? gate.gold : 0;
    const boundGold = mode === "standard" ? gate.boundGold : (gate.characterBoundGold ?? 0);
    const cost = buyBonus && isRaidBonusAvailable(raidName, policy) ? gate.bonusCost : 0;
    return {
        gold: Math.max(0, gold - Math.max(0, cost - boundGold)),
        boundGold: Math.max(0, boundGold - cost),
    };
}
