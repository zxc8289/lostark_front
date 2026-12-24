import { WINTER_RAIDS, raidInformation, type RaidGate } from "@/server/data/raids";
import { getSelectedRaidGates } from "./raid-gates";
import type { CharacterTaskPrefs } from "./raid-prefs";

type RaidRewardPolicy = {
    maxGoldRaids: number;
    goldRaidNames?: readonly string[];
    bonusRaidNames?: readonly string[];
    characterBoundForUndesignated: boolean;
};

const verifiedWinterGoldRaidLimit = 2;

export function getRaidRewardPolicy(winterGoldRaidLimit: number | null): RaidRewardPolicy {
    if (winterGoldRaidLimit === null) {
        return { maxGoldRaids: 3, characterBoundForUndesignated: false };
    }

    const endContent = WINTER_RAIDS;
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

type GoldRosterCharacter = { name: string; itemLevelNum?: number; itemLevel?: string };

export function rosterItemLevel(character: GoldRosterCharacter) {
    return character.itemLevelNum || Number(character.itemLevel?.replace(/,/g, "")) || 0;
}

// Resolve each account before filtering hidden characters or merging multiple accounts.
export function resolveGoldDesignations(
    roster: readonly GoldRosterCharacter[],
    saved?: Record<string, boolean>,
) {
    const hasSaved = roster.some(c => saved?.[c.name] !== undefined);
    const names = new Set([...roster]
        .sort((a, b) => rosterItemLevel(b) - rosterItemLevel(a))
        .filter(c => !hasSaved || saved?.[c.name])
        .map(c => c.name));
    return new Set([...names].slice(0, MAX_GOLD_CHARACTERS));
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
        return !!raid?.enabled && (raid.isGold ?? defaultSelected)
            && getSelectedRaidGates(name, raid).some(gate => !gate.pending);
    });
}

// 미지정 캐릭터 지급액이 없는 관문은 확인된 금액만 합산한다.
export function getCharacterBoundGold(reward: Pick<RaidGate, "gold" | "boundGold" | "characterBoundGold">) {
    return reward.characterBoundGold ?? 0;
}

// 카드에는 체크 여부와 무관하게 선택한 모든 관문의 예상 순보상을 표시한다.
export function getRaidCardGold(raidName: string, gates: readonly RaidGate[], mode: RaidGoldMode, buyBonus: boolean) {
    if (mode === "none" || !isRaidGoldEligible(raidName)) return null;
    if (mode === "character-bound" && gates.some(gate => gate.characterBoundGold === undefined)) return "확인 중";
    const total = gates.reduce((sum, gate) => {
        const income = getNetGateGold(raidName, gate, mode, buyBonus);
        return sum + income.gold + income.boundGold;
    }, 0);
    return total > 0 ? total.toLocaleString("ko-KR") + "g" : null;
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
    const boundGold = mode === "standard" ? gate.boundGold : getCharacterBoundGold(gate);
    const cost = buyBonus && isRaidBonusAvailable(raidName, policy) ? gate.bonusCost : 0;
    return {
        gold: Math.max(0, gold - Math.max(0, cost - boundGold)),
        boundGold: Math.max(0, boundGold - cost),
    };
}
