import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TaskCard from "../src/app/components/tasks/TaskCard";
import RaidSetupFields, { setupTargetLabel } from "../src/app/components/tasks/RaidSetupOptions";
import { DEMO_ROSTER, DEMO_SETUP, DEMO_TOTALS } from "../src/app/lib/tasks/demo-roster";
import { getSelectedRaidGates, meetsRaidEntryRequirements } from "../src/app/lib/tasks/raid-gates";
import { getNetGateGold, getRaidCardGold, mergeAccountRosters, resolveRosterGold, toggleGateBonus } from "../src/app/lib/tasks/raid-reward-policy";
import { buildAutoSetupForRoster, computeRaidSummaryForRoster } from "../src/app/lib/tasks/raid-utils";
import { calculateWeeklyGoldRoster, getWeeklyGoldRaidOptions } from "../src/app/lib/calculators/weekly-gold";
import { raidInformation } from "../src/server/data/raids";

const roster = (server: string, count: number, prefix = server) =>
    Array.from({ length: count }, (_, i) => ({
        server, name: prefix + (i + 1), itemLevelNum: 1810 - i, combatPower: "9500",
    }));
const nightmare = { enabled: true, isGold: true, gates: [] as number[], difficulty: "나메" as const };
const options = getWeeklyGoldRaidOptions();

test("자동 세팅은 기본적으로 최고 레벨 캐릭터의 서버만 표시하고 타 서버 기록은 보존한다", () => {
    const main = roster("니나브", 8);
    const other = roster("카마인", 9).map(c => ({ ...c, itemLevelNum: c.itemLevelNum - 10 }));
    const all = [...other, ...main.reverse()];
    const saved = { raids: { 세르카: { ...nightmare, gates: [1], bonusGates: [2] } } };
    const setup = buildAutoSetupForRoster(all, { 카마인1: saved });
    assert.deepEqual(Object.keys(setup.nextVisibleByChar).filter(name => setup.nextVisibleByChar[name]),
        ["니나브1", "니나브2", "니나브3", "니나브4", "니나브5", "니나브6"]);
    assert.equal(setup.nextVisibleByChar.카마인1, false);
    assert.equal(setup.nextGoldByChar.카마인1, undefined);
    assert.equal(setup.nextPrefsByChar.카마인1, saved);
    assert.equal(setup.nextPrefsByChar.카마인2, undefined);
    const combined = buildAutoSetupForRoster(all, setup.nextPrefsByChar, 7, "trade", "all");
    assert.equal(Object.values(combined.nextVisibleByChar).filter(Boolean).length, 14);
    assert.equal(Object.values(combined.nextGoldByChar).filter(Boolean).length, 12);
    assert.deepEqual(combined.nextPrefsByChar.카마인1.raids.세르카.gates, [1]);
    assert.deepEqual(combined.nextPrefsByChar.카마인1.raids.세르카.bonusGates, [2]);
});

test("서버 선택과 확인창은 동점이면 목록에서 먼저 나온 서버를 사용한다", () => {
    const first = roster("루페온", 1);
    const both = [...first, ...roster("카마인", 2)];
    const primary = { scope: "primary", sort: "trade", count: 6 } as const;
    const all = { ...primary, scope: "all" } as const;
    assert.equal(setupTargetLabel(both, primary), "루페온 상위 6캐릭");
    assert.equal(setupTargetLabel(both, all), "서버별 상위 6캐릭");
    assert.equal(buildAutoSetupForRoster(both, {}).nextVisibleByChar.카마인1, false);
    const render = (rows: typeof both, options: typeof primary | typeof all) =>
        renderToStaticMarkup(createElement(RaidSetupFields, { roster: rows, setup: { options, update() {} } }));
    assert.match(render(both, primary), /최고 레벨 서버/);
    assert.match(render(both, all), /서버별 캐릭터 수/);
    assert.doesNotMatch(render(first, primary), /대상 서버/);
});

