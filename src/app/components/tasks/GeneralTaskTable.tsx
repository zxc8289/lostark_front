"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { RosterCharacter } from "../AddAccount";
import {
    ChevronLeft,
    ChevronRight,
    GripVertical,
    ChevronDown,
    ChevronUp,
} from "lucide-react";
import {
    DndContext,
    type DragEndEvent,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    DragOverlay,
    closestCenter,
} from "@dnd-kit/core";
import {
    SortableContext,
    horizontalListSortingStrategy,
    verticalListSortingStrategy,
    useSortable,
    arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import CharacterInfoCell from "./CharacterInfoCell";
import { REQUEST, requestProgress, type RequestProgress } from "@/app/lib/tasks/adventure-requests";
// 🔥 유틸 함수 임포트
import { getTaskDisplayStatus, isTaskAvailable, type GeneralTaskStatus, type GeneralTasksData } from "@/app/lib/tasks/general-task-utils";
import type { CharacterTaskPrefs } from "@/app/lib/tasks/raid-prefs"; // 🔥 타입 추가

type Props = {
    roster: RosterCharacter[];
    taskColumns: string[];
    accountChecks: ReactNode;
    tasksByChar: GeneralTasksData;
    requestKeys: Map<string, string>;
    onEditRequests: (name: string) => void;
    prefsByChar: Record<string, CharacterTaskPrefs>;
    onToggleTask: (charName: string, taskName: string) => void;
    onOpenMemo: (charName: string, currentMemo: string) => void;
    onEdit: (character: RosterCharacter) => void;
    isDragEnabled?: boolean;
    rosterOrder?: string[];
    onReorderRoster?: (newOrder: string[]) => void;
    onReorderTasks?: (newOrder: string[]) => void;
    onUpdateRestGauge?: (charName: string, taskName: string) => void; // 🔥 휴식 게이지 직접 수정 함수
};

const CHAR_COL_WIDTH = "w-[140px] sm:w-[210px] min-w-[120px] sm:min-w-[180px]";
const TASK_COL_CLASS = "px-2 py-3 sm:py-4 whitespace-nowrap text-center";
const CHAR_ID_PREFIX = "char:";
const DESKTOP_MAX_VISIBLE = 7;
const EDGE_THRESHOLD_PX = 64;
const EDGE_FLIP_COOLDOWN_MS = 380;

function getNextEmptySeed(arr: string[]) {
    let max = -1;
    for (const id of arr) {
        if (!id.startsWith("__empty_")) continue;
        const n = Number(id.replace("__empty_", ""));
        if (Number.isFinite(n)) max = Math.max(max, n);
    }
    return max + 1;
}

function SortableHeader({ id, displayName, isBlank, isDragEnabled }: { id: string; displayName: string; isBlank?: boolean; isDragEnabled: boolean }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const dragListeners = isDragEnabled && !isBlank ? listeners : {};
    const dragAttributes = isDragEnabled && !isBlank ? attributes : {};

    const style: CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        cursor: isBlank ? "default" : (isDragEnabled ? (isDragging ? "grabbing" : "grab") : "default"),
    };

    return (
        <th ref={setNodeRef} style={style} {...dragAttributes} {...dragListeners} className={`${TASK_COL_CLASS} relative touch-none ${isBlank ? "border-dashed border-[var(--overlay-ink)]/5" : ""}`}>
            {isDragging && <div className="absolute inset-[2px] border-[2px] border-solid border-[#5B69FF] bg-[#5B69FF]/10 rounded-md pointer-events-none" />}
            <span className={isDragging ? "opacity-0" : "opacity-100"}>{isBlank ? "" : displayName}</span>
        </th>
    );
}

function getClientPoint(e: any): { x: number; y: number } | null {
    if (!e) return null;
    if (typeof e.clientX === "number" && typeof e.clientY === "number") return { x: e.clientX, y: e.clientY };
    const t = e.touches?.[0] ?? e.changedTouches?.[0];
    if (t && typeof t.clientX === "number" && typeof t.clientY === "number") return { x: t.clientX, y: t.clientY };
    return null;
}

