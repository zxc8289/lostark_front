import React from "react";
import { RAID_SORT_OPTIONS, type RaidSortMode } from "@/app/lib/tasks/raid-gates";

export default function RaidPriority({ value, onChange }: {
    value: RaidSortMode;
    onChange: (mode: RaidSortMode) => void;
}) {
    return (
        <div role="group" aria-label="레이드 우선순위"
            className="grid grid-cols-[1fr_1fr_1.4fr] gap-0.5 rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1115)] p-1">
            {RAID_SORT_OPTIONS.map(option => (
                <button type="button" key={option.value} aria-pressed={value === option.value}
                    onClick={event => { event.stopPropagation(); onChange(option.value); }}
                    className={`whitespace-nowrap rounded-md py-1.5 text-[10px] font-bold transition-colors ${value === option.value
                        ? "bg-[#5B69FF] text-white" : "text-gray-400 hover:bg-[var(--overlay-ink)]/5 hover:text-gray-200"}`}>
                    {option.label}
                </button>
            ))}
        </div>
    );
}
