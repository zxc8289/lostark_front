// components/tasks/EditTasksModal.tsx
"use client";

import { difficultyTone, masterStyle } from "@/app/lib/tasks/raid-display";
import { readRaidSortMode, bestAvailableDifficulty, meetsRaidEntryRequirements } from "@/app/lib/tasks/raid-gates";
import { isGateBonusSelected, toggleGateBonus, getSelectedGoldRaids, isRaidBonusAvailable, isRaidGoldEligible, raidRewardPolicy, rosterItemLevel } from "@/app/lib/tasks/raid-reward-policy";

import { useEffect, useMemo, useState } from "react";
import { raidInformation, type DifficultyKey } from "@/server/data/raids";
import type { RosterCharacter } from "../AddAccount";
import { CharacterTaskPrefs } from "@/app/lib/tasks/raid-prefs";
import { getGateDifficulty, getRaidGateIndices, getSelectionLabel, getSelectionEntryRequirements, raidEntryLabel, withGateDifficulty } from "@/app/lib/tasks/raid-gates";
import {
    autoSelectGoldRaids,
    RAID_PRIORITY_SORT_OPTIONS,
    sortRaidEntriesByPriority,
    type RaidPrioritySortMode,
} from "@/app/lib/tasks/raid-utils";
import { Bot, Lock, Search, Swords, UsersRound } from "lucide-react";

const DIFF_STYLES = {
    하드: {
        check: "bg-[#FF5252] text-white border-[#FF5252]",
        hover: "hover:text-[#FF5252] hover:bg-[#FF5252]/10 hover:border-[#FF5252]/30",
    },
    노말: {
        check: "bg-[#5B69FF] text-white border-[#5B69FF]",
        hover: "hover:text-[#5B69FF] hover:bg-[#5B69FF]/10 hover:border-[#5B69FF]/30",
    },
    마스터: masterStyle,
    나메: {
        check: "bg-[#6D28D9] text-white border-[#6D28D9]",
        hover: "hover:text-[#6D28D9] hover:bg-[#6D28D9]/10 hover:border-[#6D28D9]/30",
    },
    싱글: {
        check: "bg-[#F1F5F9] text-[#111217] border-[#F1F5F9] font-bold",
        hover: "hover:text-[#F1F5F9] hover:bg-[#F1F5F9]/10 hover:border-[#F1F5F9]/30",
    },
} as const;

type Props = {
    open: boolean;
    onClose: () => void;
    character: RosterCharacter;
    boundOnly?: boolean;
    initial?: CharacterTaskPrefs | null;
    onSave: (prefs: CharacterTaskPrefs) => void;
};

// 1. isGold 기본값 추가
function makeDefaultPref(
    raidName: string,
    ilvl: number,
    combatPower?: string,
): CharacterTaskPrefs["raids"][string] {
    const keys = Object.keys(raidInformation[raidName].difficulty) as DifficultyKey[];
    const picked = bestAvailableDifficulty(raidName, ilvl, combatPower) ?? keys[0];

    const enabled = false;
    const gates: number[] = [];

    return { enabled, difficulty: picked, gates, ...(raidName === "베히모스" && { singleGate: true }), isBonus: false, isGold: false };
}

import { isPartyDifficulty, isWinterRaid } from "@/server/data/raids";

