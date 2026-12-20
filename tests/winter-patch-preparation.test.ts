import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCalendarSchedule } from "../src/app/lib/calendar";
import { compareGemSynthesis, WINTER_GEM_RECIPES } from "../src/app/lib/calculators/gem-comparison";
import { calculateAllGeneralTasks, getDefaultTaskStatus, getGeneralTaskPolicy } from "../src/app/lib/tasks/general-task-utils";
import { meetsRaidEntryRequirements } from "../src/app/lib/tasks/raid-gates";
import {
    getNetGateGold,
    getRaidGoldMode,
    getRaidRewardPolicy,
    isRaidBonusAvailable,
    selectGoldRaidNames,
} from "../src/app/lib/tasks/raid-reward-policy";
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

test("character-bound gold needs a full set of designated characters and a verified gate amount", () => {
    const policy = getRaidRewardPolicy(1);
    const gate = { index: 1, name: "1관문", gold: 30, boundGold: 12, bonusCost: 3, rewards: "", bonusRewards: "" };
    assert.equal(getRaidGoldMode(false, 5, policy), "none");
    assert.equal(getRaidGoldMode(false, 6, getRaidRewardPolicy(null)), "none");
    const mode = getRaidGoldMode(false, 6, policy);
    assert.equal(mode, "character-bound");
    assert.deepEqual(getNetGateGold("세르카", gate, mode, true, policy), { gold: 0, boundGold: 0 });
    assert.deepEqual(getNetGateGold("세르카", { ...gate, characterBoundGold: 10 }, mode, true, policy), { gold: 0, boundGold: 7 });
    assert.deepEqual(getNetGateGold("종막-카제로스", gate, "standard", true, policy), { gold: 0, boundGold: 0 });
});

test("raid summary keeps checked gates and calculates only outstanding rewards", () => {
    const roster = [{ name: "테스트", className: "바드", server: "루페온", itemLevelNum: 1800, itemLevel: "1800" }];
    const pref = { raids: { 세르카: { difficulty: "하드" as const, enabled: true, gates: [1], isGold: true } } };
    const saved = structuredClone(pref);
    const result = computeRaidSummaryForRoster(roster, { 테스트: pref }, { 테스트: true });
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
    const regular = calculateAllGeneralTasks(saved, now);
    const winter = calculateAllGeneralTasks(saved, now, getGeneralTaskPolicy(true));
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
