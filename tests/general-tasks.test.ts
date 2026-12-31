import { test } from "node:test";
import assert from "node:assert/strict";
import { requestProgress, requestRosterKeys, toggleRequests, updateRequests } from "../src/app/lib/tasks/adventure-requests";
import { getTaskGroups, readTaskLayout, reorderVisibleTasks } from "../src/app/lib/tasks/general-task-layout";
import {
    calculateAllGeneralTasks, generalTaskPolicy, getDefaultTaskStatus, getTaskDisplayStatus,
    initializeRequestRest, isTaskAvailable, toggleGeneralTask,
} from "../src/app/lib/tasks/general-task-utils";

const before = Date.parse("2026-12-30T05:59:59+09:00");
const reset = before + 1000;
const day = 86_400_000;
const request = "모험가 의뢰";

test("미체크 의뢰는 등록 후부터만 누적되고 기존 기록과 잠긴 항목은 보존된다", () => {
    const roster = [
        { name: "신규", itemLevel: "1,700.00" },
        { name: "기존", itemLevelNum: 1750 },
        { name: "저레벨", itemLevelNum: 1699.99 },
    ];
    const legacy = getDefaultTaskStatus("혼돈의 균열");
    const saved = { lastUpdated: before - 2 * day, tasks: {
        신규: { "혼돈의 균열": legacy },
        기존: { [request]: getDefaultTaskStatus(request) },
    } };
    const data = initializeRequestRest(calculateAllGeneralTasks(saved, before), roster);
    assert.equal(data.tasks.신규[request].restGauge, 0);
    assert.deepEqual(data.tasks.신규["혼돈의 균열"], legacy);
    assert.equal(data.tasks.기존[request].restGauge, 5);
    assert.equal(data.tasks.저레벨, undefined);
    assert.equal(initializeRequestRest(data, roster), data);
    assert.equal(calculateAllGeneralTasks(data, reset).tasks.신규[request].restGauge, 2.5);
    const full = calculateAllGeneralTasks(data, reset + day * 6).tasks.신규[request];
    assert.equal(full.restGauge, 10);
    const checked = toggleGeneralTask(request, full);
    assert.equal(checked.restGauge, 5);
    assert.equal(getTaskDisplayStatus(request, checked).completedRuns, 1);
    assert.equal(toggleGeneralTask(request, checked).restGauge, 10);
    for (const name of [request, "황금 나침반", "아제나 추가"]) {
        assert.ok(isTaskAvailable(name, roster[0]));
        assert.ok(!isTaskAvailable(name, roster[2]));
    }
    assert.ok(isTaskAvailable("가디언 프론티어", roster[2]));
});

test("표시 기본값과 숨긴 열의 순서를 유지하고 정렬을 복원한다", () => {
    const defaults = readTaskLayout();
    assert.deepEqual(defaults.order, [request, "가디언 프론티어", "낙원 천상", "낙원 증명", "황금 나침반"]);
    assert.deepEqual(defaults.hidden, []);
    const layout = readTaskLayout({ hidden: ["낙원 증명"] });
    const visible = layout.order.filter(name => !layout.hidden.includes(name));
    assert.deepEqual(visible, generalTaskPolicy.columns.filter(name => name !== "낙원 증명"));
    const reordered = reorderVisibleTasks(layout, visible.reverse());
    const restored = readTaskLayout(JSON.parse(JSON.stringify(reordered)));
    assert.deepEqual(restored.order.filter(name => !restored.hidden.includes(name)), visible);
    assert.equal(restored.order.indexOf("낙원 증명"), layout.order.indexOf("낙원 증명"));
    const invalid = readTaskLayout({ order: ["없는 숙제", request, request], hidden: layout.order });
    assert.deepEqual(invalid.order, layout.order);
    assert.ok(!invalid.hidden.includes(request));
});

test("이벤트 숙제는 표와 설정에서 제외하고 기존 체크 기록은 보존한다", () => {
    const events = ["알데바란 모험 상단", "페이토 눈꽃 축제", "토이피아"];
    const layout = readTaskLayout({ order: events, hidden: [...events, "낙원 증명"] });
    assert.deepEqual(layout.hidden, ["낙원 증명"]);
    const groups = getTaskGroups(layout);
    assert.ok(!Object.values(groups).flat().some(name => events.includes(name)));
    const tasks = { one: Object.fromEntries(events.map(name => [name, toggleGeneralTask(name)])) };
    assert.deepEqual(calculateAllGeneralTasks({ lastUpdated: before, tasks }, reset).tasks, tasks);
});

test("새 일일·주간 체크는 각각 매일과 수요일 오전 6시에 초기화된다", () => {
    const names = ["모험 섬", "월드 보스", "황금 나침반", "낙원 증명"];
    const tasks = { one: Object.fromEntries(names.map(name => [name, toggleGeneralTask(name)])) };
    const tuesday = calculateAllGeneralTasks({ lastUpdated: before - day, tasks }, before);
    assert.deepEqual(names.map(name => tuesday.tasks.one[name].completedRuns), [0, 1, 1, 1]);
    const wednesday = calculateAllGeneralTasks(tuesday, reset);
    assert.deepEqual(names.map(name => wednesday.tasks.one[name].completedRuns), [0, 0, 0, 0]);
});

