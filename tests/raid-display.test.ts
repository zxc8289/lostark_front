import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { damageBasis, damageRows, damageCuts, formatDamage } from "../src/app/lib/calculators/dps-reference";
import { winterRewards, type DifficultyKey } from "../src/server/data/raids";
import { MATERIAL_ICONS, raidMaterials } from "../src/app/lib/calculators/bonus-materials";

test("카제로스 기존 기준과 4인 레이드 체력 기준을 구분한다", () => {
    const kazeros = damageRows("카제로스", "1막").하드![0];
    assert.equal(damageBasis("카제로스", kazeros), 3000);
    assert.deepEqual(kazeros, { gate: 1, hp: 2698, range: [450, 600] });
    assert.deepEqual(damageCuts("세르카"), { strongCut: 30, bleedCut: 40 });
    assert.deepEqual(damageCuts("지평의 성당"), damageCuts("세르카"));
    assert.deepEqual(damageCuts("벨가르딘"), { strongCut: 15, bleedCut: 20 });
    const rows = damageRows("그림자", "세르카");
    assert.equal(rows.나메![0].hp, 3_192_315_474_225 / 1e8);
    assert.equal(damageBasis("그림자", rows.나메![1]), 3_797_965_595_082 / 1e8);
    assert.deepEqual(rows.나메![1].range.map(formatDamage), ["1조 1,393.9억", "1조 5,191.86억"]);
    assert.equal(rows["동료 하드"]![0].hp, 5000);
    assert.equal(rows.하드![0].hp, 15000);
    assert.equal(rows["동료 마스터"]![0].hp, 0);
    assert.equal(damageRows("어비스 던전", "지평의 성당").나메, undefined);
});

test("그림자 레이드 관문별 체력과 컷을 동료·파티 간에 공유하지 않는다", () => {
    const serka = damageRows("그림자", "세르카");
    assert.deepEqual(serka.마스터!.map(row => row.hp), [14852.35640443, 17670.21360458]);
    assert.deepEqual(serka.마스터![0].range.map(formatDamage), ["4,455.71억", "5,940.94억"]);
    assert.deepEqual(serka["동료 마스터"]!.map(row => row.hp), [0, 0]);
    const bell = damageRows("그림자", "벨가르딘");
    assert.deepEqual(bell.하드!.map(row => row.hp), [17966.02325518, 19797.07460876]);
    assert.deepEqual(bell.하드![1].range.map(formatDamage), ["2,969.56억", "3,959.41억"]);
    assert.deepEqual(bell["동료 하드"]!.map(row => row.hp), [0, 3886.81542749]);
    assert.equal(damageBasis("그림자", bell["동료 하드"]![1]), 3886.81542749);
    assert.deepEqual(bell.마스터!.map(row => row.hp), [0, 0]);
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
