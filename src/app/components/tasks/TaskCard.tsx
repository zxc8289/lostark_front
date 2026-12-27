"use client";
import { isGateBonusSelected, isRaidBonusAvailable } from "@/app/lib/tasks/raid-reward-policy";
import { difficultyTone, masterStyle } from "@/app/lib/tasks/raid-display";

import React, { useMemo } from "react";
import { raidDifficultyLabel, type DifficultyKey, type RaidKind } from "@/server/data/raids";
import RaidModeLabel, { RaidBonusLabel } from "./RaidModeLabel";
import PartyAssignmentLabel from "./PartyAssignmentLabel";
import { getGateDifficulty, getSelectedRaidGates, getSelectionLabel, type GateDifficulties } from "@/app/lib/tasks/raid-gates";
import type { PartyRaidAssignment } from "@/app/lib/tasks/party-assignments";

type Props = {
    kind: RaidKind;
    raidName: string;
    difficulty: DifficultyKey;
    gateDifficulties?: GateDifficulties;
    gates: number[];
    allGates?: number[];
    isBonus?: boolean;
    bonusGates?: number[];
    goldLabel?: string | null;
    onToggleGate?: (gate: number, nextChecked: boolean) => void;
    disabled?: boolean;
    isAssigned?: boolean; // 🔥 편성 여부 상태 추가
    assignedGroups?: PartyRaidAssignment[];
};

const DIFF = {
    하드: { badge: "bg-[#FF5252]/10 text-[#FF5252] border border-none", check: "bg-[#FF5252] text-white", hover: "hover:bg-[#FF5252] hover:text-white" },
    노말: { badge: "bg-[#5B69FF]/10 text-[#5B69FF] border border-none", check: "bg-[#5B69FF] text-white", hover: "hover:bg-[#5B69FF] hover:text-white" },
    마스터: masterStyle,
    나메: { badge: "bg-[#6D28D9]/20 text-[#D6BCFA] border border-none", check: "bg-[#6D28D9] text-white", hover: "hover:bg-[#6D28D9] hover:text-white" },
    싱글: { badge: "bg-[#F1F5F9]/10 text-[#F1F5F9] border border-none", check: "bg-[#F1F5F9] text-[#111217] font-bold", hover: "hover:bg-[#F1F5F9] hover:text-[#111217]" },
} as const;

function formatTitle(kind: RaidKind, name: string) {
    if (kind === "카제로스" && name.includes("-")) {
        const [stage, boss] = name.split("-");
        return `${stage}: ${boss}`;
    }
    return name;
}

export default function TaskCard({
    kind,
    raidName,
    difficulty,
    gateDifficulties,
    gates,
    allGates,
    goldLabel,
    isBonus,
    bonusGates,
    onToggleGate,
    disabled,
    assignedGroups = [],
}: Props) {
    const badgeTone = difficultyTone(getGateDifficulty({ difficulty, gateDifficulties }, 1));
    const diffStyle = DIFF[badgeTone];
    const title = formatTitle(kind, raidName);

    const { fullLabel, shortLabel, selectedGates } = useMemo(() => {
        const selection = { difficulty, gateDifficulties };
        return {
            fullLabel: getSelectionLabel(raidName, selection),
            shortLabel: getSelectionLabel(raidName, selection, "compact"),
            selectedGates: getSelectedRaidGates(raidName, selection),
        };
    }, [raidName, difficulty, gateDifficulties]);

    const all = useMemo(() => {
        if (allGates?.length) return [...allGates].sort((a, b) => a - b);
        if (selectedGates.length) return selectedGates.map((g) => g.index);
        return [...new Set(gates)].sort((a, b) => a - b);
    }, [allGates, selectedGates, gates]);

    const checked = useMemo(() => new Set(gates), [gates]);

    return (
        <div className="task-card grid grid-cols-[1fr_auto] px-5 py-5.5 bg-[var(--surface-222429)] rounded-sm items-center">
            <div className="min-w-0 flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[11px] h-[18px]">
                    <span className="task-card-kind text-gray-400">
                        {kind === "어비스" ? "어비스 던전" : `${kind} 레이드`}
                    </span>
                    <PartyAssignmentLabel assignments={assignedGroups} />
                </div>

                <div className="mt-1 flex items-center gap-2 min-w-0 h-[24px]">
                    <div className="task-card-title text-base truncate">{title}</div>
                    <span title={fullLabel} data-difficulty={badgeTone} className={`task-card-difficulty max-w-[180px] shrink-0 truncate text-[11px] px-2 py-0.5 rounded-sm ${diffStyle.badge}`}>
                        {shortLabel}
                    </span>
                </div>
            </div>

            <div className="ml-auto relative flex justify-end pl-3">
                {/* ... (이하 기존 관문 체크 로직 유지) */}
                <div className="flex items-center gap-1">
                    {all.map((g) => {
                        const isChecked = checked.has(g);
                        const gateDifficulty = getGateDifficulty({ difficulty, gateDifficulties }, g);
                        const gateStyle = DIFF[difficultyTone(gateDifficulty)];
                        const gateLabel = `${g}관문 ${raidDifficultyLabel(raidName, gateDifficulty)}`;
                        const base = "relative inline-grid h-7 w-7 place-items-center rounded-full border text-xs transition";
                        return (
                            <button
                                key={g}
                                type="button"
                                title={gateLabel}
                                aria-label={gateLabel}
                                aria-pressed={isChecked}
                                data-difficulty={difficultyTone(gateDifficulty)}
                                disabled={disabled || !onToggleGate}
                                onClick={() => onToggleGate?.(g, !isChecked)}
                                className={[
                                    base, "task-card-gate",
                                    disabled ? "opacity-50 cursor-default" : "hover:scale-[1.1]",
                                    isChecked ? `${gateStyle.check} border-transparent` : [
                                        "bg-[#FFFFFF]/5 text-[#FFFFFF]/20 border-none hover:border-[var(--overlay-ink)]/20",
                                        gateStyle.hover,
                                    ].join(" "),
                                    "scale-[1.0]",
                                ].join(" ")}
                            >
                                {isChecked ? (
                                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                                        <path d="M5 10l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                ) : (
                                    g
                                )}
                                {isRaidBonusAvailable(raidName) && isGateBonusSelected({ isBonus, bonusGates }, g) && <RaidBonusLabel />}
                                <RaidModeLabel raidName={raidName} difficulty={gateDifficulty} gateIndex={g} />
                            </button>
                        );
                    })}
                </div>

                {goldLabel && (
                    <div className="absolute top-full right-0 mt-1 pointer-events-none">
                        <span className="task-card-gold text-yellow-500/90 text-[10px] whitespace-nowrap">
                            {goldLabel}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