test("축복 조합별 5~7회 전체 완료와 취소는 기본 의뢰에만 휴식을 적용한다", () => {
    const key = "@account:one:루페온";
    const initial = { 가: { [request]: { ...getDefaultTaskStatus(request), restGauge: 9.5 } } };
    for (const azena of [false, true]) for (const arke of [false, true]) {
        const limit = 5 + Number(azena) + Number(arke);
        const configured = updateRequests(initial, "가", key, { azena, arke });
        assert.equal(requestProgress(configured, "가", key).limit, limit);
        const done = toggleRequests(configured, "가", key);
        assert.equal(requestProgress(done, "가", key).completed, limit);
        assert.equal(done.가[request].restGauge, 4.5);
        const undone = toggleRequests(done, "가", key);
        assert.equal(requestProgress(undone, "가", key).completed, 0);
        assert.equal(undone.가[request].restGauge, 9.5);
        const next = calculateAllGeneralTasks({ lastUpdated: before, tasks: done }, reset + day).tasks;
        assert.equal(requestProgress(next, "가", key).limit, limit);
        assert.equal(requestProgress(next, "가", key).completed, 0);
        assert.equal(next.가[request].restGauge, 7);
    }
});

test("아르케는 모두 보기에서도 계정 및 서버별 한 캐릭터에게만 배정된다", () => {
    const keys = requestRosterKeys([
        { id: "a", summary: { roster: [{ name: "가", server: "루페온" }, { name: "나", server: "루페온" }, { name: "다", server: "카마인" }] } },
        { id: "b", summary: { roster: [{ name: "라", server: "루페온" }] } },
    ]);
    const bonuses = { azena: true, arke: true };
    let tasks = updateRequests({}, "가", keys.get("가"), bonuses, 7);
    tasks = toggleRequests(tasks, "나", keys.get("나"));
    assert.equal(requestProgress(tasks, "가", keys.get("가")).completed, 7);
    for (const name of ["다", "라"]) {
        tasks = updateRequests(tasks, name, keys.get(name), bonuses, 7);
    }
    tasks = updateRequests(tasks, "나", keys.get("나"), { azena: false, arke: true });
    assert.equal(requestProgress(tasks, "가", keys.get("가")).limit, 6);
    assert.equal(requestProgress(tasks, "가", keys.get("가")).completed, 6);
    assert.equal(requestProgress(tasks, "나", keys.get("나")).completed, 6);
    for (const name of ["다", "라"]) assert.equal(requestProgress(tasks, name, keys.get(name)).completed, 7);
});

test("기존 추가 의뢰 체크는 보존하며 일부 완료 후 전체 체크도 가능하다", () => {
    const key = "@account:a:니나브";
    const initial = { 가: { "아제나 추가": toggleGeneralTask("아제나 추가") }, [key]: { "아르케 추가": toggleGeneralTask("아르케 추가") } };
    const both = { azena: true, arke: true };
    const assigned = updateRequests(initial, "가", key, both);
    assert.equal(requestProgress(assigned, "가", key).completed, 2);
    const partial = updateRequests(assigned, "가", key, both, 3);
    assert.equal(requestProgress(partial, "가", key).completed, 3);
    assert.equal(calculateAllGeneralTasks({ lastUpdated: before, tasks: partial }, reset).tasks.가[request].restGauge, 1);
    const full = toggleRequests(partial, "가", key);
    assert.equal(requestProgress(full, "가", key).completed, 7);
    const six = updateRequests(full, "가", key, both, 6);
    assert.equal(requestProgress(six, "가", key).completed, 6);
    assert.equal(six.가[request].completedRuns, 5);
});

test("상단 계정 숙제는 기존 계정 키를 유지하고 파견은 숨긴 채 기록을 보존한다", () => {
    const archived = "동료 원정대 파견";
    const layout = readTaskLayout({ hidden: [archived, "모험 섬"] });
    const groups = getTaskGroups(layout);
    assert.deepEqual(Object.keys(groups), ["캐릭터", "계정"]);
    assert.deepEqual(groups.계정, ["모험 섬", "월드 보스"]);
    assert.deepEqual(layout.hidden, ["모험 섬"]);
    const old = { ...toggleGeneralTask(archived), dispatchMaps: [1, 2, 3, 1, 2] };
    const tasks = {
        "@account:a:니나브": { [archived]: old },
        "@account:a": { "모험 섬": toggleGeneralTask("모험 섬"), "월드 보스": toggleGeneralTask("월드 보스") },
        "@account:b": { "월드 보스": getDefaultTaskStatus("월드 보스") },
    };
    const daily = calculateAllGeneralTasks({ lastUpdated: before - day, tasks }, before);
    assert.equal(daily.tasks["@account:a"]["모험 섬"].completedRuns, 0);
    assert.equal(daily.tasks["@account:a"]["월드 보스"].completedRuns, 1);
    assert.equal(daily.tasks["@account:b"]["월드 보스"].completedRuns, 0);
    const weekly = calculateAllGeneralTasks(daily, reset);
    assert.equal(weekly.tasks["@account:a"]["월드 보스"].completedRuns, 0);
    assert.deepEqual(weekly.tasks["@account:a:니나브"][archived], old);
});
