import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCalendarSchedule, regularWorldBossTimes } from "../src/app/lib/calendar";
import { compareGemSynthesis, WINTER_GEM_RECIPES } from "../src/app/lib/calculators/gem-comparison";
import { changeTaskRuns, countDirectRequests, calculateAllGeneralTasks, getDefaultTaskStatus, getGeneralTaskPolicy } from "../src/app/lib/tasks/general-task-utils";
import { meetsRaidEntryRequirements } from "../src/app/lib/tasks/raid-gates";
import {
    getNetGateGold,
    getRaidGoldMode,
    getRaidRewardPolicy,
    isRaidBonusAvailable,
    selectGoldRaidNames,
} from "../src/app/lib/tasks/raid-reward-policy";
import { raidInformation, isPartyDifficulty } from "../src/server/data/raids";
import { computeRaidSummaryForRoster } from "../src/app/lib/tasks/raid-utils";

test("gold policy filters rewards without deleting saved raid selections", () => {
    const beforePatch = getRaidRewardPolicy(null);
    const afterPatch = getRaidRewardPolicy(1);
    const selected = ["종막-카제로스", "세르카", "벨가르딘"];

    assert.deepEqual([...selectGoldRaidNames(selected, () => true, beforePatch)], selected);
    assert.deepEqual([...selectGoldRaidNames(selected, () => true, afterPatch)], ["세르카"]);
    assert.deepEqual(selected, ["종막-카제로스", "세르카", "벨가르딘"]);
    assert.equal(isRaidBonusAvailable("종막-카제로스", afterPatch), false);
});

test("character-bound gold uses existing rewards after six designations unless a separate amount exists", () => {
    const policy = getRaidRewardPolicy(1);
    const gate = { index: 1, name: "1관문", gold: 30, boundGold: 12, bonusCost: 3, rewards: "", bonusRewards: "" };
    assert.equal(getRaidGoldMode(false, 5, policy), "none");
    assert.equal(getRaidGoldMode(false, 6, getRaidRewardPolicy(null)), "none");
    const mode = getRaidGoldMode(false, 6, policy);
    assert.equal(mode, "character-bound");
    assert.deepEqual(getNetGateGold("세르카", gate, mode, true, policy), { gold: 0, boundGold: 39 });
    assert.deepEqual(getNetGateGold("세르카", { ...gate, characterBoundGold: 0 }, mode, false, policy), { gold: 0, boundGold: 0 });
    assert.deepEqual(getNetGateGold("세르카", { ...gate, characterBoundGold: 10 }, mode, true, policy), { gold: 0, boundGold: 7 });
    assert.deepEqual(getNetGateGold("종막-카제로스", gate, "standard", true, policy), { gold: 0, boundGold: 0 });
});

test("raid summary keeps checked gates and calculates only outstanding rewards", () => {
    const roster = [{ name: "테스트", className: "바드", server: "루페온", itemLevelNum: 1800, itemLevel: "1800" }];
    const pref = { raids: { 세르카: { difficulty: "하드" as const, enabled: true, gates: [1], isGold: true } } };
    const saved = structuredClone(pref);
    const difficulty = raidInformation.세르카.difficulty.하드!;
    const original = difficulty.gates;
    const fixture = original.map(g => ({ ...g, gold: 100, boundGold: 30 }));
    let result;
    try {
        difficulty.gates = fixture;
        result = computeRaidSummaryForRoster(roster, { 테스트: pref }, { 테스트: true });
    } finally {
        difficulty.gates = original;
    }
    assert.equal(result.totalGold, 200);
    assert.equal(result.totalRemainingGold, 100);
    assert.equal(result.totalRemainingTasks, 1);
    assert.ok(result.totalRemainingGold < result.totalGold);
    assert.deepEqual(pref, saved);
});

test("archived dailies keep their counters and rest gauge across resets", () => {
    const oldStatus = { ...getDefaultTaskStatus("혼돈의 균열"), completedRuns: 1, restGauge: 80, usedRestGauge: 40 };
    const saved = {
        lastUpdated: Date.parse("2026-12-22T06:00:00+09:00"),
        tasks: { 테스트: { "혼돈의 균열": oldStatus } },
    };
    const now = Date.parse("2026-12-23T12:00:00+09:00");
    const regular = calculateAllGeneralTasks(saved, now, getGeneralTaskPolicy(false));
    const winter = calculateAllGeneralTasks(saved, now);
    assert.equal(regular.tasks.테스트["혼돈의 균열"].completedRuns, 0);
    assert.deepEqual(winter.tasks.테스트, saved.tasks.테스트);
    assert.equal(getDefaultTaskStatus("모험가 의뢰").restGauge, 0);
    assert.equal(calculateAllGeneralTasks(winter, now, getGeneralTaskPolicy(true)), winter);
});

