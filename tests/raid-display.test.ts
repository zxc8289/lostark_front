import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RaidModeLabel, { RaidBonusLabel } from "../src/app/components/tasks/RaidModeLabel";
import TaskCard from "../src/app/components/tasks/TaskCard";
import { damageBasis, damageRows, damageCuts, formatDamage, totalDamageShare } from "../src/app/lib/calculators/dps-reference";
import { winterRewards, type DifficultyKey } from "../src/server/data/raids";
import { MATERIAL_ICONS, raidMaterials } from "../src/app/lib/calculators/bonus-materials";
import { getSelectedRaidGates, getSelectionLabel, withGateDifficulty } from "../src/app/lib/tasks/raid-gates";
import { computeRaidSummaryForRoster } from "../src/app/lib/tasks/raid-utils";
import { getRaidCardGold } from "../src/app/lib/tasks/raid-reward-policy";

test("표와 카드의 관문 아이콘은 더보기와 같은 크기이며 테마별 모드 색과 바탕색을 사용한다", () => {
    for (const table of [true, false]) {
        const bonus = renderToStaticMarkup(createElement(RaidBonusLabel, { table }));
        const frame = bonus.match(/^<span class="(.+?) -top-/)?.[1];
        assert.ok(frame?.includes("size-[12px] sm:size-[14px] rounded-full border border-gray-500/60"));
        const badge = (difficulty: DifficultyKey, gateIndex: number, raidName = "벨가르딘") =>
            renderToStaticMarkup(createElement(RaidModeLabel, { raidName, table, gateIndex, difficulty }));
        for (const difficulty of ["노말", "동료 하드", "동료 마스터", "하드", "마스터", "나메"] as const) {
            const companion = difficulty === "노말" || difficulty.startsWith("동료 ");
            for (const gate of [1, 2]) {
                const icon = badge(difficulty, gate);
                assert.ok(icon.startsWith(`<span class="${frame} -bottom-[3px] sm:-bottom-1"`));
                assert.match(icon, /<svg .*fill="none".*stroke="currentColor".*stroke-width="2"/);
                assert.doesNotMatch(icon, /shadow|outline-/);
                assert.ok(icon.includes(table ? "var(--surface-111217)" : "var(--surface-222429)"));
                assert.match(icon, /size-\[9px\] sm:size-\[10px\]/);
                assert.ok(icon.includes(companion ? "color:var(--raid-mode-companion)" : "color:var(--raid-mode-party)"));
                assert.ok(icon.includes(`aria-label="${gate}관문 ${companion ? "동료" : "파티"}"`));
                assert.match(icon, companion ? /lucide-bot/ : /lucide-users-round/);
            }
        }
        assert.equal(badge("하드", 2, "카멘"), "");
        assert.equal(badge("싱글", 1), "");
    }
});

test("관문 모드를 양방향으로 교차해도 체크와 거골·귀속 골드를 관문별로 유지한다", () => {
    const raid = "벨가르딘";
    const character = { name: "테스트", server: "루페온", itemLevelNum: 1765 };
    const initial = { enabled: true, difficulty: "마스터" as const, gates: [1], isGold: true };
    for (const index of [1, 2]) {
        const mixed = withGateDifficulty(raid, initial, index, "동료 마스터");
        const restored = JSON.parse(JSON.stringify(mixed));
        assert.deepEqual(restored.gates, [1]);
        const gates = getSelectedRaidGates(raid, restored);
        assert.deepEqual(gates.map(g => g.difficulty), index === 1 ? ["동료 마스터", "마스터"] : ["마스터", "동료 마스터"]);
        const card = renderToStaticMarkup(createElement(TaskCard, { ...mixed, kind: "그림자", raidName: raid, isBonus: true }));
        assert.deepEqual(card.match(/lucide-(bot|users-round)/g), index === 1
            ? ["lucide-bot", "lucide-users-round"] : ["lucide-users-round", "lucide-bot"]);
        assert.equal(card.match(/aria-pressed="true"/g)?.length, 1);
        const summary = computeRaidSummaryForRoster([character], { 테스트: { raids: { [raid]: restored } } });
        assert.deepEqual([summary.totalGold, summary.totalBoundGold], index === 1 ? [27900, 34100] : [18600, 43400]);
        assert.deepEqual([summary.totalRemainingGold, summary.totalRemainingBoundGold], index === 1 ? [27900, 9300] : [0, 37200]);
        assert.equal(getRaidCardGold(raid, gates, "standard", true), "42,160g");
        assert.deepEqual(withGateDifficulty(raid, mixed, index, "마스터"), { ...initial, gateDifficulties: {} });
    }
});

test("숙제 카드에는 짧은 난이도와 전 관문 예상 순골드를 표시한다", () => {
    const name = "벨가르딘";
    const selection = { difficulty: "나메" } as const;
    assert.equal(getSelectionLabel(name, selection, "compact"), "나메");
    assert.equal(getSelectionLabel(name, selection), "파티 나이트메어");
    assert.equal(getSelectionLabel(name, { difficulty: "동료 하드" }, "compact"), "하드");
    assert.equal(getSelectionLabel(name, { ...selection, gateDifficulties: { 1: "마스터" } }, "compact"), "1관 마스터 · 2관 나메");
    const gates = getSelectedRaidGates(name, selection);
    assert.equal(getRaidCardGold(name, gates, "standard", false), "75,000g");
    assert.equal(getRaidCardGold(name, gates, "standard", true), "51,000g");
    assert.equal(getRaidCardGold(name, gates, "none", false), null);
    const bound = gates.map(gate => ({ ...gate, characterBoundGold: 15000 }));
    assert.equal(getRaidCardGold(name, bound, "character-bound", false), "30,000g");
});

test("모든 레이드에서 잔혈 기준을 4인 40%, 8인 20%로 나눠 역산한다", () => {
    const kazeros = damageRows("카제로스", "1막").하드![0];
    assert.equal(damageBasis("1막", kazeros), 3000);
    assert.equal(damageBasis("세르카", kazeros), 1500);
    assert.equal(damageBasis("지평의 성당", kazeros), 1500);
    assert.equal(damageBasis("벨가르딘", kazeros), 3000);
    assert.deepEqual(kazeros, { gate: 1, hp: 2698, range: [450, 600] });
    assert.deepEqual(damageCuts("세르카"), { strongCut: 30, bleedCut: 40 });
    assert.deepEqual(damageCuts("지평의 성당"), damageCuts("세르카"));
    assert.deepEqual(damageCuts("벨가르딘"), { strongCut: 15, bleedCut: 20 });
    const rows = damageRows("그림자", "세르카");
    assert.equal(rows.나메![0].hp, 3_192_315_474_225 / 1e8);
    assert.equal(damageBasis("세르카", rows.나메![1]), rows.나메![1].range[1] / 0.4);
    assert.deepEqual(rows.나메![1].range.map(formatDamage), ["1조 1,393.9억", "1조 5,191.86억"]);
    assert.deepEqual(rows.하드!.map(row => row.hp), [6522.55861101, 7759.88399593]);
    assert.equal(damageRows("어비스 던전", "지평의 성당").나메, undefined);
});

test("평균 지분은 비워 둔 관문도 포함하고 잔혈 기준이 누락되면 합산하지 않는다", () => {
    const rows = damageRows("카제로스", "1막").하드!;
    // 1관 600 / 0.2 = 3000, 2관 800 / 0.2 = 4000
    assert.equal(totalDamageShare("1막", rows, { 1: 700 }), 10);
    assert.equal(totalDamageShare("1막", rows, { 1: 700, 2: 0 }), 10);
    assert.equal(totalDamageShare("1막", rows, { 1: 300, 2: 1100 }), 20);
    assert.equal(totalDamageShare("1막", rows, {}), 0);
    assert.equal(totalDamageShare("세르카", rows, { 2: 700 }), 20);
    assert.equal(totalDamageShare("세르카", [rows[0], { gate: 2, hp: 0, range: [0, 0] }], { 1: 300 }), null);
});

test("그림자 레이드 관문별 체력과 컷을 동료·파티 간에 공유하지 않는다", () => {
    const serka = damageRows("그림자", "세르카");
    assert.deepEqual(serka.마스터!.map(row => row.hp), [14852.35640443, 17670.21360458]);
    assert.deepEqual(serka.마스터![0].range.map(formatDamage), ["4,455.71억", "5,940.94억"]);
    assert.deepEqual(serka["동료 마스터"]![0].range.map(formatDamage), ["1,632.21억", "2,176.27억"]);
    const bell = damageRows("그림자", "벨가르딘");
    assert.deepEqual(bell.하드!.map(row => row.hp), [17966.02325518, 19797.07460876]);
    assert.deepEqual(bell.하드![1].range.map(formatDamage), ["2,969.56억", "3,959.41억"]);
    assert.deepEqual(bell["동료 하드"]![1].range.map(formatDamage), ["583.02억", "777.36억"]);
    assert.equal(damageBasis("벨가르딘", bell["동료 하드"]![1]), bell["동료 하드"]![1].range[1] / 0.2);
    assert.deepEqual(bell.마스터!.map(row => row.hp), [41952.21574955, 46227.72026024]);
    assert.deepEqual(bell.나메!.map(row => row.hp), [84169.87875259, 92748.40091708]);
    assert.deepEqual(bell.나메![0].range.map(formatDamage), ["1조 2,625.48억", "1조 6,833.98억"]);
});

test("지평의 성당 파티 모드는 하드와 마스터의 관문별 체력과 4인 기준을 유지한다", () => {
    const raid = "지평의 성당";
    const rows = damageRows("어비스 던전", raid);
    assert.deepEqual(rows.하드!.map(row => row.hp), [6180.00185466, 6085.34156675]);
    assert.deepEqual(rows.마스터!.map(row => row.hp), [14226.73639393, 14344.90511863]);
    const [first, second] = rows.하드!;
    assert.equal(totalDamageShare(raid, rows.하드!, { 1: first.range[1], 2: second.range[1] })?.toFixed(1), "40.0");
});

test("동료 모드 18개 관문의 최대 체력과 강투·잔혈 기준으로 지분을 계산한다", () => {
    const cases = [
        ["그림자", "세르카", "노말", 977.68815902, 1261.78296407],
        ["그림자", "세르카", "동료 하드", 2449.30068879, 3160.94242005],
        ["그림자", "세르카", "동료 마스터", 5440.68648077, 7021.49374217],
        ["그림자", "벨가르딘", "노말", 1363.59676373, 2058.32886042],
        ["그림자", "벨가르딘", "동료 하드", 2746.94350940, 3886.81542749],
        ["그림자", "벨가르딘", "동료 마스터", 6659.80357258, 9214.07246860],
        ["어비스 던전", "지평의 성당", "노말", 757.58614680, 847.39735748],
        ["어비스 던전", "지평의 성당", "동료 하드", 1914.30476045, 2230.40475077],
        ["어비스 던전", "지평의 성당", "동료 마스터", 4376.18708153, 5099.31127178],
    ] as const;
    for (const [category, raid, difficulty, first, second] of cases) {
        const rows = damageRows(category, raid)[difficulty]!;
        assert.deepEqual(rows.map(row => row.hp), [first, second], raid + " " + difficulty);
        const [strong, bleed] = raid === "벨가르딘" ? [15, 20] : [30, 40];
        for (const row of rows) {
            assert.deepEqual(row.range, [row.hp * strong / 100, row.hp * bleed / 100]);
        }
        const share = totalDamageShare(raid, rows, { 1: first / 4, 2: second / 4 });
        assert.equal(share?.toFixed(2), "25.00");
    }
});

test("피해량은 1만 억부터 조와 억으로 나눠 표시한다", () => {
    assert.equal(formatDamage(0), "0억");
    assert.equal(formatDamage(10000), "1조");
    const [strong, bleed] = damageRows("그림자", "세르카").나메![0].range;
    assert.equal(formatDamage(strong), "9,576.95억");
    assert.equal(formatDamage(bleed), "1조 2,769.26억");
});

test("세 레이드 17개 모드의 관문별 고정 보상, 골드와 더보기 비용이 관문 정보와 일치한다", () => {
    // 클리어 파괴석, 더보기 파괴석, 총 골드, 더보기 비용 순으로 각 관문의 수량을 확인한다.
    type Pair = [number, number];
    type Case = [keyof typeof winterRewards, DifficultyKey[], Pair, Pair, Pair, Pair];
    const cases: Case[] = [
        ["세르카", ["노말"], [15,25], [30,40], [13500,16500], [4320,5280]],
        ["세르카", ["동료 하드","하드"], [20,30], [35,50], [16500,25500], [5280,8160]],
        ["세르카", ["동료 마스터","마스터"], [35,50], [60,80], [20000,30000], [6400,9600]],
        ["세르카", ["나메"], [40,60], [70,90], [25600,38400], [8190,12290]],
        ["지평의 성당", ["노말"], [15,25], [30,40], [13500,16500], [4320,5280]],
        ["지평의 성당", ["동료 하드","하드"], [20,30], [35,50], [16000,24000], [5120,7680]],
        ["지평의 성당", ["동료 마스터","마스터"], [35,50], [60,80], [20000,30000], [6400,9600]],
        ["벨가르딘", ["노말"], [20,30], [30,50], [16000,24000], [5120,7680]],
        ["벨가르딘", ["동료 하드","하드"], [35,50], [60,80], [20000,30000], [6400,9600]],
        ["벨가르딘", ["동료 마스터","마스터"], [40,60], [65,90], [24800,37200], [7940,11900]],
        ["벨가르딘", ["나메"], [45,70], [70,110], [30000,45000], [9600,14400]],
    ];
    const checked = new Set<string>();
    for (const [raid, diffs, clear, bonus, gold, costs] of cases) {
        for (const diff of diffs) {
            checked.add(raid + diff);
            const gates = winterRewards[raid][diff]!.gates;
            assert.equal(gates.length, 2);
            for (const [i, gate] of gates.entries()) {
                const row = raidMaterials(raid, diff, gate.index);
                assert.equal(gate.gold + gate.boundGold, gold[i]);
                assert.equal(gate.bonusCost, costs[i]);
                assert.equal(row.clear["생명의 파괴석"], clear[i]);
                assert.equal(row.clear["생명의 수호석"], clear[i] * 3);
                assert.equal(row.clear["클리어 메달"], (raid === "벨가르딘" ? [1700,2700] : [1300,2100])[i]);
                assert.equal(row.bonus["생명의 파괴석"], bonus[i]);
                assert.equal(row.bonus["생명의 수호석"], bonus[i] * 3);
                assert.equal(row.bonus["클리어 메달"], undefined);
                for (const name of Object.keys({ ...row.clear, ...row.bonus })) assert.ok(MATERIAL_ICONS[name], name);
            }
            const total = raidMaterials(raid, diff);
            assert.equal(total.clear["클리어 메달"], raid === "벨가르딘" ? 4400 : 3400);
            assert.equal(total.bonus["생명의 파괴석"], bonus[0] + bonus[1]);
        }
    }
    assert.equal(checked.size, 17);
    assert.deepEqual(checked, new Set(Object.entries(winterRewards).flatMap(([raid, modes]) =>
        Object.keys(modes).map(diff => raid + diff))));
});

test("조율석은 2관문 클리어와 더보기에 각각 합산하고 탈것은 클리어에만 표시한다", () => {
    const broom = "탈것 : 고통의 마녀 빗자루";
    for (const [raid, modes] of Object.entries(winterRewards)) {
        for (const diff of Object.keys(modes) as DifficultyKey[]) {
            const serka = raid === "세르카" && diff === "나메";
            const amount = raid === "벨가르딘" ? (diff === "나메" ? 2 : diff.endsWith("마스터") ? 1 : 0) : 0;
            const expected = serka ? { "고대 보구 조율석": 2, "고대 장신구 조율석": 6 }
                : amount ? { "고대 무기 조율석": amount, "고대 방어구 조율석": amount * 3 } : {};
            for (const gate of [1, 2, undefined]) {
                const rewards = raidMaterials(raid, diff, gate);
                for (const type of ["clear", "bonus"] as const) {
                    const stones = Object.entries(rewards[type]).filter(([name]) => name.endsWith("조율석"));
                    assert.deepEqual(Object.fromEntries(stones), gate === 1 ? {} : expected);
                    assert.equal(rewards[type][broom], serka && gate !== 1 && type === "clear" ? 1 : undefined);
                }
            }
        }
    }
    assert.deepEqual(raidMaterials("지평의 성당", "나메"), { clear: {}, bonus: {} });
});

test("재료 이미지 경로는 실제 PNG 파일을 가리킨다", () => {
    for (const path of Object.values(MATERIAL_ICONS)) {
        assert.equal(readFileSync("public" + path).subarray(0, 8).toString("hex"), "89504e470d0a1a0a", path);
    }
});
