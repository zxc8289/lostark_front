import { buildCalendarSchedule, DYNAMIC_ISLANDS } from "../src/app/lib/calendar";
import { test } from "node:test";
import assert from "node:assert/strict";
import { getWeeklyGoldRaidOptions, recommendWeeklyGoldRaids, calculateWeeklyGoldRoster, type WeeklyGoldRaidOption } from "../src/app/lib/calculators/weekly-gold";
import { CRAFT_OUTPUTS, winterRecipe } from "../src/app/lib/calculators/craft-recipes";
import { GEM_NAMES, WINTER_GEM_RECIPES } from "../src/app/lib/calculators/gem-comparison";
import { changeTaskRuns, countDirectRequests, getDefaultTaskStatus, getTaskDisplayStatus, toggleGeneralTask, calculateAllGeneralTasks } from "../src/app/lib/tasks/general-task-utils";
import { getSelectionLabel, getSelectedRaidGates } from "../src/app/lib/tasks/raid-gates";
import { autoSelectGoldRaids, buildAutoSetupForRoster, computeRaidSummaryForRoster, migrateLegacyPrefs } from "../src/app/lib/tasks/raid-utils";
import { getSelectedGoldRaids, resolveGoldDesignations } from "../src/app/lib/tasks/raid-reward-policy";
import { marketRoute, unitPrice } from "../src/server/market-prices";

import { historicalRaids, raidInformation, WINTER_RAIDS, winterRewards } from "../src/server/data/raids";

test("available reward rows work independently of unregistered modes", () => {
    const options = getWeeklyGoldRaidOptions();
    for (const raid of WINTER_RAIDS) {
        for (const [key, data] of Object.entries(raidInformation[raid].difficulty)) {
            const difficulty = key as WeeklyGoldRaidOption["difficulty"];
            if (winterRewards[raid][difficulty]) {
                assert.ok(!data.previous && !data.pending);
                continue;
            }
            const previous = historicalRaids[raid].difficulty[difficulty];
            const option = options.find(o => o.raidName === raid && o.difficulty === key);
            if (previous) {
                assert.equal(data.previous, true);
                assert.deepEqual(data.gates, previous.gates);
                assert.equal(option?.totalGold, previous.gold + previous.boundGold);
                assert.equal(option?.characterBoundGold, previous.gold + previous.boundGold);
            } else {
                assert.ok(data.pending);
                assert.equal(option, undefined);
                assert.ok(getSelectedRaidGates(raid, { difficulty }).length > 0);
            }
        }
    }
});

test("both auto setup priorities select two raids and show the same totals as the calculator", () => {
    const roster = [{ name: "테스트", class: "바드", server: "루페온", itemLevelNum: 1800, itemLevel: "1800", combatPower: "9999999" }];
    for (const mode of ["latest", "gold"] as const) {
        const setup = buildAutoSetupForRoster(roster, {}, 6, mode);
        const prefs = setup.nextPrefsByChar.테스트;
        const options = recommendWeeklyGoldRaids(1800, getWeeklyGoldRaidOptions(), mode, { combatPower: roster[0].combatPower });
        assert.equal(options.length, 2);
        assert.deepEqual([...getSelectedGoldRaids(prefs)], options.map(o => o.raidName));
        const summary = computeRaidSummaryForRoster(roster, setup.nextPrefsByChar, setup.nextGoldByChar);
        assert.equal(summary.totalGold + summary.totalBoundGold, options.reduce((sum, o) => sum + o.totalGold, 0));
        assert.ok(summary.totalGold + summary.totalBoundGold > 0);
    }
});

test("auto setup preserves a started mixed raid, notes and unrelated checks", () => {
    const started = {enabled: true, difficulty: "하드" as const, gateDifficulties: {1: "노말" as const}, gates: [1], isGold: true};
    const previous = { memo: "보존", raids: { 세르카: started, "1막-에기르": {...started, isGold: false} } };
    const saved = structuredClone(previous);
    const prefs = autoSelectGoldRaids(1800, previous, "latest", "9999999");
    assert.deepEqual(previous, saved);
    assert.deepEqual(prefs.raids.세르카, started);
    assert.deepEqual(prefs.raids["1막-에기르"], { ...saved.raids["1막-에기르"], enabled: false });
    assert.equal(Object.values(prefs.raids).filter(r => r.enabled).length, 2);
    assert.equal(prefs.memo, saved.memo);
    assert.equal(getSelectedGoldRaids(prefs).size, 2);
});

