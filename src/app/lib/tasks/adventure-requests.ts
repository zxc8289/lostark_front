import { changeTaskRuns, getDefaultTaskStatus, type GeneralTasksData } from "./general-task-utils";

export const REQUEST = "모험가 의뢰";
const AZENA = "아제나 추가";
const ARKE = "아르케 추가";
const BASE_RUNS = getDefaultTaskStatus(REQUEST).maxRuns;

type Account = { id: string; summary?: { roster: { name: string; server: string }[] } };

// 모두 보기에서도 각 캐릭터의 실제 계정·서버 키를 사용한다.
export function requestRosterKeys(accounts: Account[]) {
    const keys = new Map<string, string>();
    for (const account of accounts) {
        for (const char of account.summary?.roster ?? []) {
            if (char.server && !keys.has(char.name)) keys.set(char.name, "@account:" + account.id + ":" + char.server);
        }
    }
    return keys;
}

export type RequestBonuses = { azena: boolean; arke: boolean };

export function requestLimit({ azena, arke }: RequestBonuses) {
    return BASE_RUNS + Number(azena) + Number(arke);
}

export function requestProgress(tasks: GeneralTasksData, name: string, key?: string) {
    const base = tasks[name]?.[REQUEST];
    const personal = tasks[name]?.[AZENA];
    const shared = key ? tasks[key]?.[ARKE] : undefined;
    const azena = personal?.bonusEnabled ?? !!personal?.completedRuns;
    const arke = shared?.assignedTo === name;
    const completed = (base?.completedRuns ?? 0) + Number(azena && !!personal?.completedRuns)
        + Number(arke && !!shared?.completedRuns);
    return {
        azena, arke, completed, limit: requestLimit({ azena, arke }),
        owner: shared?.assignedTo, sharedDone: !!shared?.completedRuns,
    };
}

export type RequestProgress = ReturnType<typeof requestProgress>;

// 기본 5회만 휴식 보너스를 사용한다. 추가 의뢰는 이전 일일 기록과 같은 키에 따로 보관한다.
export function updateRequests(tasks: GeneralTasksData, name: string, key: string | undefined,
    bonuses: RequestBonuses, count?: number): GeneralTasksData {
    const current = tasks[name] ?? {};
    const base = current[REQUEST] ?? getDefaultTaskStatus(REQUEST);
    const personal = current[AZENA] ?? getDefaultTaskStatus(AZENA);
    const next: GeneralTasksData = {
        ...tasks,
        [name]: {
            ...current,
            [REQUEST]: count === undefined ? base : changeTaskRuns(REQUEST, { ...base, maxRuns: BASE_RUNS }, count),
            [AZENA]: {
                ...personal, bonusEnabled: bonuses.azena,
                completedRuns: bonuses.azena ? (count === undefined ? personal.completedRuns : Number(count > BASE_RUNS)) : 0,
            },
        },
    };
    if (!key) return next;
    const shared = tasks[key]?.[ARKE] ?? getDefaultTaskStatus(ARKE);
    if (bonuses.arke || shared.assignedTo === name) {
        const done = count === undefined ? shared.completedRuns : Number(count > BASE_RUNS + Number(bonuses.azena));
        next[key] = {
            ...tasks[key],
            [ARKE]: { ...shared, assignedTo: bonuses.arke ? name : undefined, completedRuns: bonuses.arke ? done : 0 },
        };
    }
    return next;
}

export function toggleRequests(tasks: GeneralTasksData, name: string, key?: string) {
    const progress = requestProgress(tasks, name, key);
    return updateRequests(tasks, name, key, progress, progress.completed === progress.limit ? 0 : progress.limit);
}
