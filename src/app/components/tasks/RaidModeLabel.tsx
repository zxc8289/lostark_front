import React from "react";
import { Bot, UsersRound } from "lucide-react";
import { isPartyDifficulty, isWinterRaid, winterRewards, type DifficultyKey } from "@/server/data/raids";

type Props = {
    raidName: string;
    difficulty: DifficultyKey;
    gateIndex: number;
    table?: boolean;
};

function gateBadge(table: boolean) {
    const surface = table ? "bg-[var(--surface-111217)]" : "bg-[var(--surface-222429)]";
    return `pointer-events-none absolute -right-[3px] sm:-right-1 z-10 flex items-center justify-center box-border size-[12px] sm:size-[14px] rounded-full border border-gray-500/60 ${surface}`;
}

export function RaidBonusLabel({ table = false }: { table?: boolean }) {
    return (
        <span className={`${gateBadge(table)} -top-[3px] sm:-top-1 text-gray-300 text-[10px] sm:text-[12px] font-medium leading-none`}>
            <span className="relative bottom-[0.5px]">+</span>
        </span>
    );
}

export default function RaidModeLabel({ raidName, difficulty, gateIndex, table = false }: Props) {
    if (!isWinterRaid(raidName) || !winterRewards[raidName][difficulty]) return null;
    const party = isPartyDifficulty(raidName, difficulty);
    const Icon = party ? UsersRound : Bot;
    const color = party ? "var(--raid-mode-party)" : "var(--raid-mode-companion)";
    const label = `${gateIndex}관문 ${party ? "파티" : "동료"}`;

    return (
        <span className={`${gateBadge(table)} -bottom-[3px] sm:-bottom-1`} style={{ color }}>
            <Icon role="img" aria-label={label} strokeWidth={2} className="size-[9px] sm:size-[10px]" />
        </span>
    );
}