function SortableCharacterRow({
    char, tasks, prefs, visibleTaskColumns, requests, onEditRequests, onEdit, onToggleTask, isDragEnabled, onOpenMemo, onUpdateRestGauge
}: {
    char: RosterCharacter; tasks: Record<string, GeneralTaskStatus> | undefined; prefs: CharacterTaskPrefs | undefined; visibleTaskColumns: string[];
    requests: RequestProgress; onEditRequests: Props["onEditRequests"];
    onEdit: (character: RosterCharacter) => void; onToggleTask: Props["onToggleTask"];
    isDragEnabled: boolean; onOpenMemo: Props["onOpenMemo"];
    onUpdateRestGauge?: Props["onUpdateRestGauge"];
}) {
    const rowId = `${CHAR_ID_PREFIX}${char.name}`;
    const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: rowId });

    const overStyle = isOver && !isDragging ? "bg-[var(--overlay-ink)]/10 ring-2 ring-inset ring-[#5B69FF]" : "";
    const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 };
    const dragListeners = isDragEnabled ? listeners : {};
    const dragAttributes = isDragEnabled ? attributes : {};

    return (
        <tr ref={setNodeRef} style={style} className={`hover:bg-[var(--overlay-ink)]/[0.02] transition-colors group ${overStyle}`}>
            <td
                {...dragAttributes}
                {...dragListeners}
                className={`h-[78px] sm:h-[88px] px-2 sm:px-3 py-1.5 sm:py-2 align-middle sticky left-0 z-10 border-r border-[var(--overlay-ink)]/5 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] bg-[var(--surface-111217)] group-hover:bg-[var(--surface-16181d)] ${isDragEnabled ? 'cursor-grab active:cursor-grabbing touch-none' : ''} ${CHAR_COL_WIDTH}`}
            >
                <CharacterInfoCell
                    char={char}
                    prefs={prefs}
                    onEdit={onEdit}
                    onOpenMemo={onOpenMemo}
                />
            </td>

            {visibleTaskColumns.map((taskName) => {
                if (taskName.startsWith("__empty_")) return <td key={taskName} className={TASK_COL_CLASS} />;
                if (!isTaskAvailable(taskName, char)) {
                    return <td key={taskName} className={TASK_COL_CLASS} title="아이템 레벨 1700부터 이용 가능">–</td>;
                }

                const status = getTaskDisplayStatus(taskName, tasks?.[taskName]);
                const hasRestGauge = status.hasRestGauge;
                const isRequest = taskName === REQUEST;
                const isChecked = isRequest ? requests.completed === requests.limit : status.completedRuns > 0;

                return (
                    <td
                        key={taskName}
                        className={`${TASK_COL_CLASS} align-middle relative h-[60px] sm:h-[72px]`}
                    >
                        <div className="relative w-full h-full">
                            {/* 체크박스: 셀의 가로/세로 정중앙 고정 */}
                            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center gap-1 sm:gap-1.5 w-max">
                                <button
                                    type="button"
                                    aria-pressed={isChecked}
                                    aria-label={char.name + " " + taskName + (isRequest ? (isChecked ? " 전체 취소" : " 전체 완료") : "")}
                                    title={isRequest ? (isChecked ? "전체 취소" : "전체 완료") : undefined}
                                    onClick={() => onToggleTask(char.name, taskName)}
                                    className={[
                                        "general-task-check w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-bold border transition-all duration-150 relative hover:scale-[1.1]",
                                        isChecked
                                            ? "bg-[#5B69FF] text-white border-transparent"
                                            : "bg-[var(--overlay-ink)]/5 text-white/30 border-[var(--overlay-ink)]/20 hover:border-[var(--overlay-ink)]/40 hover:bg-[var(--overlay-ink)]/10"
                                    ].join(" ")}
                                >
                                    {isChecked && (
                                        <svg
                                            viewBox="0 0 20 20"
                                            className="h-3 w-3 sm:h-4 sm:w-4"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth={2}
                                        >
                                            <path
                                                d="M5 10l3 3 7-7"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </svg>
                                    )}
                                </button>
                                {isRequest && (
                                    <button type="button" title="의뢰 횟수 및 축복 설정"
                                        aria-label={`${char.name} 의뢰 ${requests.completed}/${requests.limit}회 · 횟수 및 축복 설정`}
                                        onClick={() => onEditRequests(char.name)}
                                        className="inline-flex h-6 items-center gap-0.5 rounded-md bg-[var(--overlay-ink)]/5 px-1 text-[10px] font-semibold tabular-nums text-gray-300 hover:bg-[var(--overlay-ink)]/10 sm:text-[11px]">
                                        {requests.completed}/{requests.limit}<ChevronDown size={11} className="text-gray-400"/>
                                    </button>
                                )}
                            </div>

                            {/* 게이지바: 체크박스 중앙 기준 아래 고정, 공간 차지 X */}
                            {hasRestGauge && (
                                <button
                                    type="button"
                                    className="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[17px] sm:translate-y-[20px] flex flex-col items-end gap-[2px] sm:gap-[3px] cursor-pointer hover:bg-[var(--overlay-ink)]/5 px-1 py-0.5 rounded-md transition-colors"
                                    onClick={() => onUpdateRestGauge?.(char.name, taskName)}
                                    aria-label={char.name + " " + taskName + " 휴식 게이지 " + status.restGauge + " / 10 수정"}
                                    title="클릭하여 휴식 게이지 수정"
                                >
                                    <div className="flex gap-[2px] sm:gap-[3px]">
                                        {[...Array(5)].map((_, i) => {
                                            const barMax = (i + 1) * 2;
                                            const barMin = i * 2;
                                            const isFilled = status.restGauge >= barMax;
                                            const isPartial = status.restGauge >= barMin + 0.5 && status.restGauge < barMax;

                                            return (
                                                <div
                                                    key={i}
                                                    className={`h-[3px] sm:h-[4px] w-[10px] sm:w-[12px] rounded-full transition-colors ${isFilled
                                                        ? "bg-[#4ade80]"
                                                        : isPartial
                                                            ? "bg-[#4ade80]/40"
                                                            : "bg-[var(--surface-2a2d36)]"
                                                        }`}
                                                />
                                            );
                                        })}
                                    </div>

                                    <span className="text-[9px] sm:text-[10px] font-medium leading-none tracking-tight text-gray-500">
                                        {status.restGauge}/10
                                    </span>
                                </button>
                            )}
                        </div>
                    </td>
                );
            })}
        </tr>
    );
}

