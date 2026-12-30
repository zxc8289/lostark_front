import { buildCalendarSchedule, DYNAMIC_ISLANDS } from "../src/app/lib/calendar";
import { test } from "node:test";
import assert from "node:assert/strict";
import { getWeeklyGoldRaidOptions, recommendWeeklyGoldRaids, calculateWeeklyGoldRoster, type WeeklyGoldRaidOption } from "../src/app/lib/calculators/weekly-gold";
import { CRAFT_OUTPUTS, winterRecipe } from "../src/app/lib/calculators/craft-recipes";
import { GEM_NAMES, WINTER_GEM_RECIPES } from "../src/app/lib/calculators/gem-comparison";
import { changeTaskRuns, countDirectRequests, getDefaultTaskStatus, getTaskDisplayStatus, toggleGeneralTask, calculateAllGeneralTasks } from "../src/app/lib/tasks/general-task-utils";
import { difficultyTone, difficultyStyles, gateStyles } from "../src/app/lib/tasks/raid-display";
import { normalizeRaidGroups, getSelectionLabel, getSelectedRaidGates, meetsRaidEntryRequirements, raidEntryLabel } from "../src/app/lib/tasks/raid-gates";
import { autoSelectGoldRaids, buildAutoSetupForRoster, computeRaidSummaryForRoster, migrateLegacyPrefs } from "../src/app/lib/tasks/raid-utils";
import { getSelectedGoldRaids, resolveGoldDesignations } from "../src/app/lib/tasks/raid-reward-policy";
import { marketRoute, unitPrice } from "../src/server/market-prices";

import { historicalRaids, raidInformation, WINTER_RAIDS, winterRewards } from "../src/server/data/raids";

test("December 23 table has 17 modes with disjoint tradable and bound amounts", () => {
    const options = getWeeklyGoldRaidOptions();
    assert.equal(options.length, 17);
    for (const raid of WINTER_RAIDS) {
        for (const [key, data] of Object.entries(winterRewards[raid])) {
            assert.ok(data.entryCombatPower && !data.pending && !data.previous);
            assert.equal(data.gates.length, 2);
            assert.equal(data.gold, data.gates.reduce((sum,g) => sum + g.gold, 0));
            assert.equal(data.boundGold, data.gates.reduce((sum,g) => sum + g.boundGold, 0));
            if (raid === "지평의 성당" || key === "노말" || key.startsWith("동료")) assert.equal(data.gold, 0);
            assert.ok(data.gates.every(g => g.bonusCost > 0));
        }
    }
    const hard = raidInformation.세르카.difficulty.하드!;
    assert.deepEqual([hard.gold, hard.boundGold], [10500, 31500]);
    assert.deepEqual(raidInformation.세르카.difficulty.나메!.gates.map(g => g.bonusCost), [8190,12290]);
    assert.deepEqual(raidInformation.벨가르딘.difficulty.마스터!.gates.map(g => g.bonusCost), [7940,11900]);
});

test("2부 17개 난이도는 아이템 레벨과 무관하게 최소 전투력부터 입장할 수 있다", () => {
    for (const option of getWeeklyGoldRaidOptions()) {
        const power = option.entryCombatPower!;
        assert.equal(raidEntryLabel(option), "전투력 " + power.toLocaleString("ko-KR"));
        assert.ok(meetsRaidEntryRequirements(option, NaN, power));
        assert.ok(meetsRaidEntryRequirements(option, option.level - 1, power.toLocaleString("ko-KR")));
        assert.ok(!meetsRaidEntryRequirements(option, 1900, power - 0.01));
        assert.ok(!meetsRaidEntryRequirements(option, 1900));
    }
    for (const sort of ["latest", "gold", "trade"] as const) {
        const prev = { raids: {}, manualCombatPower: "8,800" };
        const low = autoSelectGoldRaids(0, prev, sort);
        assert.deepEqual(low, autoSelectGoldRaids(1900, prev, sort, "8800"));
        assert.equal(low.raids["벨가르딘"].difficulty, "나메");
    }
});

test("power thresholds, party tie-break and default gold order agree across both tools", () => {
    const cases: [number, string, string[], number, number][] = [
        [1699, "9000", ["벨가르딘__나메", "세르카__나메"], 123000, 16000],
        [0, "6,900", ["세르카__나메", "벨가르딘__마스터"], 94500, 31500],
        [1789, "8,799.99", ["세르카__나메", "벨가르딘__마스터"], 94500, 31500],
        [1700, "999", [], 0, 0],
        [1700, "1,000", ["지평의 성당__노말"], 0, 30000],
        [1700, "1250", ["지평의 성당__노말", "세르카__노말"], 0, 60000],
        [1740, "4400", ["벨가르딘__하드", "세르카__마스터"], 50000, 50000],
        [1765, "6900", ["세르카__나메", "벨가르딘__마스터"], 94500, 31500],
        [1790, "8,800", ["벨가르딘__나메", "세르카__나메"], 123000, 16000],
    ];
    for (const [level, combatPower, ids, gold, bound] of cases) {
        const recommendations = recommendWeeklyGoldRaids(level, getWeeklyGoldRaidOptions(), "trade", { combatPower });
        assert.deepEqual(recommendations.map(r => r.id), ids);
        assert.equal(recommendations.reduce((s,r) => s + r.gold, 0), gold);
        assert.equal(recommendations.reduce((s,r) => s + r.boundGold, 0), bound);
        const prefs = autoSelectGoldRaids(level, undefined, undefined, combatPower);
        assert.deepEqual([...getSelectedGoldRaids(prefs)].map(n => n + "__" + prefs.raids[n].difficulty), ids);
    }
    const latest = autoSelectGoldRaids(1790, undefined, "latest", "8800");
    assert.deepEqual(latest.order, ["벨가르딘", "지평의 성당"]);
    assert.deepEqual(autoSelectGoldRaids(1790, latest), latest);
    assert.deepEqual(autoSelectGoldRaids(1699, latest, "gold", "9000").order, ["벨가르딘", "세르카"]);
});

