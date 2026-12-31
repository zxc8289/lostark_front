export type GeneralTaskStatus = {
    maxRuns: number;
    completedRuns: number;
    restGauge: number;
    period: "DAILY" | "WEEKLY";

    // 의뢰 취소 시 소모한 휴식과 직접 수행 횟수를 복원합니다.
    runs?: { used: number; dispatched: boolean; failed?: boolean }[];
    usedRestGauge?: number;
    bonusEnabled?: boolean;
    assignedTo?: string;
};

export type GeneralTasksData = Record<string, Record<string, GeneralTaskStatus>>;

export type LocalGeneralStorage = {
    lastUpdated: number;
    tasks: GeneralTasksData;
};

type GeneralTaskDefinition = {
    period: GeneralTaskStatus["period"];
    maxRuns: number;
    restGauge?: boolean;
    singleCheck?: boolean;
};

const TASK_DEFINITIONS: Record<string, GeneralTaskDefinition> = {
    "혼돈의 균열": { period: "DAILY", maxRuns: 1, restGauge: true },
    "가디언 토벌": { period: "DAILY", maxRuns: 1, restGauge: true },
    "낙원의 문": { period: "WEEKLY", maxRuns: 1, singleCheck: true },
    "할의 모래시계": { period: "WEEKLY", maxRuns: 1, singleCheck: true },
    "에포나 의뢰": { period: "DAILY", maxRuns: 3 },
    "카오스 던전": { period: "DAILY", maxRuns: 1, restGauge: true },
    "모험가 의뢰": { period: "DAILY", maxRuns: 5, restGauge: true, singleCheck: true },
    "아제나 추가": { period: "DAILY", maxRuns: 1 },
    "아르케 추가": { period: "DAILY", maxRuns: 1 },
    "모험 섬": { period: "DAILY", maxRuns: 1 },
    "월드 보스": { period: "WEEKLY", maxRuns: 1 },
    "가디언 프론티어": { period: "WEEKLY", maxRuns: 1 },
    "황금 나침반": { period: "WEEKLY", maxRuns: 1 },
    "낙원 천상": { period: "WEEKLY", maxRuns: 5, singleCheck: true },
    "낙원 증명": { period: "WEEKLY", maxRuns: 1 },
};

export function getGeneralTaskPolicy(winterEnabled: boolean) {
    return {
        columns: winterEnabled
            ? ["모험가 의뢰", "가디언 프론티어", "낙원 천상", "낙원 증명", "황금 나침반"]
            : ["혼돈의 균열", "가디언 토벌", "낙원의 문", "할의 모래시계"],
        archived: new Set(winterEnabled
            ? ["낙원의 문", "에브니 큐브", "혼돈의 균열", "가디언 토벌", "할의 모래시계", "에포나 의뢰", "카오스 던전", "쿠르잔 전선", "카오스게이트",
                "토이피아", "페이토 눈꽃 축제", "알데바란 모험 상단", "원정대 나침반", "동료 원정대 파견"]
            : []),
    };
}

export const generalTaskPolicy = getGeneralTaskPolicy(true);

type TaskCharacter = { name: string; itemLevelNum?: number; itemLevel?: string };

export function isTaskAvailable(name: string, character: TaskCharacter) {
    if (!["모험가 의뢰", "아제나 추가", "황금 나침반"].includes(name)) return true;
    return (character.itemLevelNum || Number(String(character.itemLevel).replace(/,/g, ""))) >= 1700;
}

// Run after rollover so a newly tracked character never receives retroactive rest.
export function initializeRequestRest(data: LocalGeneralStorage, roster: TaskCharacter[]) {
    let tasks = data.tasks;
    for (const character of roster) {
        if (!character?.name || !isTaskAvailable("모험가 의뢰", character)) continue;
        const existing = tasks[character.name];
        if (existing?.["모험가 의뢰"]) continue;
        if (tasks === data.tasks) tasks = { ...tasks };
        tasks[character.name] = { ...existing, "모험가 의뢰": getDefaultTaskStatus("모험가 의뢰") };
    }
    return tasks === data.tasks ? data : { ...data, tasks };
}

