import { buildAutoSetupForRoster, computeRaidSummaryForRoster } from "./raid-utils";
import type { RosterCharacter } from "@/app/components/AddAccount";

function sample(className: string, level: number, power: number): RosterCharacter {
    return {
        name: "샘플" + className, className, server: "루페온",
        itemLevel: level.toFixed(2), itemLevelNum: level, combatPower: String(power),
    };
}

export const DEMO_ROSTER = [
    sample("워로드", 1800, 9500),
    sample("소서리스", 1790, 8900),
    sample("바드", 1780, 8100),
    sample("기상술사", 1770, 7000),
    sample("건슬링어", 1750, 4800),
    sample("블레이드", 1730, 3200),
];

export const DEMO_SETUP = buildAutoSetupForRoster(DEMO_ROSTER, {});
export const DEMO_TOTALS = computeRaidSummaryForRoster(DEMO_ROSTER, DEMO_SETUP.nextPrefsByChar, DEMO_SETUP.nextGoldByChar);