test("the calendar can read the verified boss category without retaining a removed event", () => {
    const event = { ContentsName: "일정", ContentsIcon: "", StartTimes: ["2026-12-23T14:00:00"] };
    const schedule = buildCalendarSchedule([
        { ...event, CategoryName: "테스트 보스" },
        { ...event, CategoryName: "카오스게이트" },
    ], "2026-12-23", { bossCategory: "테스트 보스", bossLabel: "보스", showChaosGate: false });
    assert.deepEqual(schedule.bossTimes, ["14:00"]);
    assert.deepEqual(schedule.gateTimes, []);
});

test("winter gem recipes use distinct input counts with no shared price defaults", () => {
    const [first, second] = WINTER_GEM_RECIPES;
    assert.equal(compareGemSynthesis(350, 100, first.quantity).synthesisCost, 300);
    assert.equal(compareGemSynthesis(650, 300, second.quantity).synthesisCost, 600);
    assert.equal(compareGemSynthesis(650, 0, second.quantity).canCalculate, false);
});

test("entry conditions read combat power only for content that sets a threshold", () => {
    assert.equal(meetsRaidEntryRequirements({ level: 10 }, 10), true);
    assert.equal(meetsRaidEntryRequirements({ level: 10, entryCombatPower: 1000.5 }, 10, "1,000.50"), true);
    assert.equal(meetsRaidEntryRequirements({ level: 10, entryCombatPower: 1000.5 }, 10, "1,000.49"), false);
    assert.equal(meetsRaidEntryRequirements({ level: 10, entryCombatPower: 1000.5 }, 10), false);
});

test("two distinct raids per character, no invented values for new modes", () => {
    const names = ["1막-에기르", "지평의 성당", "세르카", "세르카", "벨가르딘"];
    assert.deepEqual([...selectGoldRaidNames(names, () => true)], ["지평의 성당", "세르카"]);
    assert.equal(getRaidGoldMode(false, 6), "character-bound");
    assert.equal(raidInformation["지평의 성당"].difficulty.나메, undefined);
    assert.equal(isPartyDifficulty("세르카", "노말"), false);
    assert.equal(isPartyDifficulty("세르카", "동료 마스터"), false);
    assert.equal(isPartyDifficulty("세르카", "마스터"), true);
    for (const d of Object.values(raidInformation.세르카.difficulty)) {
        if (d.pending) assert.ok(d.gates.every(g => !g.gold && !g.boundGold && !g.bonusCost));
    }
});

test("request rest, partial completion, undo, dispatch and 06:00 reset", () => {
    const name = "모험가 의뢰";
    const task = {...getDefaultTaskStatus(name), restGauge: 1.5};
    const first = changeTaskRuns(name, task, 1);
    const second = changeTaskRuns(name, first, 2, true);
    assert.equal(second.restGauge, 0.5);
    assert.deepEqual(changeTaskRuns(name, second, 1), first);
    assert.equal(changeTaskRuns(name, first, 0).restGauge, 1.5);
    const tasks = { a: {[name]: second}, b: {[name]: changeTaskRuns(name, task, 4)} };
    assert.equal(countDirectRequests(tasks, ["a","a","b"]), 5);
    const saved = {lastUpdated: Date.parse("2026-12-24T05:59:59+09:00"),tasks};
    const reset = calculateAllGeneralTasks(saved, saved.lastUpdated + 1000);
    assert.equal(reset.tasks.a[name].restGauge, 2);
    assert.equal(countDirectRequests(reset.tasks, ["a","b"]), 0);
    assert.equal(calculateAllGeneralTasks(saved, saved.lastUpdated + 864000000).tasks.a[name].restGauge, 10);
    assert.equal(second.completedRuns, 2);
});

test("world and field bosses are independent across midnight, chaos gates retired", () => {
    const event = { ContentsName: "에온", ContentsIcon: "", StartTimes: ["2026-12-26T02:00:00"] };
    const schedule = buildCalendarSchedule(["월드 보스", "카오스게이트", "필드보스"].map(CategoryName => ({ ...event, CategoryName })), "2026-12-25");
    assert.deepEqual(schedule.worldBossTimes, ["02:00"]);
    assert.deepEqual(schedule.bossTimes, ["02:00"]);
    assert.deepEqual(schedule.gateTimes, []);
    assert.equal(regularWorldBossTimes("2026-12-25").length, 16);
    assert.equal(regularWorldBossTimes("2026-12-25").at(-1), "02:00");
    assert.deepEqual(regularWorldBossTimes("2026-12-26"), []);
});