export const clampRequestRest = (n: number) => Math.min(10, Math.max(0, Math.round(n * 2) / 2));

// One check covers the whole task. Preserve the underlying run history for rest and undo.
export function toggleGeneralTask(taskName: string, current = getDefaultTaskStatus(taskName)): GeneralTaskStatus {
    const maxRuns = TASK_DEFINITIONS[taskName]?.maxRuns ?? current.maxRuns;
    return changeTaskRuns(taskName, { ...current, maxRuns }, current.completedRuns > 0 ? 0 : maxRuns);
}

export function changeTaskRuns(taskName: string, current: GeneralTaskStatus, count: number, dispatched = false, failed = false): GeneralTaskStatus {
    const completedRuns = Math.min(current.maxRuns, Math.max(0, count));
    if (taskName !== "모험가 의뢰") return { ...current, completedRuns };
    const runs = Array.from({ length: current.completedRuns }, (_, i) =>
        current.runs?.[i] ?? { used: 0, dispatched: false });
    let restGauge = current.restGauge;
    while (runs.length > completedRuns) restGauge += runs.pop()!.used;
    while (runs.length < completedRuns) {
        const used = !failed && restGauge >= 1 ? 1 : 0;
        runs.push({ used, dispatched, failed });
        restGauge -= used;
    }
    return { ...current, restGauge: clampRequestRest(restGauge), completedRuns, runs };
}

export function countDirectRequests(tasks: GeneralTasksData, names: string[]) {
    return [...new Set(names)].reduce((sum, name) => {
        const task = tasks[name]?.["모험가 의뢰"];
        return sum + (task?.completedRuns ?? 0) - (task?.runs?.filter(r => r.dispatched || r.failed).length ?? 0);
    }, 0);
}

const DAILY_REST_GAIN = 20;
const MIN_REST_GAUGE = 0;
const MAX_REST_GAUGE = 200;
export const REST_COST_PER_RUN = 40;

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET = 9 * 60 * 60 * 1000;
const RESET_OFFSET = 6 * 60 * 60 * 1000;

// 1970-01-01은 목요일.
// 1970-01-07은 수요일이므로 dayIndex 기준 수요일 offset은 6.
const EPOCH_WEDNESDAY_DAY_INDEX = 6;

export function isRestGaugeTask(taskName: string) {
    return taskName !== "카오스 던전" && TASK_DEFINITIONS[taskName]?.restGauge === true;
}

export function clampRestGauge(value: number) {
    return Math.max(MIN_REST_GAUGE, Math.min(MAX_REST_GAUGE, value));
}

export function getDefaultTaskStatus(taskName: string): GeneralTaskStatus {
    const definition = TASK_DEFINITIONS[taskName];
    return {
        period: definition?.period ?? "DAILY",
        maxRuns: definition?.maxRuns ?? 1,
        completedRuns: 0,
        restGauge: 0,
        usedRestGauge: 0,
    };
}

export function getTaskDisplayStatus(taskName: string, saved?: GeneralTaskStatus) {
    const status = saved ?? getDefaultTaskStatus(taskName);
    const definition = TASK_DEFINITIONS[taskName];
    return {
        ...status,
        maxRuns: definition?.singleCheck ? 1 : status.maxRuns,
        completedRuns: definition?.singleCheck ? Number(status.completedRuns > 0) : status.completedRuns,
        hasRestGauge: definition?.restGauge ?? false,
    };
}

// KST 오전 6시를 하루 시작점으로 보는 날짜 번호
function getKstResetDayIndex(ms: number): number {
    return Math.floor((ms + KST_OFFSET - RESET_OFFSET) / DAY_MS);
}

// KST 수요일 오전 6시를 주간 시작점으로 보는 주차 번호
function getKstWednesdayResetWeekIndex(ms: number): number {
    const resetDayIndex = getKstResetDayIndex(ms);
    return Math.floor((resetDayIndex - EPOCH_WEDNESDAY_DAY_INDEX) / 7);
}

// restGauge는 "현재 실제 휴식게이지"로 저장함.
// 그래서 completedRuns 기준으로 여기서 또 40을 빼면 안 됨.
export function getVisualRestGauge(
    baseGauge: number,
    completedRuns?: number
): number {
    return clampRestGauge(baseGauge || 0);
}

