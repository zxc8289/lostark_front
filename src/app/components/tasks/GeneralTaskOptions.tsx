"use client";

import { useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { getDefaultTaskStatus, type GeneralTasksData } from "@/app/lib/tasks/general-task-utils";
import { getTaskGroups, readTaskLayout, type GeneralTaskLayout } from "@/app/lib/tasks/general-task-layout";
import { TaskDialog } from "./TaskDialog";
import { requestLimit, requestProgress, updateRequests, type RequestBonuses } from "@/app/lib/tasks/adventure-requests";

const applyStyle = "rounded-lg bg-[#5B69FF] text-white hover:bg-[#4a57e0] px-5 py-2.5 text-xs font-bold disabled:opacity-40";
const cancelStyle = "rounded-lg bg-[var(--overlay-ink)]/5 hover:bg-[var(--overlay-ink)]/10 px-4 py-2.5 text-xs font-semibold text-gray-300";

export function RequestDialog({ name, rosterKey, tasks, close, apply }: {
    name: string; rosterKey?: string; tasks: GeneralTasksData; close: () => void;
    apply: (bonuses: RequestBonuses, count?: number) => void;
}) {
    const current = requestProgress(tasks, name, rosterKey);
    const [bonuses, setBonuses] = useState<RequestBonuses>({ azena: current.azena, arke: current.arke });
    const [count, setCount] = useState<number>();
    const limit = requestLimit(bonuses);
    const completed = count ?? requestProgress(updateRequests(tasks, name, rosterKey, bonuses), name, rosterKey).completed;
    const otherOwner = current.owner && current.owner !== name ? current.owner : null;
    const toggle = (key: keyof RequestBonuses) => {
        const next = { ...bonuses, [key]: !bonuses[key] };
        setBonuses(next);
        if (count !== undefined) setCount(Math.min(count, requestLimit(next)));
    };
    return <TaskDialog title={name + " · 모험가 의뢰"} close={close} footer={<>
        <button type="button" className={cancelStyle} onClick={close}>취소</button>
        <button type="button" className={applyStyle} onClick={() => apply(bonuses, count)}>적용</button>
    </>}>
        <div className="grid grid-cols-2 gap-2">
            {(["azena", "arke"] as const).map(key => (
                <button key={key} type="button" aria-pressed={bonuses[key]} onClick={() => toggle(key)}
                    disabled={key === "arke" && !rosterKey}
                    className={`rounded-lg border px-3 py-2.5 text-left disabled:opacity-40 ${bonuses[key]
                        ? "border-[#5B69FF] bg-[#5B69FF]/10" : "border-[var(--overlay-ink)]/10 hover:bg-[var(--overlay-ink)]/5"}`}>
                    <span className="flex items-center justify-between text-xs font-bold">
                        {key === "azena" ? "아제나 +1" : "아르케 +1"}
                        {bonuses[key] && <Check size={15} className="text-[#7580ff]"/>}
                    </span>
                    <span className="mt-1 block text-[11px] text-gray-400">{key === "azena" ? "캐릭터" : "원정대 1명"}</span>
                </button>
            ))}
        </div>
        {otherOwner && <p className="text-xs text-gray-400">아르케 지정 · {otherOwner}{bonuses.arke && " → " + name}</p>}
        {!current.owner && current.sharedDone && <p className="text-xs text-gray-400">아르케 완료 · 캐릭터 미지정</p>}
        <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span>완료 횟수</span><span className="tabular-nums">{completed} / {limit}회</span>
            </div>
            <div className="flex gap-1 rounded-lg bg-[var(--surface-121418)] p-1">
                {Array.from({ length: limit + 1 }, (_, n) => (
                    <button key={n} type="button" aria-label={n + "회 완료"} aria-pressed={completed === n}
                        onClick={() => setCount(n)} className={`flex-1 rounded-md py-2 text-xs font-bold ${completed === n
                            ? "bg-[#5B69FF] text-white" : "text-gray-400 hover:bg-[var(--overlay-ink)]/5"}`}>{n}</button>
                ))}
            </div>
        </div>
    </TaskDialog>;
}

export function TaskLayoutDialog({ layout, close, apply }: {
    layout: GeneralTaskLayout; close: () => void; apply: (value: GeneralTaskLayout) => void;
}) {
    const [draft, setDraft] = useState(layout);
    const groups = getTaskGroups(draft);
    const hasColumns = draft.order.some(name => !draft.hidden.includes(name));
    return <TaskDialog title="숙제 표시 설정" close={close}
        error={hasColumns ? "" : "캐릭터 숙제를 한 개 이상 선택해 주세요."}
        footer={<>
            <button type="button" className="mr-auto flex items-center gap-1.5 text-xs text-gray-400 hover:text-white"
                onClick={() => setDraft(readTaskLayout())}><RotateCcw size={13}/>기본값</button>
            <button type="button" className={cancelStyle} onClick={close}>취소</button>
            <button type="button" className={applyStyle} disabled={!hasColumns} onClick={() => apply(draft)}>적용</button>
        </>}>
        {Object.entries(groups).map(([scope, names]) => (
            <section key={scope}>
                <h4 className="mb-2 text-xs font-bold text-gray-300">{scope}</h4>
                <div className="grid grid-cols-2 gap-1.5">
                    {names.map(name => {
                        const selected = !draft.hidden.includes(name);
                        const period = getDefaultTaskStatus(name).period === "DAILY" ? "일일" : "주간";
                        return <button type="button" key={name} aria-pressed={selected}
                            onClick={() => setDraft({ ...draft, hidden: selected
                                ? [...draft.hidden, name] : draft.hidden.filter(n => n !== name) })}
                            className={`flex items-center gap-1.5 rounded-lg border p-2.5 text-left text-xs transition-colors ${selected
                                ? "border-[#5B69FF]/40 bg-[#5B69FF]/10 text-white"
                                : "border-[var(--overlay-ink)]/10 text-gray-400 hover:bg-[var(--overlay-ink)]/5"}`}>
                            <span className={`shrink-0 grid h-4 w-4 place-items-center rounded-full ${selected
                                ? "bg-[#5B69FF] text-white" : "border border-[var(--overlay-ink)]/20"}`}>
                                {selected && <Check size={11} strokeWidth={3}/>}
                            </span>
                            <span className="break-keep font-medium">{name}</span>
                            <span className="ml-auto shrink-0 text-[10px] text-gray-400">{period}</span>
                        </button>;
                    })}
                </div>
            </section>
        ))}
    </TaskDialog>;
}

export function AccountTaskChecks({ accounts, names, tasks, toggle }: {
    accounts: { id: string; nickname: string }[]; names: string[]; tasks: GeneralTasksData;
    toggle: (key: string, name: string) => void;
}) {
    if (!names.length || !accounts.length) return null;
    const multiple = accounts.length > 1;
    return (
        <div className={`order-last flex w-full flex-wrap items-center gap-x-5 gap-y-2 text-xs ${multiple
            ? "border-t border-[var(--overlay-ink)]/10 pt-3" : "sm:order-none sm:ml-auto sm:w-auto sm:pl-3"}`}>
            {accounts.map(({ id, nickname }) => {
                const key = "@account:" + id;
                return <div key={key} role="group" aria-label={nickname + " 계정 숙제"} className="flex items-center gap-1.5">
                    {multiple && <span className="max-w-24 truncate text-gray-400" title={nickname}>{nickname}</span>}
                    {names.map(name => {
                        const done = !!tasks[key]?.[name]?.completedRuns;
                        const period = getDefaultTaskStatus(name).period === "DAILY" ? "일일" : "주간";
                        return <button key={name} type="button" aria-pressed={done}
                            title={`${nickname} · ${period} ${name}`} onClick={() => toggle(key, name)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 font-medium transition-colors ${done
                                ? "bg-[#5B69FF] text-white border-transparent"
                                : "border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/[.04] text-gray-300 hover:bg-[var(--overlay-ink)]/10"}`}>
                            <span className={`grid h-3.5 w-3.5 place-items-center rounded-full border ${done
                                ? "border-white/50" : "border-[var(--overlay-ink)]/25"}`}>
                                {done && <Check size={10} strokeWidth={3}/>}
                            </span>
                            {name}
                        </button>;
                    })}
                </div>;
            })}
        </div>
    );
}