test("seventh character receives bound gold and different modes cannot count twice", () => {
    const options: WeeklyGoldRaidOption[] = ["세르카","세르카","벨가르딘","지평의 성당"].map((raidName,i) => ({
        raidName, id: String(i), level: 1700, kind: "그림자", difficulty: i ? "하드" : "동료 하드",
        gold: 100, boundGold: 10, totalGold: 110, characterBoundGold: 80, releaseDate: "",
    }));
    const characters = Array.from({length: 7}, (_,i) => ({
        name: "test" + i, id: String(i), itemLevel: 1800, raidIds: ["0","1","2","3"], earnsGold: i < 6,
    }));
    const result = calculateWeeklyGoldRoster(characters, options, true);
    assert.equal(result.gold, 1200);
    assert.equal(result.boundGold, 280);
    assert.deepEqual(result.characters[6].raids.map(r => r.raidName), ["세르카", "벨가르딘"]);
    assert.equal(result.characters[6].goldMode, "character-bound");
    characters[5].earnsGold = false;
    assert.equal(calculateWeeklyGoldRoster(characters, options, true).characters[6].totalGold, 0);
});

test("legacy modes, order, notes and cleared gates survive reward rules", () => {
    const old = {enabled: true, isGold: true, difficulty: "싱글" as const, gates: [1]};
    const prefs = {memo:"보존", raids: {"1막-에기르":old, 세르카:old, 벨가르딘:old, "지평의 성당": {...old,difficulty:"나메" as const}},
        order:["1막-에기르","지평의 성당","벨가르딘","세르카"]};
    const migrated = migrateLegacyPrefs(structuredClone(prefs));
    assert.deepEqual(migrated, prefs);
    assert.deepEqual([...getSelectedGoldRaids(migrated)], ["지평의 성당","벨가르딘"]);
    assert.equal(getSelectedRaidGates("세르카", old).length, 2);
    assert.equal(getSelectionLabel("세르카",{difficulty:"동료 마스터"}), "동료 마스터");
    assert.equal(getSelectionLabel("세르카",{difficulty:"마스터"}), "파티 마스터");
});

test("failed requests consume a slot without earning dispatch credit or using rest", () => {
    const name = "모험가 의뢰";
    const failed = changeTaskRuns(name,{...getDefaultTaskStatus(name),restGauge:2},1,false,true);
    assert.equal(failed.restGauge,2);
    assert.equal(failed.completedRuns,1);
    assert.equal(countDirectRequests({a:{[name]:failed}},["a"]),0);
});

test("gem tiers, independent recipes and exact per-unit market matching", () => {
    assert.equal(GEM_NAMES.length,12);
    assert.equal(WINTER_GEM_RECIPES.find(r => r.target === GEM_NAMES[11])?.quantity,2);
    assert.equal(WINTER_GEM_RECIPES.find(r => r.target === GEM_NAMES[10])?.quantity,3);
    const input = {[CRAFT_OUTPUTS[1]+"output"]:"20"};
    assert.equal(winterRecipe(input, CRAFT_OUTPUTS[1]).outputCount,20);
    assert.equal(winterRecipe(input).outputCount,0);
    const items = [{Name:"생명의 결정", BundleCount:100, CurrentMinPrice:234}];
    assert.equal(unitPrice(items, "생명의 결정"),2.34);
    assert.equal(unitPrice(items, "생명의 결정(귀속)"),null);
});

test("market route never substitutes a different item and caches matching listings", async t => {
    const old = process.env.LOSTARK_OPENAPI_JWT;
    process.env.LOSTARK_OPENAPI_JWT = "test";
    t.after(() => {
        if (old === undefined) delete process.env.LOSTARK_OPENAPI_JWT;
        else process.env.LOSTARK_OPENAPI_JWT = old;
    });
    const fake = t.mock.method(globalThis, "fetch", async (url: string) =>
        Response.json(url.endsWith("options") ? {Categories:[{CodeName:"보석",Code:1}]} :
        {Items:[{Name:GEM_NAMES[10],CurrentMinPrice:100,BundleCount:1}]}));
    const get = marketRoute(GEM_NAMES.slice(10), "gem");
    const response = await get();
    assert.deepEqual((await response.json()).prices, {[GEM_NAMES[10]]:100});
    await get();
    assert.equal(fake.mock.callCount(),3);
});

test("old adventure islands stop appearing on December 23 even with a stale category", () => {
    const data = [...DYNAMIC_ISLANDS, "트위스터 섬"].map(ContentsName => ({
        ContentsName, ContentsIcon:"", CategoryName:"모험 섬", StartTimes:["2026-12-23T06:30:00"]
    }));
    assert.deepEqual(buildCalendarSchedule(data, "2026-12-23").islands.map(i => i.name), ["트위스터 섬"]);
});

