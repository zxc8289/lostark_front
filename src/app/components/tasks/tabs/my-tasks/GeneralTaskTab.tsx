"use client";

import RaidSetupFields from "@/app/components/tasks/RaidSetupOptions";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useMyTasksCtx } from "@/app/my-tasks/MyTasksContext";
import { useGlobalWebSocket } from "@/app/components/WebSocketProvider";
import { Check, RefreshCcw, Settings, SlidersHorizontal, X } from "lucide-react";
import GeneralTaskTable from "../../GeneralTaskTable";
import { AccountTaskChecks, RequestDialog, TaskLayoutDialog } from "../../GeneralTaskOptions";
import { REQUEST, requestRosterKeys, toggleRequests, updateRequests } from "@/app/lib/tasks/adventure-requests";
import { getTaskGroups, readTaskLayout, reorderVisibleTasks, type GeneralTaskLayout } from "@/app/lib/tasks/general-task-layout";
import {
    calculateAllGeneralTasks,
    clampRequestRest, toggleGeneralTask,
    initializeRequestRest,
    getDefaultTaskStatus,
    isRestGaugeTask,

    GeneralTasksData,
    LocalGeneralStorage,
} from "@/app/lib/tasks/general-task-utils";

const LOCAL_STORAGE_KEY = "loa_general_tasks";
const LOCAL_LAYOUT_KEY = "loa_general_task_layout";

const REST_GAUGE_OPTIONS = Array.from({ length: 21 }, (_, i) => i / 2);

type RestGaugeEditorTarget = {
    charName: string;
    taskName: string;
};

const normalizeLastUpdated = (value: unknown): number => {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === "string") {
        const parsed = new Date(value).getTime();
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return Date.now();
};

