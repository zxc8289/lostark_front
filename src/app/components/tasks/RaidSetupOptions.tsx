"use client";

import React, { useEffect, useState } from "react";
import type { RosterCharacter } from "@/app/components/AddAccount";
import { readRaidSortMode } from "@/app/lib/tasks/raid-gates";
import { raidSetupServers, type RaidSetupOptions } from "@/app/lib/tasks/raid-utils";
import RaidPriority from "./RaidPriority";

const defaults: RaidSetupOptions = { count: 6, sort: "trade", scope: "primary" };
const settingsChanged = "raidTaskAutoSetupChanged";

function readOptions(): RaidSetupOptions {
    try {
        return {
            count: Number(localStorage.getItem("raidTaskAutoSetupCount")) || defaults.count,
            sort: readRaidSortMode(localStorage.getItem("raidTaskAutoSetupSortType")),
            scope: localStorage.getItem("raidTaskAutoSetupScope") === "all" ? "all" : "primary",
        };
    } catch {
        return defaults;
    }
}

export function useRaidSetupOptions() {
    const [options, setOptions] = useState(defaults);
    useEffect(() => {
        setOptions(readOptions());
        // 같은 화면에 열린 파티원 메뉴들도 동일한 설정을 사용한다.
        const sync = (e: Event) => setOptions((e as CustomEvent<RaidSetupOptions>).detail);
        window.addEventListener(settingsChanged, sync);
        return () => window.removeEventListener(settingsChanged, sync);
    }, []);

    function update(changes: Partial<RaidSetupOptions>) {
        const next = { ...options, ...changes };
        window.dispatchEvent(new CustomEvent(settingsChanged, { detail: next }));
        try {
            localStorage.setItem("raidTaskAutoSetupCount", String(next.count));
            localStorage.setItem("raidTaskAutoSetupSortType", next.sort);
            localStorage.setItem("raidTaskAutoSetupScope", next.scope);
        } catch { /* 저장이 차단된 브라우저에서는 현재 화면에만 적용 */ }
    }

    return { options, update };
}

export function setupTargetLabel(roster: RosterCharacter[], options: RaidSetupOptions) {
    const groups = raidSetupServers(roster);
    const server = groups[0]?.[0].server?.trim() || "서버 미확인";
    const prefix = groups.length < 2 ? "" : options.scope === "all" ? "서버별 " : server + " ";
    return prefix + "상위 " + Math.max(1, Math.trunc(options.count)) + "캐릭";
}

export function RaidSetupConfirmation({ roster, options }: { roster: RosterCharacter[]; options: RaidSetupOptions }) {
    const hideOthers = options.scope === "primary" && raidSetupServers(roster).length > 1;
    return (
        <p className="mb-6 text-sm leading-relaxed text-gray-400">
            {setupTargetLabel(roster, options)}의 레이드를 다시 구성합니다.<br />
            {hideOthers && <>다른 서버 캐릭터는 목록에서만 숨깁니다.<br /></>}
            이미 체크한 관문 기록은 유지됩니다.
        </p>
    );
}

export default function RaidSetupFields({ roster, setup }: {
    roster: RosterCharacter[];
    setup: ReturnType<typeof useRaidSetupOptions>;
}) {
    const { options, update } = setup;
    const groups = raidSetupServers(roster);
    const multi = groups.length > 1;
    return (
        <>
            {multi && (
                <div className="mb-4 space-y-1.5">
                    <div className="flex justify-between text-[11px] text-gray-400">
                        <span>대상 서버</span>
                        <span>최고 레벨 · {groups[0][0].server?.trim() || "서버 미확인"}</span>
                    </div>
                    <div role="group" aria-label="대상 서버" className="grid grid-cols-2 gap-0.5 rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1115)] p-1">
                        {(["primary", "all"] as const).map(scope => (
                            <button key={scope} type="button" aria-pressed={scope === options.scope}
                                onClick={e => { e.stopPropagation(); update({ scope }); }}
                                className={`rounded-md py-1.5 text-[10px] font-bold transition-colors ${scope === options.scope
                                    ? "bg-[#4A57E6] text-white" : "text-gray-400 hover:bg-[var(--overlay-ink)]/5"}`}>
                                {scope === "all" ? "모든 서버" : "최고 레벨 서버"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            <label className="mb-4 flex items-center justify-between gap-4 text-[11px] text-gray-400">
                {multi && options.scope === "all" ? "서버별 캐릭터 수" : "적용할 캐릭터 수"}
                <input type="number" min={1} max={24} value={options.count || ""}
                    onChange={e => update({ count: Math.min(24, Math.max(0, Math.trunc(Number(e.target.value)))) })}
                    onBlur={() => { if (!options.count) update({ count: 1 }); }}
                    className="h-7 w-12 rounded-md border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1115)] px-1 text-center text-xs text-white focus:border-[#5B69FF] focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
            </label>
            <div className="mb-5 space-y-1.5">
                <span className="block text-[11px] text-gray-400">레이드 우선순위</span>
                <RaidPriority value={options.sort} onChange={sort => update({ sort })} />
            </div>
        </>
    );
}
