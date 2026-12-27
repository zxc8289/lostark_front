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

type GoldRosterCharacter = { name: string; server?: string; itemLevelNum?: number; itemLevel?: string };

export function rosterItemLevel(character: GoldRosterCharacter) {
    return character.itemLevelNum || Number(character.itemLevel?.replace(/,/g, "")) || 0;
}

// 통합 보기에서도 같은 서버의 다른 계정은 서로 다른 원정대다.
// 계정 ID를 공유하지 않도록 통합 목록 안에서만 유효한 순번을 붙인다.
export function mergeAccountRosters<T extends { name: string }>(rosters: readonly T[][]) {
    const unique = new Map<string, T & { goldAccountIndex: number }>();
    rosters.forEach((roster, goldAccountIndex) => {
        for (const c of roster) unique.set(c.name, { ...c, goldAccountIndex });
    });
    return [...unique.values()];
}

// 서버 정보가 없는 과거 기록은 계정 안에서 한 원정대로 취급한다.
export function groupByServer<T extends { server?: string; goldAccountIndex?: number }>(roster: readonly T[]) {
    const groups = new Map<string, T[]>();
    for (const character of roster) {
        const server = character.server?.trim() || "";
        const key = character.goldAccountIndex === undefined ? server : character.goldAccountIndex + ":" + server;
        const group = groups.get(key);
        if (group) group.push(character);
        else groups.set(key, [character]);
    }
    return groups;
}

export function resolveRosterGold(
    roster: readonly GoldRosterCharacter[],
    saved?: Record<string, boolean>,
) {
    const designated = new Set<string>();
    const counts = new Map<string, number>();
    for (const group of groupByServer(roster).values()) {
        const hasSaved = group.some(c => saved?.[c.name] !== undefined);
        const selected = group.filter(c => !hasSaved || saved?.[c.name])
            .sort((a, b) => rosterItemLevel(b) - rosterItemLevel(a))
            .slice(0, MAX_GOLD_CHARACTERS);
        for (const c of selected) designated.add(c.name);
        for (const c of group) counts.set(c.name, selected.length);
    }
    const countFor = (name: string) => counts.get(name) ?? 0;
    const modeFor = (name: string) => getRaidGoldMode(designated.has(name), countFor(name));
    return { designated, countFor, modeFor };
}

export function resolveGoldDesignations(roster: readonly GoldRosterCharacter[], saved?: Record<string, boolean>) {
    return resolveRosterGold(roster, saved).designated;
}

type BonusSelection = { isBonus?: boolean; bonusGates?: number[] };

export function isGateBonusSelected(selection: BonusSelection | boolean, index: number) {
    if (typeof selection === "boolean") return selection;
    return selection.bonusGates?.includes(index) ?? !!selection.isBonus;
}

export function toggleGateBonus(selection: BonusSelection, indices: number[], index: number) {
    const bonusGates = indices.filter(i => isGateBonusSelected(selection, i) !== (i === index));
    return { bonusGates, isBonus: bonusGates.length === indices.length };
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

// 별도 지급액이나 직접 입력값이 없으면 해당 관문의 전체 골드를 귀속 예상액으로 사용한다.
export function getCharacterBoundGold(reward: Pick<RaidGate, "gold" | "boundGold" | "characterBoundGold">) {
    return reward.characterBoundGold ?? (reward.gold + reward.boundGold);
}

// 카드에는 체크 여부와 무관하게 선택한 모든 관문의 예상 순보상을 표시한다.
export function getRaidCardGold(raidName: string, gates: readonly RaidGate[], mode: RaidGoldMode, buyBonus: BonusSelection | boolean) {
    if (mode === "none" || !isRaidGoldEligible(raidName)) return null;
    const total = gates.reduce((sum, gate) => {
        const income = getNetGateGold(raidName, gate, mode, isGateBonusSelected(buyBonus, gate.index));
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