test("Behemoth transfers only the second gate once, and archived rewards stay separate", () => {
    assert.equal(raidInformation.베히모스.gates, 1);
    assert.equal(raidInformation.베히모스.difficulty.노말!.gates[0].gold, 0);
    assert.equal(historicalRaids.베히모스.difficulty.노말!.gates.length, 2);
    for (const gates of [[1],[1,2]]) {
        const prefs = migrateLegacyPrefs({raids:{베히모스:{enabled:true, difficulty:"노말", gates}}});
        assert.deepEqual(prefs.raids.베히모스.gates, gates.includes(2) ? [1] : []);
        assert.deepEqual(prefs.raids.베히모스.legacyGates, gates);
        assert.deepEqual(migrateLegacyPrefs(prefs), prefs);
    }
});

test("old Behemoth assignments split into two parties without losing members or schedules", () => {
    const slots = Array.from({length:16}, (_,i) => ({name: "멤버" + i}));
    const old = {id:"original", raidName:"베히모스", groupName:"금요일", scheduleTime:"20:30", maxMembers:16, slots};
    const groups = normalizeRaidGroups([old]);
    assert.equal(groups.length, 2);
    assert.deepEqual(groups.flatMap(g => g.slots), slots);
    assert.ok(groups.every(g => g.maxMembers === 8 && g.scheduleTime === "20:30"));
    assert.deepEqual(normalizeRaidGroups(groups), groups);
    assert.equal(normalizeRaidGroups([{...old, slots: [...slots.slice(0,8), ...Array(8).fill(null)]}]).length, 1);
});

test("all three auto setup priorities select two raids and show the same totals as the calculator", () => {
    const roster = [{ name: "테스트", class: "바드", server: "루페온", itemLevelNum: 1800, itemLevel: "1800", combatPower: "9999999" }];
    for (const mode of ["latest", "gold", "trade"] as const) {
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
    assert.deepEqual([...getSelectedGoldRaids(migrated)], []);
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
    assert.equal(winterRecipe(input).outputCount,10);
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
    assert.equal(fake.mock.callCount(),2);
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
        assert.equal(extra.totalBoundGold, 92000 + (count - 7) * 139000);
        assert.equal(extra.totalRemainingBoundGold, 55500 + (count - 7) * 139000);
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
        assert.equal(weekly.characters[6].boundGold, 92000);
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

test("trade order uses tradable gold, gold order uses all gold, latest uses release date", () => {
    const options = getWeeklyGoldRaidOptions();
    for (const [sort, names] of [
        ["trade", ["벨가르딘", "세르카"]],
        ["gold", ["벨가르딘", "지평의 성당"]],
        ["latest", ["벨가르딘", "지평의 성당"]],
    ] as const) {
        assert.deepEqual(autoSelectGoldRaids(1740, undefined, sort, "4400").order, names);
        assert.deepEqual(recommendWeeklyGoldRaids(1740, options, sort, {combatPower:4400}).map(r => r.raidName), names);
    }
    assert.deepEqual(autoSelectGoldRaids(1790, undefined, "gold", "8800").order, ["벨가르딘", "세르카"]);
});

test("manual bound rewards stay scoped to each character, difficulty and gate, including zero", () => {
    const roster = Array.from({length:7}, (_,i) => ({name:String(i), server:"루페온", itemLevelNum:1790}));
    const raid = {enabled:true, isGold:true, difficulty:"하드" as const, gates:[1], manualBoundGold:{"하드:1":123, "하드:2":0}};
    const summary = computeRaidSummaryForRoster(roster, {"6":{raids:{세르카:raid}}});
    assert.equal(summary.totalBoundGold,123);
    assert.equal(summary.totalRemainingBoundGold,0);
    assert.equal(getSelectedRaidGates("세르카",{...raid,difficulty:"마스터"})[0].characterBoundGold,undefined);
    const options = getWeeklyGoldRaidOptions();
    const rows = roster.map((c,i) => ({name:c.name, id:c.name, itemLevel:1790, earnsGold:i<6, raidIds:["세르카__하드"],
        manualBoundGold:{"세르카__하드":123}}));
    const weekly = calculateWeeklyGoldRoster(rows, options, true);
    assert.equal(weekly.characters[6].boundGold,123);
    assert.equal(weekly.characters[0].boundGold,31500);
});

test("master has its own gold tone in companion and party modes without changing hard or nightmare", () => {
    for (const key of ["동료 마스터", "마스터"]) {
        const tone = difficultyTone(key);
        assert.equal(tone, "마스터");
        assert.match(gateStyles[tone].check, /F5B83D/);
        assert.equal(difficultyStyles[tone].check, gateStyles[tone].check);
        assert.notEqual(difficultyStyles[tone].badge, difficultyStyles.나메.badge);
    }
    assert.equal(difficultyTone("동료 하드"), "하드");
    assert.match(gateStyles[difficultyTone("하드")].check, /FF5252/);
    assert.match(gateStyles[difficultyTone("나메")].check, /6D28D9/);
});