test("auto setup with seven or more characters hides the third raid and includes bound-only rewards", () => {
    const roster = Array.from({length: 8}, (_, i) => ({
        name: "테스트" + i, class: "바드", server: "루페온", itemLevel: "1800", itemLevelNum: 1800, combatPower: "9999999",
    }));
    const old = {enabled: true, gates: [1], difficulty: "하드" as const, isGold: true};
    const saved = { raids: { 세르카: old, 벨가르딘: old, "지평의 성당": old, "1막-에기르": old } };
    for (const count of [7, 8]) {
        const setup = buildAutoSetupForRoster(roster, { 테스트6: saved }, count, "gold");
        assert.equal(Object.values(setup.nextGoldByChar).filter(Boolean).length, 6);
        const visible = roster.filter(c => setup.nextVisibleByChar[c.name]);
        assert.equal(visible.length, count);
        const prefs = setup.nextPrefsByChar.테스트6;
        assert.equal(prefs.order?.length, 2);
        assert.equal(Object.values(prefs.raids).filter(r => r.enabled).length, 2);
        for (const entry of Object.values(prefs.raids)) assert.deepEqual(entry.gates, [1]);
        const extra = computeRaidSummaryForRoster(visible.slice(6), setup.nextPrefsByChar, setup.nextGoldByChar, roster);
        assert.equal(extra.totalGold, 0);
        assert.ok(extra.totalBoundGold > 0);
        assert.ok(extra.totalRemainingBoundGold < extra.totalBoundGold);
        const characters = visible.map(c => ({
            id: c.name, name: c.name, itemLevel: c.itemLevelNum, earnsGold: setup.nextGoldByChar[c.name],
            raidIds: Object.entries(setup.nextPrefsByChar[c.name].raids).filter(([,p]) => p.enabled)
                .map(([name,p]) => name + "__" + p.difficulty),
        }));
        const weekly = calculateWeeklyGoldRoster(characters, getWeeklyGoldRaidOptions(), true);
        const summary = computeRaidSummaryForRoster(visible, setup.nextPrefsByChar, setup.nextGoldByChar, roster);
        assert.equal(summary.totalGold, weekly.gold);
        assert.equal(summary.totalBoundGold, weekly.boundGold);
        assert.equal(weekly.characters[6].gold, 0);
        assert.ok(weekly.characters[6].boundGold > 0);
    }
});

test("one check completes all five runs and undo restores rest, including half points", () => {
    const name = "모험가 의뢰";
    const before = { ...getDefaultTaskStatus(name), restGauge: 7.5 };
    const done = toggleGeneralTask(name, before);
    assert.equal(done.completedRuns, 5);
    assert.equal(done.restGauge, 2.5);
    assert.equal(getTaskDisplayStatus(name, done).completedRuns, 1);
    assert.equal(getTaskDisplayStatus(name, done).maxRuns, 1);
    const undone = toggleGeneralTask(name, done);
    assert.equal(undone.completedRuns, 0);
    assert.equal(undone.restGauge, 7.5);
    const partial = changeTaskRuns(name, before, 2);
    assert.equal(getTaskDisplayStatus(name, partial).completedRuns, 1);
    assert.equal(toggleGeneralTask(name, partial).restGauge, 7.5);
    const saved = {lastUpdated: Date.parse("2026-12-24T05:59:59+09:00"), tasks: {a:{[name]:done}, b:{[name]:undone}}};
    const reset = calculateAllGeneralTasks(saved, Date.parse("2026-12-24T06:00:00+09:00"));
    assert.equal(reset.tasks.a[name].restGauge, 2.5);
    assert.equal(reset.tasks.a[name].completedRuns, 0);
    assert.equal(reset.tasks.b[name].restGauge, 10);
    const weekly = toggleGeneralTask("낙원 천상");
    assert.equal(getTaskDisplayStatus("낙원 천상", weekly).completedRuns, 1);
    assert.equal(toggleGeneralTask("낙원 천상", weekly).completedRuns, 0);
});

test("gold designation defaults to six per account even with hidden characters and legacy levels", () => {
    const roster = Array.from({length: 7}, (_,i) => ({name: "캐릭" + i, itemLevel: "1,80" + i}));
    const defaults = resolveGoldDesignations(roster, {});
    assert.equal(defaults.size, 6);
    assert.ok(!defaults.has("캐릭0"));
    const all = Object.fromEntries(roster.map(c => [c.name, true]));
    assert.deepEqual(resolveGoldDesignations(roster, all), defaults);
    assert.deepEqual([...resolveGoldDesignations(roster, {캐릭0:true})], ["캐릭0"]);
    const setup = buildAutoSetupForRoster(roster.map(c => ({ ...c, server: "루페온", class: "바드", combatPower: "9999999" })), {}, 7);
    assert.equal(setup.nextGoldByChar.캐릭0, false);
    assert.equal(setup.nextPrefsByChar.캐릭0.order?.length, 2);
});