export default function EditTasksModal({ open, onClose, character, initial, onSave, boundOnly = false }: Props) {
    const ilvl = rosterItemLevel(character);
    const [state, setState] = useState<CharacterTaskPrefs>({ raids: {} });
    const needsPower = !Number(String(character.combatPower ?? "").replace(/,/g, ""));
    const combatPower = needsPower ? state.manualCombatPower : character.combatPower;
    const [sortMode, setSortMode] = useState<RaidPrioritySortMode>("recommended");
    const [raidSearch, setRaidSearch] = useState("");

    useEffect(() => {
        if (!open) return;
        const originalStyle = window.getComputedStyle(document.body).overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = originalStyle;
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;

        const base: CharacterTaskPrefs = initial ?? { raids: {} };
        const raids = {...base.raids};
        const order = base.order?.filter((raidName) => !!raids[raidName]);
        const baseWithoutOrder = { ...base };
        delete baseWithoutOrder.order;
        const filled: CharacterTaskPrefs = {
            ...baseWithoutOrder,
            raids,
            ...(order && order.length > 0 ? { order } : {}),
        };

        for (const [raidName, info] of Object.entries(raidInformation)) {
            if (!filled.raids[raidName]) {
                filled.raids[raidName] = makeDefaultPref(raidName, ilvl, needsPower ? base.manualCombatPower : character.combatPower);
            }
        }
        const selected = getSelectedGoldRaids(filled);
        for (const [name, pref] of Object.entries(filled.raids)) {
            if (isRaidGoldEligible(name) && pref.isGold && !selected.has(name)) filled.raids[name] = {...pref, isGold: false};
        }
        setState(filled);
    }, [open, initial, ilvl, character.combatPower]);

    const enabledCount = useMemo(
        () => Object.values(state.raids ?? {}).filter((raid) => raid.enabled).length,
        [state.raids]
    );

    const goldRaidCount = useMemo(
        () => getSelectedGoldRaids(state).size,
        [state.raids]
    );

    const displayedRaidEntries = useMemo(() => {
        const query = raidSearch.trim().toLowerCase();
        const entries = Object.entries(raidInformation).filter(([raidName, info]) => {
            if (!query) return true;
            return raidName.toLowerCase().includes(query) || info.kind.toLowerCase().includes(query);
        });

        return sortRaidEntriesByPriority(entries, sortMode, ilvl, combatPower);
    }, [ilvl, combatPower, raidSearch, sortMode]);

    const handleAutoSelect = (mode: "top" | "all" | "none") => {
        setState((s) => {
            if (mode === "top") {
                let sort = readRaidSortMode(null);
                try { sort = readRaidSortMode(localStorage.getItem("raidTaskAutoSetupSortType")); } catch {}
                return autoSelectGoldRaids(ilvl, s, sort, combatPower, boundOnly);
            }
            const updatedRaids = { ...s.raids };
            const raidEntries = Object.entries(raidInformation);
            if (mode === "all" || mode === "none") {
                const visible = mode === "all";
                for (const [raidName] of raidEntries) {
                    updatedRaids[raidName] = {
                        ...updatedRaids[raidName],
                        enabled: visible,
                        isGold: mode === "none" ? false : updatedRaids[raidName].isGold, // 전체 해제 시 골드 체크도 해제
                    };
                }
            }
            return { ...s, raids: updatedRaids };
        });
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 sm:p-0">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-full max-w-[min(800px,92vw)] flex flex-col rounded-xl bg-[var(--surface-16181d)] shadow-2xl border border-[var(--overlay-ink)]/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <header className="px-5 py-5 sm:px-8 border-b border-[var(--overlay-ink)]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--surface-16181d)]">
                    <div>
                        <div className="flex items-center gap-3 mb-1">
                            <h2 className="text-xl font-bold text-white tracking-tight">{character.name}</h2>
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#5B69FF]/20 text-[#8eaaff] border border-[#5B69FF]/30">
                                Lv. {ilvl.toLocaleString()}
                            </span>
                        <span className="text-xs text-gray-400">
                            전투력 {needsPower ? <input aria-label="입장 전투력 직접 입력" placeholder="직접 입력" inputMode="decimal"
                                value={state.manualCombatPower ?? ""} className="w-20 rounded bg-[var(--surface-121418)] px-2 py-1"
                                onChange={event => {
                                    const value = event.target.value.replace(/,/g, "");
                                    if (/^\d{0,7}(?:\.\d{0,3})?$/.test(value)) setState(s => ({ ...s, manualCombatPower: value }));
                                }} /> : combatPower}
                        </span>
                        </div>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto max-h-[55vh] p-4 sm:max-h-[65vh] sm:p-5 bg-[var(--surface-121418)] custom-scrollbar">
                    <div className="mb-5 space-y-3">
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            <button onClick={() => handleAutoSelect("top")} className="px-3 py-1.5 rounded-full bg-[var(--overlay-ink)]/5 border border-[var(--overlay-ink)]/10 text-gray-400 text-xs hover:bg-[var(--overlay-ink)]/10 hover:text-white transition-colors whitespace-nowrap">
                                상위 2개
                            </button>
                            <button onClick={() => handleAutoSelect("all")} className="px-3 py-1.5 rounded-full bg-[var(--overlay-ink)]/5 border border-[var(--overlay-ink)]/10 text-gray-400 text-xs hover:bg-[var(--overlay-ink)]/10 hover:text-white transition-colors whitespace-nowrap">
                                전체 선택
                            </button>
                            <button onClick={() => handleAutoSelect("none")} className="px-3 py-1.5 rounded-full bg-[var(--overlay-ink)]/5 border border-[var(--overlay-ink)]/10 text-gray-400 text-xs hover:bg-[var(--overlay-ink)]/10 hover:text-white transition-colors whitespace-nowrap">
                                전체 해제
                            </button>
                        </div>

                        <div className="flex flex-col gap-2 rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)] p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <div className="text-xs font-bold text-gray-300">정렬 기준</div>
                                <div className="text-[11px] text-gray-500">캐릭터 전투력 {combatPower || "0"} 기준</div>
                            </div>
                            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-0f1116)] p-1">
                                {RAID_PRIORITY_SORT_OPTIONS.map((option) => (
                                    <button
                                        key={option.key}
                                        type="button"
                                        onClick={() => setSortMode(option.key)}
                                        className={`rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors ${sortMode === option.key
                                            ? "bg-[#5B69FF] text-white"
                                            : "text-gray-400 hover:bg-[var(--overlay-ink)]/5 hover:text-white"
                                            }`}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="relative">
                            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                            <input
                                value={raidSearch}
                                onChange={(e) => setRaidSearch(e.target.value)}
                                placeholder="레이드 검색"
                                className="h-11 w-full rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1116)] pl-9 pr-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-gray-600 focus:border-[#5B69FF]/60"
                            />
                        </div>
                    </div>

                    {[displayedRaidEntries].map((entries) => {
                        if (!entries.length) {
                            return (
                                <div key="empty-raids" className="rounded-xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)] px-4 py-8 text-center text-sm text-gray-500">
                                    검색 결과가 없습니다.
                                </div>
                            );
                        }

                        return (
                            <section key="all-raids" className="space-y-4 pb-8">
                                <div className="top-0 z-10 py-2 -mx-2 px-2 bg-[var(--surface-121418)]/95 backdrop-blur border-b border-[var(--overlay-ink)]/5">
                                    <h4 className="flex items-center gap-2 text-xs font-bold text-gray-300 uppercase tracking-[0.18em]">
                                        <Swords size={14} className="text-[#5B69FF]" />
                                        레이드 목록
                                    </h4>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    {entries.map(([raidName, info]) => {
                                        const pref = state.raids[raidName] ?? makeDefaultPref(raidName, ilvl, combatPower);
                                        const options = Object.keys(info.difficulty) as DifficultyKey[];
                                        const selectedData = info.difficulty[pref.difficulty];
                                        const winter = isWinterRaid(raidName);
                                        const groups = winter ? ["동료", "파티"] : ["전체 관문 난이도"];
                                        const shortLabel = (key: DifficultyKey) => key === "나메" ? "나이트메어" : key.replace(/^동료 /, "");
                                        const gateIndices = getRaidGateIndices(raidName);
                                        const allBonus = gateIndices.every(index => isGateBonusSelected(pref, index));
                                        const groupedOptions = groups.map(group => ({
                                            group,
                                            Icon: group === "동료" ? Bot : UsersRound,
                                            keys: options.filter(key => !winter || isPartyDifficulty(raidName, key) === (group === "파티")),
                                        }));
                                        const curText = getSelectionLabel(raidName, pref) + (selectedData?.pending
                                            ? "" : selectedData ? " · " + raidEntryLabel(getSelectionEntryRequirements(raidName, pref)) : " · 변경 필요");

                                        return (
                                            <div
                                                key={raidName}
                                                className={`group relative rounded-xl border p-4 transition-all duration-200 ${pref.enabled ? "bg-[var(--surface-1e222b)] border-[var(--overlay-ink)]/10 shadow-lg shadow-black/20" : "bg-[var(--surface-16181d)] border-[var(--overlay-ink)]/5 opacity-80 grayscale-[0.3]"}`}
                                            >
                                                <div className="flex items-center justify-between mb-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-1 h-8 rounded-full ${pref.enabled ? "bg-[#5B69FF]" : "bg-gray-700"}`} />
                                                        <div>
                                                            <div className={`font-bold flex flex-wrap items-center gap-2.5 ${pref.enabled ? "text-white" : "text-gray-400"}`}>
                                                                <span className="text-[14px] sm:text-[15px]">{raidName}</span>
                                                                <span className="rounded-full border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 px-2 py-0.5 text-[10px] font-bold text-gray-500">
                                                                    {info.kind}
                                                                </span>

                                                                {pref.enabled && (
                                                                    <div className="flex items-center gap-1.5">
                                                                        {selectedData && isRaidGoldEligible(raidName) && <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                if (!pref.isGold && goldRaidCount >= raidRewardPolicy.maxGoldRaids) {
                                                                                    alert(`골드 레이드는 캐릭터당 최대 ${raidRewardPolicy.maxGoldRaids}개까지 지정할 수 있습니다.`);
                                                                                    return;
                                                                                }
                                                                                setState((s) => ({
                                                                                    ...s,
                                                                                    raids: {
                                                                                        ...s.raids,
                                                                                        [raidName]: { ...pref, isGold: !pref.isGold },
                                                                                    },
                                                                                }));
                                                                            }}
                                                                            className={`
                                                                                flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide transition-all duration-200 border
                                                                                ${pref.isGold
                                                                                    ? "bg-[#EAB308]/10 text-[#FDE047] border-[#EAB308]/30"
                                                                                    : "bg-[var(--surface-121418)] text-gray-500 border-[var(--overlay-ink)]/5 hover:bg-[var(--overlay-ink)]/10 hover:text-gray-300 hover:border-[var(--overlay-ink)]/10"
                                                                                }
                                                                                ${!pref.isGold && goldRaidCount >= raidRewardPolicy.maxGoldRaids ? "opacity-50 cursor-not-allowed" : ""}
                                                                            `}
                                                                        >
                                                                            <div className={`w-1.5 h-1.5 rounded-full transition-colors ${pref.isGold
                                                                                ? "bg-[#EAB308] shadow-[0_0_4px_rgba(234,179,8,0.8)]"
                                                                                : "bg-gray-600"
                                                                                }`} />
                                                                            골드
                                                                        </button>}

                                                                        {isRaidBonusAvailable(raidName) && <button type="button" aria-label={raidName + " 전체 더보기"} aria-pressed={allBonus}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                setState((s) => ({
                                                                                    ...s,
                                                                                    raids: {
                                                                                        ...s.raids,
                                                                                        [raidName]: { ...pref, isBonus: !allBonus, bonusGates: undefined },
                                                                                    },
                                                                                }));
                                                                            }}
                                                                            className={`
                                                                                flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide transition-all duration-200 border
                                                                                ${allBonus
                                                                                    ? "bg-[#5B69FF]/10 text-[#8eaaff] border-[#5B69FF]/30"
                                                                                    : "bg-[var(--surface-121418)] text-gray-500 border-[var(--overlay-ink)]/5 hover:bg-[var(--overlay-ink)]/10 hover:text-gray-300 hover:border-[var(--overlay-ink)]/10"
                                                                                }
                                                                            `}
                                                                        >
                                                                            <div className={`w-1.5 h-1.5 rounded-full transition-colors ${allBonus
                                                                                ? "bg-[#5B69FF] shadow-[0_0_4px_rgba(91,105,255,0.8)]"
                                                                                : "bg-gray-600"
                                                                                }`} />
                                                                            더보기
                                                                        </button>}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="text-xs text-gray-500">{curText}</div>
                                                        </div>
                                                    </div>

                                                    <label className="relative inline-flex items-center cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            className="sr-only peer"
                                                            checked={pref.enabled}
                                                            onChange={(e) =>
                                                                setState((s) => {
                                                                    const prev = s.raids[raidName] ?? makeDefaultPref(raidName, ilvl, combatPower);
                                                                    const enabled = e.target.checked;

                                                                    return {
                                                                        ...s,
                                                                        raids: {
                                                                            ...s.raids,
                                                                            [raidName]: {
                                                                                ...prev,
                                                                                enabled,
                                                                                isGold: enabled ? prev.isGold : false,
                                                                                isBonus: enabled ? prev.isBonus : false,
                                                                                bonusGates: enabled ? prev.bonusGates : undefined,
                                                                            },
                                                                        },
                                                                    };
                                                                })
                                                            }
                                                        />
                                                        <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#5B69FF] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-[var(--overlay-ink)] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#5B69FF]" />
                                                    </label>
                                                </div>

                                                {groupedOptions.map(({ group, keys }) => (
                                                    <fieldset key={group} className="mt-3 min-w-0">
                                                        <legend className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-gray-300">
                                                            {winter && <span className={`h-1.5 w-1.5 rounded-full ${group === "동료" ? "bg-teal-400" : "bg-indigo-400"}`} />}
                                                            {group}
                                                        </legend>
                                                        <div className="bg-[var(--surface-121418)] p-1 rounded-lg grid grid-cols-3 gap-1">
                                                            {keys.map(key => {
                                                                const dInfo = info.difficulty[key]!;
                                                                const ok = dInfo.pending || meetsRaidEntryRequirements(dInfo, ilvl, combatPower);
                                                                const style = DIFF_STYLES[difficultyTone(key)];
                                                                const idle = "bg-[var(--surface-2a2e39)]/50 text-gray-500 hover:text-gray-300 hover:bg-[var(--overlay-ink)]/5";
                                                                const isSelected = pref.enabled && gateIndices.every(gate => getGateDifficulty(pref, gate) === key);

                                                                return (
                                                                    <button
                                                                        key={key} type="button" aria-pressed={isSelected}
                                                                        disabled={!ok || !pref.enabled}
                                                                        onClick={() =>
                                                                            setState((s) => {
                                                                                const prev = s.raids[raidName] ?? makeDefaultPref(raidName, ilvl, combatPower);
                                                                                return {
                                                                                    ...s,
                                                                                    raids: {
                                                                                        ...s.raids,
                                                                                        [raidName]: {
                                                                                            ...prev,
                                                                                            difficulty: key as DifficultyKey,
                                                                                            gateDifficulties: {},
                                                                                        },
                                                                                    },
                                                                                };
                                                                            })
                                                                        }
                                                                        className={`flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium rounded-md transition-all ${isSelected ? style.check : idle} ${!ok && "opacity-40 cursor-not-allowed"}`}
                                                                    >

                                                                        <span className="flex items-center gap-1">{!ok && <Lock size={10} />}{shortLabel(key)}</span>
                                                                        {!dInfo.pending && <span className="whitespace-nowrap opacity-80 text-[9px] sm:text-[10px]">{raidEntryLabel(dInfo)}</span>}
                                                                    </button>
                                                                );
                                                            })}
                                                    </div>
                                                    </fieldset>
                                                ))}
                                                {pref.enabled && gateIndices.length > 1 && (
                                                    <div className="mt-3 space-y-2">
                                                        <p className="text-[11px] text-gray-400">{winter ? "관문별 모드 · 난이도" : "관문별 난이도"}</p>
                                                        {gateIndices.map(gate => (
                                                            <div key={gate} className="flex items-center gap-2">
                                                                <div className="flex shrink-0 flex-col items-center gap-1">
                                                                    <span className="text-xs text-gray-300">{gate}관문</span>
                                                                    {isRaidBonusAvailable(raidName) && (
                                                                        <button
                                                                            type="button"
                                                                            aria-label={raidName + " " + gate + "관문 더보기"}
                                                                            aria-pressed={isGateBonusSelected(pref, gate)}
                                                                            onClick={() => setState(s => {
                                                                                const raid = s.raids[raidName];
                                                                                const bonus = toggleGateBonus(raid, gateIndices, gate);
                                                                                return { ...s, raids: { ...s.raids, [raidName]: { ...raid, ...bonus } } };
                                                                            })}
                                                                            className={`rounded-full border px-2 py-1 text-[10px] font-bold ${isGateBonusSelected(pref, gate)
                                                                                ? "border-[#4A57E6] bg-[#4A57E6] text-white"
                                                                                : "border-[var(--overlay-ink)]/10 text-gray-400 hover:bg-[var(--overlay-ink)]/5"}`}
                                                                        >
                                                                            더보기
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <div className="min-w-0 flex-1 space-y-1">
                                                                    {groupedOptions.map(({ group, keys, Icon }) => (
                                                                        <div key={group} className={winter ? "grid grid-cols-[20px_repeat(3,minmax(0,1fr))] items-center gap-1" : "grid grid-cols-3 gap-1"}>
                                                                            {winter && <span title={group} className="grid place-items-center text-gray-400"><Icon size={15} aria-label={group} /></span>}
                                                                            {keys.map(key => {
                                                                                const data = info.difficulty[key];
                                                                                const available = !!data?.gates.some(item => item.index === gate)
                                                                                    && (data.pending || meetsRaidEntryRequirements(data, ilvl, combatPower));
                                                                                const selected = getGateDifficulty(pref, gate) === key;
                                                                                return (
                                                                                    <button
                                                                                        key={key}
                                                                                        type="button"
                                                                                        aria-label={`${gate}관문 ${winter ? group + " " : ""}${shortLabel(key)}`}
                                                                                        aria-pressed={selected}
                                                                                        disabled={!available}
                                                                                        onClick={() => setState(s => ({
                                                                                            ...s,
                                                                                            raids: {
                                                                                                ...s.raids,
                                                                                                [raidName]: withGateDifficulty(raidName, s.raids[raidName], gate, key),
                                                                                            },
                                                                                        }))}
                                                                                        className={`rounded-md px-1 py-1.5 text-[11px] ${selected ? DIFF_STYLES[difficultyTone(key)].check : "bg-[var(--overlay-ink)]/5 text-gray-400 hover:bg-[var(--overlay-ink)]/10"} disabled:cursor-not-allowed disabled:opacity-30`}
                                                                                    >
                                                                                        {winter && key === "나메" ? "나메" : shortLabel(key)}
                                                                                    </button>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                                {boundOnly && pref.enabled && pref.isGold && winter && selectedData && (
                                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                                        {getRaidGateIndices(raidName).map(index => {
                                                            const key = getGateDifficulty(pref, index);
                                                            const id = key + ":" + index;
                                                            const gate = info.difficulty[key]?.gates.find(item => item.index === index);
                                                            if (!gate || gate.characterBoundGold !== undefined) return null;
                                                            return <label key={id} className="text-[11px] text-gray-400">
                                                                {index}관문 귀속 골드
                                                                <input inputMode="numeric" placeholder={"자동 " + (gate.gold + gate.boundGold).toLocaleString() + " G"}
                                                                    value={pref.manualBoundGold?.[id] ?? ""}
                                                                    className="mt-1 w-full rounded-md bg-[var(--surface-121418)] p-2 text-gray-200"
                                                                    onChange={event => {
                                                                        const value = event.target.value.replace(/[^0-9]/g, "").slice(0, 9);
                                                                        setState(s => {
                                                                            const raid = s.raids[raidName];
                                                                            const manualBoundGold = {...raid.manualBoundGold};
                                                                            if (value) manualBoundGold[id] = Number(value);
                                                                            else delete manualBoundGold[id];
                                                                            return {...s, raids: {...s.raids, [raidName]: {...raid, manualBoundGold}}};
                                                                        });
                                                                    }} />
                                                            </label>;
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        );
                    })}
                </div>

                <footer className="px-5 py-4 sm:px-8 bg-[var(--surface-16181d)] border-t border-[var(--overlay-ink)]/10 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
                    <div className="flex gap-2 w-full sm:w-auto">
                        <button
                            onClick={onClose}
                            className="flex-1 sm:flex-none px-4 h-10 rounded-lg border border-[var(--overlay-ink)]/10 text-sm font-medium text-gray-400 hover:text-white hover:bg-[var(--overlay-ink)]/5 transition-colors"
                        >
                            취소
                        </button>
                    </div>

                    <button
                        onClick={() => onSave({...state, order: [...new Set([...(state.order ?? []), ...Object.keys(state.raids).filter(name => state.raids[name].enabled)])]})}
                        className="w-full sm:w-auto px-6 h-10 rounded-lg bg-[#5B69FF] hover:bg-[#4A57E6] text-white text-sm font-bold transition-all active:scale-95 flex items-center justify-center"
                    >
                        설정 완료 ({enabledCount})
                    </button>
                </footer>

                <style jsx global>{`
          .custom-scrollbar::-webkit-scrollbar { width: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: #16181d; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: #333; border-radius: 3px; }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #444; }
        `}</style>
            </div>
        </div>
    );
}