export default function GeneralTaskTab() {
    const {
        visibleRoster, currentActiveAccount, accounts,
        isDragEnabled,
        setRosterOrder,
        usingDemo,
        isAllView,
        setShowAllViewWarning,
        showInitialLoading,
        handleMyRefreshAccount,
        isRefreshing,
        setAutoSetupConfirmOpen,
        showAutoSetupSettings,
        setShowAutoSetupSettings,
        raidSetup,
        effectiveHasRoster,
        setIsCharSettingOpen,
        effectivePrefsByChar,
        setEditingChar,
        setMemoTarget,
    } = useMyTasksCtx();

    const { data: session, status } = useSession();
    const isAuthed = status === "authenticated" && !usingDemo;
    const user = session?.user as { id?: string; userId?: string; email?: string } | undefined;
    const userId = user?.id || user?.userId;
    const storageOwner = isAuthed ? "user:" + (userId ?? user?.email) : "local";

    const { ws, sendMessage } = useGlobalWebSocket() || {};

    const [layout, setLayout] = useState(() => readTaskLayout());
    const [editingLayout, setEditingLayout] = useState(false);
    const [editingRequests, setEditingRequests] = useState<string | null>(null);
    const shownAccounts = isAllView ? accounts : currentActiveAccount ? [currentActiveAccount] : [];
    const requestKeys = requestRosterKeys(shownAccounts);
    const [layoutError, setLayoutError] = useState(false);
    const groups = getTaskGroups(layout);
    const isVisible = (name: string) => !layout.hidden.includes(name);
    const taskColumns = groups.캐릭터.filter(isVisible);

    const [tasksByChar, setTasksByChar] = useState<GeneralTasksData>({});
    const [loadError, setLoadError] = useState(false);
    const [saveError, setSaveError] = useState(false);
    const lastUpdate = useRef(Date.now());
    const queue = useRef(Promise.resolve());
    const [loadedOwner, setLoadedOwner] = useState<string | null>(null);
    const isLoaded = loadedOwner === storageOwner;

    const [restGaugeEditor, setRestGaugeEditor] =
        useState<RestGaugeEditorTarget | null>(null);

    const saveLayout = (value: GeneralTaskLayout) => {
        setLayout(value);
        setEditingLayout(false);
        queue.current = queue.current.then(async () => {
            if (isAuthed) {
                const response = await fetch("/api/general-tasks", {
                    method: "PATCH", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(value),
                });
                if (!response.ok) throw new Error("Layout save failed");
            } else {
                localStorage.setItem(LOCAL_LAYOUT_KEY, JSON.stringify(value));
            }
            setLayoutError(false);
        }).catch(() => setLayoutError(true));
    };

    const saveTasks = useCallback(
        async (newTasks: GeneralTasksData) => {
            const now = Date.now();

            lastUpdate.current = now;
            setTasksByChar(newTasks);

            if (isAuthed) {
                queue.current = queue.current.then(async () => {
                    const response = await fetch("/api/general-tasks", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            lastUpdated: now,
                            tasks: newTasks,
                        }),
                    });
                    if (!response.ok) throw new Error("Save failed");
                    setSaveError(false);

                    if (userId && sendMessage) {
                        sendMessage({
                            type: "generalTaskUpdate",
                            userId,
                            tasksByChar: newTasks,
                        });
                    }
                }).catch(() => setSaveError(true));
            } else {
                localStorage.setItem(
                    LOCAL_STORAGE_KEY,
                    JSON.stringify({
                        lastUpdated: now,
                        tasks: newTasks,
                    })
                );
            }
        },
        [isAuthed, userId, sendMessage]
    );

    useEffect(() => {
        if (!ws || !isAuthed || !userId) return;

        const handleMessage = (event: MessageEvent) => {
            try {
                const msg = JSON.parse(event.data);

                if (
                    msg.type === "generalTaskUpdate" &&
                    msg.userId === userId
                ) {
                    lastUpdate.current = Date.now();
                    setTasksByChar(msg.tasksByChar);
                }
            } catch (e) {
                console.error("General task websocket parse error", e);
            }
        };

        ws.addEventListener("message", handleMessage);

        return () => {
            ws.removeEventListener("message", handleMessage);
        };
    }, [ws, isAuthed, userId]);

    useEffect(() => {
        if (status === "loading") return;

        let cancelled = false;
        setLoadedOwner(null);
        setLoadError(false);
        setSaveError(false);
        setRestGaugeEditor(null);
        setLayoutError(false);
        setEditingLayout(false);
        setEditingRequests(null);
        const loadData = async () => {
            let raw;
            if (isAuthed) {
                const response = await fetch("/api/general-tasks", {cache: "no-store"});
                if (!response.ok) throw new Error("Load failed");
                raw = await response.json();
            } else {
                const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
                raw = saved ? JSON.parse(saved) : {tasks: {}, lastUpdated: Date.now()};
            }
            if (cancelled) return;
            if (!raw?.tasks || Array.isArray(raw.tasks) || typeof raw.tasks !== "object") throw new Error("Invalid tasks");
            const saved: LocalGeneralStorage = {
                lastUpdated: normalizeLastUpdated(raw.lastUpdated ?? raw.updatedAt ?? raw.updated_at),
                tasks: raw.tasks,
            };
            const updated = calculateAllGeneralTasks(saved);
            if (isAuthed) setLayout(readTaskLayout(raw.layout));
            else {
                try { setLayout(readTaskLayout(JSON.parse(localStorage.getItem(LOCAL_LAYOUT_KEY) ?? "null"))); }
                catch { setLayout(readTaskLayout()); }
            }
            lastUpdate.current = updated.lastUpdated;
            setTasksByChar(updated.tasks);
            if (!isAuthed && updated !== saved) localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
            setLoadedOwner(storageOwner);
        };
        loadData().catch(() => { if (!cancelled) setLoadError(true); });
        return () => { cancelled = true; };
    }, [isAuthed, status, storageOwner]);

    useEffect(() => {
        // Covers offline rosters and characters newly added while this tab stays mounted.
        if (status === "loading" || !isLoaded || loadError || showInitialLoading || usingDemo) return;
        const saved = calculateAllGeneralTasks({ lastUpdated: lastUpdate.current, tasks: tasksByChar });
        const initialized = initializeRequestRest(saved, currentActiveAccount?.summary?.roster ?? []);
        if (initialized !== saved) void saveTasks(initialized.tasks);
    }, [status, isLoaded, loadError, showInitialLoading, usingDemo, currentActiveAccount, tasksByChar, saveTasks]);

    useEffect(() => {
        if (!isLoaded || loadError) return;
        const refresh = () => {
            const saved = { lastUpdated: lastUpdate.current, tasks: tasksByChar };
            const updated = calculateAllGeneralTasks(saved);
            if (updated !== saved) {
                setEditingRequests(null);
                void saveTasks(updated.tasks);
            }
        };
        const timer = window.setInterval(refresh, 30000);
        window.addEventListener("focus", refresh);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener("focus", refresh);
        };
    }, [isLoaded, loadError, tasksByChar, saveTasks]);

    const handleToggleTask = (charName: string, taskName: string) => {
        const latest = calculateAllGeneralTasks({ lastUpdated: lastUpdate.current, tasks: tasksByChar }).tasks;
        if (taskName === REQUEST) {
            void saveTasks(toggleRequests(latest, charName, requestKeys.get(charName)));
            return;
        }
        const charTasks = latest[charName] ?? {};
        void saveTasks({
            ...latest,
            [charName]: {
                ...charTasks,
                [taskName]: toggleGeneralTask(taskName, charTasks[taskName]),
            },
        });
    };

    const handleOpenRestGaugeEditor = (
        charName: string,
        taskName: string,
    ) => {
        if (!isRestGaugeTask(taskName)) return;

        setRestGaugeEditor({
            charName,
            taskName,
        });
    };

    const handleApplyRestGauge = (newGauge: number) => {
        if (!restGaugeEditor) return;

        const { charName, taskName } = restGaugeEditor;

        const latest = calculateAllGeneralTasks({ lastUpdated: lastUpdate.current, tasks: tasksByChar }).tasks;
        const charTasks = latest[charName] || {};
        const currentTask =
            charTasks[taskName] || getDefaultTaskStatus(taskName);

        const normalizedGauge = clampRequestRest(newGauge);

        const newTasks: GeneralTasksData = {
            ...latest,
            [charName]: {
                ...charTasks,
                [taskName]: {
                    ...currentTask,
                    restGauge: normalizedGauge,

                    runs: currentTask.runs?.map(run => ({ ...run, used: 0 })),
                    usedRestGauge: 0,
                },
            },
        };

        saveTasks(newTasks);
        setRestGaugeEditor(null);
    };

    const isDataLoading = status === "loading" || !isLoaded || showInitialLoading;

    if (loadError) return <p role="alert" className="p-4 text-amber-300">기존 기록을 불러오지 못해 저장을 중단했습니다. 새로고침 후 다시 시도하세요.</p>;
    if (isDataLoading) {
        return (
            <div className="w-full flex flex-col gap-4">
                <div className="bg-[var(--surface-16181d)] rounded-none mb-[2px] sm:rounded-sm border-x-0 px-4 sm:px-5 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                    <div className="font-semibold text-[10.5px] sm:text-[17px] pr-0.5 sm:pr-1">
                        일일 및 주간 숙제
                    </div>

                    <div className="flex flex-row flex-wrap gap-2 sm:gap-3 items-center">
                        <div className="h-9 w-9 rounded-lg bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 animate-pulse" />
                        <div className="h-9 w-[92px] rounded-lg bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 animate-pulse" />
                        <div className="h-9 w-[72px] rounded-md bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 animate-pulse" />
                        <div className="h-9 w-[96px] rounded-md bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 animate-pulse" />
                    </div>
                </div>

                <TaskTableOnlySkeleton />
            </div>
        );
    }

    if (!visibleRoster || visibleRoster.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-14 rounded-xl bg-[var(--overlay-ink)]/[0.02]">
                <Check className="h-14 w-14 text-emerald-400 mb-2" />
                <h3 className="text-gray-200 font-bold">
                    캐릭터를 먼저 등록해주세요!
                </h3>
            </div>
        );
    }

    const editingTask =
        restGaugeEditor
            ? tasksByChar[restGaugeEditor.charName]?.[restGaugeEditor.taskName]
            : null;

    const editingGauge = clampRequestRest(editingTask?.restGauge ?? 0);

    return (
        <div className="w-full flex flex-col gap-4">
            <div className="bg-[var(--surface-16181d)] rounded-none mb-[2px] sm:rounded-sm border-x-0 px-4 sm:px-5 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
                <div className="font-semibold text-[10.5px] sm:text-[17px] pr-0.5 sm:pr-1">
                    일일 및 주간 숙제
                </div>

                <div className="flex flex-row flex-wrap gap-2 sm:gap-3 items-center">
                    {!usingDemo && (
                        <button
                            onClick={() => {
                                if (isAllView) {
                                    setShowAllViewWarning(true);
                                    return;
                                }

                                handleMyRefreshAccount();
                            }}
                            disabled={isRefreshing}
                            className={`p-2 rounded-lg transition-colors ${isRefreshing
                                ? "text-indigo-400 cursor-not-allowed"
                                : isAllView
                                    ? "text-gray-600 opacity-50 cursor-pointer"
                                    : "text-gray-400 hover:text-white hover:bg-[var(--overlay-ink)]/5"
                                }`}
                            title="계정 정보 업데이트"
                        >
                            <RefreshCcw
                                className={`w-5 h-5 ${isRefreshing ? "animate-spin" : ""
                                    }`}
                            />
                        </button>
                    )}

                    <button type="button" title="숙제 표시 설정" aria-label="숙제 표시 설정"
                        onClick={() => { setShowAutoSetupSettings(false); setEditingLayout(true); }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/[.04] p-2 sm:px-3 text-sm font-medium hover:bg-[var(--overlay-ink)]/5">
                        <SlidersHorizontal size={15}/><span className="hidden sm:inline">표시 설정</span>
                    </button>
                    <div className="relative flex items-center">
                        <button
                            onClick={() => {
                                if (isAllView) {
                                    setShowAllViewWarning(true);
                                    return;
                                }

                                setAutoSetupConfirmOpen(true);
                            }}
                            className={`relative group flex items-center justify-center py-2 px-6 rounded-lg bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 text-xs sm:text-sm font-medium transition-all duration-200 ${isAllView
                                ? "text-gray-600 opacity-50 cursor-pointer"
                                : "hover:bg-[var(--overlay-ink)]/5 hover:border-[var(--overlay-ink)]/20 text-white"
                                }`}
                        >
                            <span>자동 세팅</span>

                            {!isAllView && (
                                <div
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowAutoSetupSettings(
                                            !showAutoSetupSettings
                                        );
                                    }}
                                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-[var(--overlay-ink)]/10 transition-colors duration-200 cursor-pointer"
                                    title="자동 세팅 설정"
                                >
                                    <Settings className="w-3.5 h-3.5" />
                                </div>
                            )}
                        </button>

                        {showAutoSetupSettings && (
                            <div className="absolute top-full left-0 mt-2 w-56 p-4 rounded-xl bg-[var(--surface-1e2028)] border border-[var(--overlay-ink)]/10 shadow-[0_10px_40px_rgba(0,0,0,0.7)] z-[100] animate-in fade-in slide-in-from-top-2 duration-200">
                                <div className="flex items-center justify-between mb-3">
                                    <h4 className="text-xs font-bold text-white">
                                        자동 세팅 설정
                                    </h4>

                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowAutoSetupSettings(false);
                                        }}
                                        className="text-gray-400 hover:text-white"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <RaidSetupFields roster={currentActiveAccount?.summary?.roster ?? []} setup={raidSetup} />

                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setAutoSetupConfirmOpen(true);
                                        setShowAutoSetupSettings(false);
                                    }}
                                    className="w-full py-2 bg-[#5B69FF] hover:bg-[#4A57E6] text-white text-[11px] font-bold rounded-lg transition-colors"
                                >
                                    적용하기
                                </button>

                                <div className="absolute -top-1.5 left-16 w-3 h-3 bg-[var(--surface-1e2028)] border-t border-l border-[var(--overlay-ink)]/10 rotate-45" />
                            </div>
                        )}
                    </div>


                    <button
                        onClick={() => {
                            if (isAllView) {
                                setShowAllViewWarning(true);
                                return;
                            }

                            setIsCharSettingOpen(true);
                        }}
                        disabled={!effectiveHasRoster}
                        className={`inline-flex items-center justify-center py-2 px-3 sm:px-4 rounded-md bg-[var(--overlay-ink)]/[.04] border border-[var(--overlay-ink)]/10 text-xs sm:text-sm font-medium transition-colors ${isAllView
                            ? "text-gray-600 opacity-50 cursor-pointer"
                            : "hover:bg-[var(--overlay-ink)]/5 text-white disabled:opacity-50"
                            }`}
                    >
                        캐릭터 설정
                    </button>
                </div>
            </div>

            {saveError && <button type="button" className="p-3 text-amber-300" onClick={() => saveTasks(tasksByChar)}>저장 실패 · 다시 저장</button>}
            {layoutError && <button type="button" className="p-3 text-amber-300" onClick={() => saveLayout(layout)}>표시 설정 저장 실패 · 다시 저장</button>}
            {editingLayout && <TaskLayoutDialog layout={layout} close={() => setEditingLayout(false)} apply={saveLayout}/>}
            {editingRequests && <RequestDialog name={editingRequests} rosterKey={requestKeys.get(editingRequests)}
                tasks={tasksByChar} close={() => setEditingRequests(null)}
                apply={(bonuses, count) => {
                    const saved = { lastUpdated: lastUpdate.current, tasks: tasksByChar };
                    const latest = calculateAllGeneralTasks(saved);
                    void saveTasks(updateRequests(latest.tasks, editingRequests, requestKeys.get(editingRequests),
                        bonuses, latest === saved ? count : undefined));
                    setEditingRequests(null);
                }}/>}
            <GeneralTaskTable
                roster={visibleRoster}
                taskColumns={taskColumns}
                accountChecks={<AccountTaskChecks accounts={shownAccounts} names={groups.계정.filter(isVisible)}
                    tasks={tasksByChar} toggle={handleToggleTask}/>}
                tasksByChar={tasksByChar}
                requestKeys={requestKeys}
                onEditRequests={setEditingRequests}
                prefsByChar={effectivePrefsByChar}
                onToggleTask={handleToggleTask}
                onOpenMemo={(charName, currentMemo) =>
                    setMemoTarget({ charName, currentMemo })
                }
                onEdit={setEditingChar}
                isDragEnabled={isDragEnabled}
                onReorderTasks={(newOrder) => saveLayout(reorderVisibleTasks(layout, newOrder))}
                onReorderRoster={(newOrder) => setRosterOrder?.(newOrder)}
                onUpdateRestGauge={handleOpenRestGaugeEditor}
            />

            {restGaugeEditor && (
                <div
                    className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
                    onClick={() => setRestGaugeEditor(null)}
                >
                    <div
                        className="w-full max-w-[390px] rounded-2xl border border-[var(--overlay-ink)]/10 bg-[var(--surface-181b22)] shadow-[0_20px_80px_rgba(0,0,0,0.65)] overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-4 border-b border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/[0.03]">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <div className="text-sm font-bold text-white">
                                        휴식게이지 수정
                                    </div>
                                    <div className="mt-1 text-xs text-gray-400">
                                        {restGaugeEditor.charName} · {restGaugeEditor.taskName}
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setRestGaugeEditor(null)}
                                    className="h-8 w-8 rounded-full inline-flex items-center justify-center text-gray-400 hover:text-white hover:bg-[var(--overlay-ink)]/10 transition-colors"
                                    aria-label="휴식게이지 수정 닫기"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        <div className="px-5 py-5">
                            <div className="mb-4 rounded-xl bg-[var(--surface-101218)] border border-[var(--overlay-ink)]/10 px-4 py-3">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs text-gray-400">
                                        현재 설정값
                                    </span>

                                    <span className="text-lg font-black text-white tabular-nums">
                                        {editingGauge}
                                        <span className="text-sm text-gray-500 font-bold">
                                            {" "} / 10
                                        </span>
                                    </span>
                                </div>

                                <div className="flex gap-1.5">
                                    {[0, 1, 2, 3, 4].map((i) => {
                                        const barMax = (i + 1) * 2;
                                        const barMin = i * 2;
                                        const isFilled = editingGauge >= barMax;
                                        const isPartial =
                                            editingGauge >= barMin + 0.5 &&
                                            editingGauge < barMax;

                                        return (
                                            <div
                                                key={i}
                                                className={`h-2 flex-1 rounded-full transition-colors ${isFilled
                                                    ? "bg-[#4ade80]"
                                                    : isPartial
                                                        ? "bg-[#4ade80]/40"
                                                        : "bg-[var(--surface-2a2d36)]"
                                                    }`}
                                            />
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="grid grid-cols-4 gap-2">
                                {REST_GAUGE_OPTIONS.map((value) => {
                                    const active = editingGauge === value;

                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            onClick={() => handleApplyRestGauge(value)}
                                            className={`h-11 rounded-xl border text-sm font-bold transition-all ${active
                                                ? "bg-[#5B69FF] border-[#5B69FF] text-white shadow-[0_0_0_3px_rgba(91,105,255,0.18)]"
                                                : "bg-[var(--overlay-ink)]/[0.04] border-[var(--overlay-ink)]/10 text-gray-300 hover:bg-[var(--overlay-ink)]/[0.08] hover:border-[var(--overlay-ink)]/20 hover:text-white"
                                                }`}
                                        >
                                            {value}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="px-5 py-4 border-t border-[var(--overlay-ink)]/10 bg-black/10 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setRestGaugeEditor(null)}
                                className="h-9 px-4 rounded-lg bg-[var(--overlay-ink)]/[0.05] border border-[var(--overlay-ink)]/10 text-sm font-medium text-gray-300 hover:bg-[var(--overlay-ink)]/[0.08] hover:text-white transition-colors"
                            >
                                닫기
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function TaskTableOnlySkeleton() {
    return (
        <div className="bg-[var(--surface-16181d)] rounded-sm relative animate-pulse">
            <div className="flex items-center px-5 py-[17px]">
                <div className="h-5 w-[120px] sm:w-[220px] rounded bg-[var(--overlay-ink)]/5" />
                <div className="ml-auto flex items-center gap-2">
                    <div className="h-6 w-6 sm:h-8 sm:w-8 rounded-full bg-[var(--overlay-ink)]/5" />
                    <div className="h-6 w-6 sm:h-8 sm:w-8 rounded-full bg-[var(--overlay-ink)]/5" />
                </div>
            </div>

            <div className="w-full overflow-hidden rounded-b-md border border-t-0 border-[var(--overlay-ink)]/10 bg-[var(--surface-111217)]">
                <div className="overflow-hidden">
                    <table className="w-full text-center text-[11px] sm:text-sm text-gray-400 border-collapse table-fixed">
                        <thead className="bg-[var(--surface-1e222b)]">
                            <tr>
                                <th className="px-3 py-3 sm:py-4 sticky left-0 bg-[var(--surface-1e222b)] border-r border-[var(--overlay-ink)]/5 w-[140px] sm:w-[210px] min-w-[120px] sm:min-w-[180px]">
                                    <div className="h-3 w-14 mx-auto rounded bg-[var(--overlay-ink)]/5" />
                                </th>

                                {[1, 2, 3, 4, 5].map((i) => (
                                    <th key={i} className="px-2 py-3 sm:py-4">
                                        <div className="h-3 w-16 mx-auto rounded bg-[var(--overlay-ink)]/5" />
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-[var(--overlay-ink)]/5">
                            {[1, 2, 3, 4, 5].map((row) => (
                                <tr key={row}>
                                    <td className="h-[60px] sm:h-[72px] px-2 sm:px-3 py-1.5 sm:py-2 sticky left-0 bg-[var(--surface-111217)] border-r border-[var(--overlay-ink)]/5 w-[140px] sm:w-[210px] min-w-[120px] sm:min-w-[180px]">
                                        <div className="flex items-center justify-center w-full h-full">
                                            <div className="inline-flex items-center gap-1 sm:gap-2">
                                                <div className="w-8 h-8 sm:w-[42px] sm:h-[42px] rounded-md bg-[var(--overlay-ink)]/5" />
                                                <div className="flex flex-col gap-[5px] sm:gap-[7px]">
                                                    <div className="h-3 w-[72px] sm:w-[110px] rounded bg-[var(--overlay-ink)]/5" />
                                                    <div className="h-2.5 w-[58px] sm:w-[90px] rounded bg-[var(--overlay-ink)]/5" />
                                                </div>
                                            </div>
                                        </div>
                                    </td>

                                    {[1, 2, 3, 4, 5].map((col) => (
                                        <td key={col} className="px-2 py-3 sm:py-4 align-middle">
                                            <div className="flex items-center justify-center gap-[4px] sm:gap-[5px]">
                                                <div className="w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full bg-[var(--overlay-ink)]/5" />
                                                <div className="w-6.5 h-6.5 sm:w-7 sm:h-7 rounded-full bg-[var(--overlay-ink)]/5" />
                                            </div>
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
