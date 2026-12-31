import { generalTaskPolicy } from "./general-task-utils";

const characterTasks = generalTaskPolicy.columns;
const accountTasks = ["모험 섬", "월드 보스"];
const allTasks = [...characterTasks, ...accountTasks];

export type GeneralTaskLayout = { order: string[]; hidden: string[] };

export function readTaskLayout(saved?: Partial<GeneralTaskLayout> | null): GeneralTaskLayout {
    const order = Array.isArray(saved?.order) ? saved.order.filter(name => characterTasks.includes(name)) : [];
    const savedHidden = saved?.hidden;
    const hidden = Array.isArray(savedHidden) ? allTasks.filter(name => savedHidden.includes(name)) : [];
    if (characterTasks.every(name => hidden.includes(name))) hidden.splice(hidden.indexOf("모험가 의뢰"), 1);
    return { order: [...new Set([...order, ...characterTasks])], hidden };
}

export function getTaskGroups(layout: GeneralTaskLayout) {
    return {
        캐릭터: layout.order,
        계정: accountTasks,
    };
}

export function reorderVisibleTasks(layout: GeneralTaskLayout, visible: string[]) {
    let index = 0;
    const order = layout.order.map(name => layout.hidden.includes(name) ? name : visible[index++]);
    return { ...layout, order };
}