test("서버별로 6명을 지정하면 7~10번째 캐릭터 모두 세르카 나메 64,000 귀속", () => {
    const all = [...roster("니나브", 10), ...roster("카마인", 7), ...roster("루페온", 3)].reverse();
    const setup = buildAutoSetupForRoster(all, {}, 10, "trade", "all");
    const gold = resolveRosterGold(all, setup.nextGoldByChar);
    assert.equal(gold.designated.size, 15);
    assert.equal(gold.countFor("루페온1"), 3);
    assert.equal(gold.modeFor("카마인6"), "standard");
    assert.equal(gold.modeFor("카마인7"), "character-bound");
    const weekly = calculateWeeklyGoldRoster(all.map(c => ({
        ...c, id: c.name, itemLevel: c.itemLevelNum, earnsGold: setup.nextGoldByChar[c.name], raidIds: ["세르카__나메"],
    })), options, true);
    assert.equal(weekly.gold, 15 * 48000);
    assert.equal(weekly.boundGold, 15 * 16000 + 5 * 64000);
    for (const index of [7, 8, 9, 10]) {
        const c = all.find(c => c.name === "니나브" + index)!;
        assert.equal(gold.modeFor(c.name), "character-bound");
        const extra = computeRaidSummaryForRoster([c], { [c.name]: { raids: { 세르카: nightmare } } }, setup.nextGoldByChar, all);
        assert.deepEqual([extra.totalGold, extra.totalBoundGold], [0, 64000]);
        const row = weekly.characters.find(row => row.id === c.name)!;
        assert.deepEqual([row.gold, row.boundGold], [0, 64000]);
    }
    const allServers = buildAutoSetupForRoster(all, {}, 6, "trade", "all");
    assert.equal(Object.values(allServers.nextVisibleByChar).filter(Boolean).length, 15);
    const saved = { ...setup.nextGoldByChar, 니나브1: false };
    assert.equal(resolveRosterGold(all, saved).modeFor("니나브10"), "none");
    assert.equal(resolveRosterGold(all, saved).modeFor("카마인7"), "character-bound");
    assert.equal(resolveRosterGold(all, { ...saved, 니나브10: true }).modeFor("니나브1"), "character-bound");
});

test("계정 통합 보기에서도 같은 서버의 지정 인원을 합산하지 않는다", () => {
    const a = roster("카마인", 8, "가");
    const b = roster("카마인", 6, "나");
    const merged = mergeAccountRosters([a, b]);
    const gold = resolveRosterGold(merged);
    assert.equal(gold.designated.size, 12);
    assert.equal(gold.modeFor("가8"), "character-bound");
    assert.equal(gold.modeFor("나6"), "standard");
    assert.equal(resolveRosterGold(JSON.parse(JSON.stringify(merged))).designated.size, 12);
    assert.equal(resolveRosterGold(merged, { 가1: false }).countFor("나1"), 6);
    assert.equal(resolveRosterGold(a.map(c => ({ name: c.name }))).designated.size, 6);
});

test("모든 보상 레이드와 난이도에서 관문별 거골과 귀속을 전액 귀속으로 합산한다", () => {
    assert.equal(options.length, 17);
    for (const row of options) {
        const gates = getSelectedRaidGates(row.raidName, row);
        for (const gate of gates) {
            for (const bonus of [false, true]) {
                const reward = getNetGateGold(row.raidName, gate, "character-bound", bonus);
                assert.deepEqual(reward, { gold: 0, boundGold: gate.gold + gate.boundGold - (bonus ? gate.bonusCost : 0) });
            }
        }
    }
});

test("기존 전체 더보기부터 관문별 선택, 체크, 카드와 남은 보상까지 일치한다", () => {
    const all = roster("니나브", 9);
    const gates = getSelectedRaidGates("세르카", nightmare);
    const firstOnly = toggleGateBonus({ isBonus: true }, [1, 2], 2);
    assert.deepEqual(firstOnly.bonusGates, [1]);
    assert.deepEqual(toggleGateBonus(firstOnly, [1, 2], 1).bonusGates, []);
    assert.equal(toggleGateBonus(firstOnly, [1, 2], 2).isBonus, true);
    assert.equal(getRaidCardGold("세르카", gates, "character-bound", firstOnly), "55,810g");
    assert.equal(getRaidCardGold("세르카", gates, "standard", { isBonus: true }), "43,520g");
    const raid = { ...nightmare, ...firstOnly, gates: [1] };
    const card = renderToStaticMarkup(createElement(TaskCard, { ...raid, kind: "그림자", raidName: "세르카" }));
    assert.equal(card.match(/>\+<\/span>/g)?.length, 1);
    const summary = computeRaidSummaryForRoster([all[8]], { 니나브9: { raids: { 세르카: raid } } }, undefined, all);
    assert.deepEqual([summary.totalGold, summary.totalBoundGold, summary.totalRemainingBoundGold], [0, 55810, 38400]);
    const mixed = { ...raid, gateDifficulties: { 2: "동료 마스터" as const }, bonusGates: [2] };
    const standard = computeRaidSummaryForRoster([all[0]], { 니나브1: { raids: { 세르카: mixed } } });
    assert.deepEqual([standard.totalGold, standard.totalBoundGold, standard.totalRemainingBoundGold], [19200, 26800, 20400]);
});

test("내 숙제 체험 캐릭터는 입장 조건을 충족하는 레이드 두 개만 시작한다", () => {
    assert.equal(DEMO_TOTALS.totalRemainingTasks, DEMO_ROSTER.length * 2);
    for (const c of DEMO_ROSTER) {
        const raids = Object.entries(DEMO_SETUP.nextPrefsByChar[c.name].raids);
        assert.equal(raids.length, 2);
        for (const [name, pref] of raids) {
            assert.ok(pref.isGold && pref.enabled);
            assert.ok(meetsRaidEntryRequirements(raidInformation[name].difficulty[pref.difficulty]!, c.itemLevelNum!, c.combatPower));
        }
    }
});
