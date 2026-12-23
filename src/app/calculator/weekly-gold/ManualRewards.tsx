"use client";

import { useState } from "react";
import { WINTER_RAIDS } from "@/server/data/raids";
import { getRaidGoldMode } from "@/app/lib/tasks/raid-reward-policy";

type Row = { id: string; name: string; earnsGold: boolean };
type Entry = { raid?: string; gold?: string; bound?: string };
export default function ManualRewards({characters, limited}: {characters: Row[]; limited: boolean}) {
    const [entries, setEntries] = useState<Record<string, Entry>>({});
    const designated = characters.filter(c => c.earnsGold).slice(0, 6);
    const rows = characters.map(c => {
        const mode = getRaidGoldMode(!limited || designated.includes(c), designated.length);
        const raids = [0,1].map(slot => entries[c.id + "-" + slot] ?? {});
        const gold = mode === "standard" ? raids.reduce((sum,e) => sum + Number(e.gold || 0), 0) : 0;
        const bound = mode === "none" ? 0 : raids.reduce((sum,e) => sum + Number(e.bound || 0), 0);
        return {...c, raids, mode, gold, bound};
    });
    const sum = (key: "gold" | "bound") => rows.reduce((total,row) => total + row[key], 0);
    return <section className="space-y-4 rounded-xl bg-[var(--surface-16181d)] p-5 text-sm">
        <h2 className="text-lg font-bold">주간 보상 직접 계산</h2>
        <div className="flex flex-wrap gap-4 font-bold text-indigo-200">
            <span>거래 가능 {sum("gold").toLocaleString()} G</span><span>귀속 {sum("bound").toLocaleString()} G</span>
            <span>합계 {(sum("gold") + sum("bound")).toLocaleString()} G</span>
        </div>
        {rows.map(row => <fieldset key={row.id} className="space-y-2 border-t border-gray-700 pt-3">
            <div className="flex justify-between"><strong>{row.name}</strong>
                <span>{row.mode === "none" ? "미지정" : row.mode === "character-bound" ? "캐릭터 귀속" : "골드 지정"} · {(row.gold + row.bound).toLocaleString()} G</span>
            </div>
            {row.mode !== "none" && row.raids.map((entry, slot) => {
                const id = row.id + "-" + slot;
                const update = (next: Entry) => setEntries(prev => ({...prev, [id]: next}));
                return <div key={id} className="grid grid-cols-3 gap-2">
                    <select aria-label={row.name + " 레이드 " + (slot+1)} className="min-w-0 rounded bg-[var(--surface-0f1014)] p-2" value={entry.raid ?? ""}
                        onChange={event => update({raid: event.target.value})}>
                        <option value="">레이드 선택</option>
                        {WINTER_RAIDS.map(name => <option key={name} disabled={row.raids[1-slot].raid === name}>{name}</option>)}
                    </select>
                    {(["gold","bound"] as const).map(key => <input key={key} inputMode="numeric"
                        className="min-w-0 rounded bg-[var(--surface-0f1014)] p-2 text-right disabled:opacity-40"
                        disabled={!entry.raid || (key === "gold" && row.mode !== "standard")}
                        aria-label={row.name + (slot+1) + key} placeholder={key === "gold" ? "거래 가능" : "귀속"}
                        value={key === "gold" && row.mode !== "standard" ? "" : entry[key] ?? ""}
                        onChange={event => update({...entry, [key]: event.target.value.replace(/\D/g,"")})}/>)}
                </div>;
            })}
        </fieldset>)}
    </section>;
}