// KST 기준 매일 오전 6시가 몇 번 지났는지 계산
export function getPassedResetDays(
    lastUpdatedMs: number,
    currentMs: number
): number {
    const lastDayIndex = getKstResetDayIndex(lastUpdatedMs);
    const currentDayIndex = getKstResetDayIndex(currentMs);

    const diffDays = currentDayIndex - lastDayIndex;

    return diffDays > 0 ? diffDays : 0;
}

// KST 기준 수요일 오전 6시 주간 초기화 여부 계산
export function hasWednesdayResetPassed(
    lastUpdatedMs: number,
    currentMs: number
): boolean {
    const lastWeekIndex = getKstWednesdayResetWeekIndex(lastUpdatedMs);
    const currentWeekIndex = getKstWednesdayResetWeekIndex(currentMs);

    return currentWeekIndex > lastWeekIndex;
}

export function calculateAllGeneralTasks(
    savedData: LocalGeneralStorage,
    now = Date.now(),
    policy = generalTaskPolicy,
): LocalGeneralStorage {

    const lastUpdated =
        typeof savedData.lastUpdated === "number" &&
            Number.isFinite(savedData.lastUpdated)
            ? savedData.lastUpdated
            : now;

    const passedDays = getPassedResetDays(lastUpdated, now);
    const isWeeklyReset = hasWednesdayResetPassed(lastUpdated, now);

    if (passedDays === 0 && !isWeeklyReset) {
        return savedData;
    }

    const nextTasks = JSON.parse(
        JSON.stringify(savedData.tasks || {})
    ) as GeneralTasksData;

    for (const charName in nextTasks) {
        for (const taskName in nextTasks[charName]) {
            if (policy.archived.has(taskName)) continue;
            const task = nextTasks[charName][taskName];

            if (task.period === "DAILY" && passedDays > 0) {
                if (taskName === "모험가 의뢰") {
                    const missed = Math.max(0, 5 * passedDays - task.completedRuns);
                    task.restGauge = clampRequestRest(task.restGauge + missed * 0.5);
                    task.completedRuns = 0;
                    task.runs = [];
                    task.usedRestGauge = 0;
                    continue;
                }
                // 에포나는 휴식게이지 없이 일일 체크만 초기화
                if (taskName === "에포나 의뢰") {
                    task.completedRuns = 0;
                    task.usedRestGauge = 0;
                    continue;
                }

                // 혼돈의 균열 / 가디언 토벌 휴식게이지 처리
                if (isRestGaugeTask(taskName)) {
                    const currentGauge = clampRestGauge(task.restGauge || 0);

                    /*
                     * 1. 체크한 상태로 오전 6시가 지나면:
                     *    - completedRuns만 0으로 초기화
                     *    - 체크할 때 소모된 휴식게이지는 복구하지 않음
                     *    - usedRestGauge만 0으로 비움
                     *
                     * 2. 안 돌고 오전 6시가 지나면:
                     *    - 하루당 +20
                     */

                    const didRunBeforeFirstReset = task.completedRuns > 0;

                    const firstResetMissedDays = didRunBeforeFirstReset ? 0 : 1;
                    const additionalMissedDays = Math.max(0, passedDays - 1);

                    const totalMissedDays =
                        firstResetMissedDays + additionalMissedDays;

                    task.restGauge = clampRestGauge(
                        currentGauge + totalMissedDays * DAILY_REST_GAIN
                    );

                    task.completedRuns = 0;
                    task.usedRestGauge = 0;
                    continue;
                }

                // 그 외 일일 숙제는 체크만 초기화
                task.completedRuns = 0;
                task.usedRestGauge = 0;
            }

            // 낙원의 문 / 할의 모래시계 같은 주간 숙제는
            // 수요일 오전 6시가 지나야만 초기화
            if (task.period === "WEEKLY" && isWeeklyReset) {
                task.completedRuns = 0;
                task.usedRestGauge = 0;
            }
        }
    }

    return {
        lastUpdated: now,
        tasks: nextTasks,
    };
}