export default function GeneralTaskTable({
    roster, taskColumns, accountChecks, tasksByChar, requestKeys, onEditRequests, prefsByChar, onToggleTask, onOpenMemo, onEdit, isDragEnabled = false, rosterOrder, onReorderRoster, onReorderTasks, onUpdateRestGauge
}: Props) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [maxVisible, setMaxVisible] = useState(DESKTOP_MAX_VISIBLE);
    const [startIndex, setStartIndex] = useState(0);
    const [isSortDesc, setIsSortDesc] = useState(true);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [dragKind, setDragKind] = useState<"task" | "char" | null>(null);
    const [localRosterOrder, setLocalRosterOrder] = useState<string[]>([]);

    const pointerSensor = useSensor(PointerSensor, { activationConstraint: { distance: 5 } });
    const touchSensor = useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } });
    const sensors = useSensors(pointerSensor, touchSensor);
    const lastFlipRef = useRef(0);
    const pointerRef = useRef<{ x: number; y: number } | null>(null);

    const defaultSortedRoster = useMemo(() => [...roster].sort((a, b) => (b.itemLevelNum ?? 0) - (a.itemLevelNum ?? 0)), [roster]);

    useEffect(() => {
        if (rosterOrder && rosterOrder.length > 0) return;
        const allNames = new Set(roster.map((c) => c.name));
        const defaultNames = defaultSortedRoster.map((c) => c.name);
        setLocalRosterOrder((prev) => {
            const base = prev.length > 0 ? prev : defaultNames;
            const filtered = base.filter((n) => allNames.has(n));
            const missing = defaultNames.filter((n) => !filtered.includes(n));
            return [...filtered, ...missing];
        });
    }, [roster, rosterOrder, defaultSortedRoster]);

    const rosterByName = useMemo(() => {
        const m = new Map<string, RosterCharacter>();
        for (const c of roster) m.set(c.name, c);
        return m;
    }, [roster]);

    const rosterOrderToUse = useMemo(() => {
        const allNames = new Set(roster.map((c) => c.name));
        const defaultNames = defaultSortedRoster.map((c) => c.name);
        const base = rosterOrder && rosterOrder.length > 0 ? rosterOrder : localRosterOrder.length > 0 ? localRosterOrder : defaultNames;
        const filtered = base.filter((n) => allNames.has(n));
        const missing = defaultNames.filter((n) => !filtered.includes(n));
        return [...filtered, ...missing];
    }, [roster, rosterOrder, localRosterOrder, defaultSortedRoster]);

    const orderedRoster = useMemo(() => rosterOrderToUse.map((name) => rosterByName.get(name)).filter(Boolean) as RosterCharacter[], [rosterOrderToUse, rosterByName]);
    const rowIds = useMemo(() => rosterOrderToUse.map((name) => `${CHAR_ID_PREFIX}${name}`), [rosterOrderToUse]);

    const handleSortCharacters = () => {
        const nextDesc = !isSortDesc;
        setIsSortDesc(nextDesc);
        const sorted = [...orderedRoster].sort((a, b) => {
            const aLevel = a.itemLevelNum ?? 0, bLevel = b.itemLevelNum ?? 0;
            return nextDesc ? bLevel - aLevel : aLevel - bLevel;
        });
        const newOrder = sorted.map(c => c.name);
        setLocalRosterOrder(newOrder);
        if (onReorderRoster) onReorderRoster(newOrder);
    };

    useEffect(() => {
        const updateMaxVisible = () => {
            const width = window.innerWidth;
            if (width < 640) setMaxVisible(2);
            else if (width < 1024) setMaxVisible(3);
            else if (width < 1760) setMaxVisible(5);
            else setMaxVisible(7);
        };
        updateMaxVisible();
        window.addEventListener("resize", updateMaxVisible);
        return () => window.removeEventListener("resize", updateMaxVisible);
    }, []);

    const displayColumns = useMemo(() => {
        const cols = [...taskColumns];
        const remainder = cols.length % maxVisible;
        if (cols.length === 0 || remainder !== 0) {
            const needed = cols.length === 0 ? maxVisible : maxVisible - remainder;
            let seed = getNextEmptySeed(cols);
            for (let i = 0; i < needed; i++) cols.push(`__empty_${seed++}`);
        }
        return cols;
    }, [taskColumns, maxVisible]);

    useEffect(() => {
        setStartIndex(0);
    }, [taskColumns.length, maxVisible]);

    const visibleTaskColumns = useMemo(() => displayColumns.slice(startIndex, startIndex + maxVisible), [displayColumns, startIndex, maxVisible]);
    const canScrollLeft = startIndex > 0;
    const canScrollRight = startIndex + maxVisible < displayColumns.length;

    useEffect(() => {
        if (dragKind !== "task") return;
        const onMove = (e: PointerEvent) => { pointerRef.current = { x: e.clientX, y: e.clientY }; };
        window.addEventListener("pointermove", onMove, { passive: true });
        return () => { window.removeEventListener("pointermove", onMove); pointerRef.current = null; };
    }, [dragKind]);

    useEffect(() => {
        if (dragKind !== "task") return;
        const tick = () => {
            const p = pointerRef.current; const el = rootRef.current;
            if (!p || !el) return;
            const rect = el.getBoundingClientRect();
            if (p.y < rect.top || p.y > rect.bottom) return;
            const now = Date.now();
            if (now - lastFlipRef.current < EDGE_FLIP_COOLDOWN_MS) return;

            const leftDist = p.x - rect.left;
            const rightDist = rect.right - p.x;
            if (leftDist <= EDGE_THRESHOLD_PX) {
                setStartIndex((v) => { const next = v > 0 ? Math.max(0, v - maxVisible) : v; if (next !== v) lastFlipRef.current = now; return next; });
                return;
            }
            if (rightDist <= EDGE_THRESHOLD_PX) {
                setStartIndex((v) => { const next = v + maxVisible < displayColumns.length ? v + maxVisible : v; if (next !== v) lastFlipRef.current = now; return next; });
            }
        };
        tick();
        const t = window.setInterval(tick, 120);
        return () => window.clearInterval(t);
    }, [dragKind, maxVisible, displayColumns.length]);

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        setDragKind(null); setActiveId(null);
        if (!over) return;
        const activeKey = String(active.id); const overKey = String(over.id);
        if (activeKey === overKey) return;

        if (activeKey.startsWith(CHAR_ID_PREFIX) && overKey.startsWith(CHAR_ID_PREFIX)) {
            const activeName = activeKey.slice(CHAR_ID_PREFIX.length);
            const overName = overKey.slice(CHAR_ID_PREFIX.length);
            const oldIndex = rosterOrderToUse.indexOf(activeName);
            const newIndex = rosterOrderToUse.indexOf(overName);
            if (oldIndex === -1 || newIndex === -1) return;
            const newOrder = [...rosterOrderToUse];
            newOrder[oldIndex] = overName; newOrder[newIndex] = activeName;
            if (!(rosterOrder && rosterOrder.length > 0)) setLocalRosterOrder(newOrder);
            onReorderRoster?.(newOrder);
            return;
        }

        if (!activeKey.startsWith(CHAR_ID_PREFIX) && !overKey.startsWith(CHAR_ID_PREFIX)) {
            const oldIndex = taskColumns.indexOf(activeKey);
            const newIndex = taskColumns.indexOf(overKey);
            if (oldIndex !== -1 && newIndex !== -1 && onReorderTasks) {
                onReorderTasks(arrayMove(taskColumns, oldIndex, newIndex));
            }
        }
    };

    const first = orderedRoster[0];
    const activeIsTask = !!activeId && !activeId.startsWith(CHAR_ID_PREFIX) && !activeId.startsWith("__empty_");
    const activeIsChar = !!activeId && activeId.startsWith(CHAR_ID_PREFIX);
    const activeChar = useMemo(() => activeId && activeId.startsWith(CHAR_ID_PREFIX) ? rosterByName.get(activeId.slice(CHAR_ID_PREFIX.length)) ?? null : null, [activeId, rosterByName]);
    if (!orderedRoster.length) return null;

    return (
        <div ref={rootRef} className="bg-[var(--surface-16181d)] rounded-sm relative">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => {
                const id = String(e.active.id);
                setActiveId(id);
                if (id.startsWith(CHAR_ID_PREFIX)) setDragKind("char");
                else { setDragKind("task"); const pt = getClientPoint((e as any).activatorEvent); if (pt) pointerRef.current = pt; }
            }} onDragEnd={handleDragEnd} onDragCancel={() => { setDragKind(null); setActiveId(null); }}>

                <div className="flex flex-wrap items-center gap-y-2.5 px-5 py-[17px]">
                    <div className="min-w-0 py-[2px]">
                        <div className="flex items-center gap-2">
                            <span className="block truncate max-w-[100px] sm:max-w-[300px] font-semibold text-sm sm:text-xl" title={first.name}>{first.name}</span>
                            <span className="text-gray-400 text-[11px] sm:text-sm">
                                {first.itemLevel ? `Lv. ${first.itemLevel}` : "Lv. -"}
                                {first.className && <span className="hidden sm:inline"> / {first.className}</span>}
                            </span>
                        </div>
                    </div>
                    {accountChecks}
                    <div className="ml-auto flex items-center gap-3 sm:gap-4 text-[10px] sm:text-[11px] text-gray-400 empty:hidden">
                        {displayColumns.length > maxVisible && (
                            <div className="flex items-center gap-2 relative pl-3 sm:pl-4 before:content-[''] before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:w-[1px] before:h-5 sm:before:h-6 before:bg-[var(--overlay-ink)]/10">
                                <span className="pr-1.5 font-medium tracking-wider tabular-nums">
                                    <span className="text-gray-300">{startIndex + 1}</span> – <span className="text-gray-300">{Math.min(taskColumns.length, startIndex + maxVisible)}</span> / {taskColumns.length}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <button disabled={!canScrollLeft} onClick={() => setStartIndex((v) => Math.max(0, v - maxVisible))} className="h-6 w-6 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-full border border-[var(--overlay-ink)]/15 bg-[var(--overlay-ink)]/5 text-gray-300/90 hover:bg-[var(--overlay-ink)]/10 hover:text-white hover:border-[var(--overlay-ink)]/30 disabled:opacity-30 disabled:pointer-events-none transition-all duration-200"><ChevronLeft className="w-3 h-3 sm:w-4 sm:h-4" strokeWidth={2.5} /></button>
                                    <button disabled={!canScrollRight} onClick={() => setStartIndex((v) => v + maxVisible)} className="h-6 w-6 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-full border border-[var(--overlay-ink)]/15 bg-[var(--overlay-ink)]/5 text-gray-300/90 hover:bg-[var(--overlay-ink)]/10 hover:text-white hover:border-[var(--overlay-ink)]/30 disabled:opacity-30 disabled:pointer-events-none transition-all duration-200"><ChevronRight className="w-3 h-3 sm:w-4 sm:h-4" strokeWidth={2.5} /></button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div className="w-full overflow-hidden rounded-b-md border border-t-0 border-[var(--overlay-ink)]/10 bg-[var(--surface-111217)]">
                    <div className="overflow-x-auto">
                        <table className="w-full text-center text-[11px] sm:text-sm text-gray-400 border-collapse table-fixed">
                            <thead className="bg-[var(--surface-1e222b)] text-gray-200 uppercase text-[10px] sm:text-[13px] font-semibold select-none">
                                <tr>
                                    <th onClick={handleSortCharacters} className={`px-3 py-3 sm:py-4 text-center sticky left-0 bg-[var(--surface-1e222b)] border-r border-[var(--overlay-ink)]/5 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] ${CHAR_COL_WIDTH} cursor-pointer hover:bg-[var(--surface-252a36)] transition-colors group`} title="클릭하여 아이템 레벨순 정렬">
                                        <div className="flex items-center justify-center gap-1.5 pl-1">
                                            <span>캐릭터</span>
                                            <div className="text-gray-500 group-hover:text-gray-300 transition-colors">{isSortDesc ? <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <ChevronUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}</div>
                                        </div>
                                    </th>
                                    <SortableContext items={visibleTaskColumns} strategy={horizontalListSortingStrategy}>
                                        {visibleTaskColumns.map((col) => <SortableHeader key={col} id={col} displayName={col} isBlank={col.startsWith("__empty_")} isDragEnabled={isDragEnabled} />)}
                                    </SortableContext>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--overlay-ink)]/5">
                                <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
                                    {orderedRoster.map((char) => (
                                        <SortableCharacterRow
                                            key={char.name} char={char}
                                            tasks={tasksByChar[char.name]}
                                            prefs={prefsByChar[char.name]}
                                            visibleTaskColumns={visibleTaskColumns}
                                            requests={requestProgress(tasksByChar, char.name, requestKeys.get(char.name))}
                                            onEditRequests={onEditRequests}
                                            onEdit={onEdit} onToggleTask={onToggleTask} isDragEnabled={isDragEnabled} onOpenMemo={onOpenMemo}
                                            onUpdateRestGauge={onUpdateRestGauge} // 🔥 함수 내려주기
                                        />
                                    ))}
                                </SortableContext>
                            </tbody>
                        </table>
                    </div>

                    <DragOverlay>
                        {activeIsTask ? (
                            <div className={`${TASK_COL_CLASS} flex items-center justify-center bg-[var(--surface-1e222b)] text-gray-200 uppercase text-[10px] sm:text-xs font-semibold border-[2px] border-solid border-[#5B69FF] shadow-2xl rounded-md cursor-grabbing m-0 box-border`}>
                                {activeId as string}
                            </div>
                        ) : activeIsChar && activeChar ? (
                            <div className="px-3 py-2 bg-[var(--surface-1e222b)] text-gray-200 border-[2px] border-solid border-[#5B69FF] shadow-2xl rounded-md cursor-grabbing">
                                <div className="flex items-center gap-2">
                                    <GripVertical className="w-4 h-4 text-gray-300/80" />
                                    <span className="font-semibold text-sm">{activeChar.name}</span>
                                    <span className="text-gray-400 text-[11px]">{activeChar.itemLevel ? `Lv. ${activeChar.itemLevel}` : "Lv. -"}{activeChar.className ? ` / ${activeChar.className}` : ""}</span>
                                </div>
                            </div>
                        ) : null}
                    </DragOverlay>
                </div>
            </DndContext>
        </div>
    );
}
