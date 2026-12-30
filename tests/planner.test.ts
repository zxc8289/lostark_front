import test from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { canEnter, checkedTask, groupWarning, matchesTask, pendingTask, plannerRaidEntries, plannerStats, reassignSlots, validatePlanner, validPartySelection, type PlannerCharacter, type PlannerGroup } from "../src/app/lib/tasks/planner";
import { buildParties, buildTaskBatches, buildTaskParties, compositionScore, fillGroup, isSupporter, TRACER_SYNERGY } from "../src/app/lib/tasks/planner-auto";
import { getCommonGateDifficulty, getSelectionLabel, getSelectionEntryRequirements, raidEntryLabel } from "../src/app/lib/tasks/raid-gates";
import { sortRaidEntriesByPriority } from "../src/app/lib/tasks/raid-utils";
import { raidInformation } from "../src/server/data/raids";
import { checkPlannerSave } from "../src/server/planner-save";

const char = (name: string, ownerId = name, className = "소서리스"): PlannerCharacter =>
    ({ name, ownerId, className, itemLevelNum: 1765, combatPower: "6,900" });
const hard = { raidName: "세르카", difficulty: "하드" };
const nightmare = { ...hard, difficulty: "나메" };
const group: PlannerGroup = { ...nightmare, id: "a", groupName: "수요일", maxMembers: 4, slots: [char("A"), null, null, null] };
const strict = { flexible: false, sort: "synergy" } as const;
const relaxed = { flexible: true, sort: "cp" } as const;
const healer = (id: string, owner = id) => char(id, owner, "바드");

test("roster power fallback and mixed gates use the strictest threshold", () => {
    const stats = plannerStats({ itemLevel: "1,765.00", combatPower: "0" }, "6,900.15");
    assert.equal(stats.combatPower, "6900.15");
    const mixed = { ...hard, gateDifficulties: { 2: "나메" as const } };
    assert.ok(canEnter(mixed, { ...char("x"), ...stats }));
    assert.ok(!canEnter(mixed, { ...char("x"), ...plannerStats({itemLevelNum: 1765, combatPower: "6899.99"}, "8000") }));
    assert.ok(!canEnter(mixed, { ...char("x"), combatPower: undefined }));
    assert.ok(!validPartySelection({ ...mixed, gateDifficulties: { 1: "동료 하드" } }));
});

test("2부는 관문 중 가장 높은 전투력만 검사하고 1부는 레벨 조건을 유지한다", () => {
    const mixed = { ...group, difficulty: "하드", gateDifficulties: { 2: "나메" as const } };
    const lowLevel = { ...char("A"), itemLevelNum: 1700 };
    assert.ok(canEnter(mixed, lowLevel));
    assert.equal(validatePlanner([{ ...mixed, slots: [lowLevel, null, null, null] }]), "");
    assert.equal(raidEntryLabel(getSelectionEntryRequirements("세르카", {difficulty: "하드", gateDifficulties: mixed.gateDifficulties})), "전투력 6,900");
    const legacy = { raidName: "종막-카제로스", difficulty: "하드" };
    assert.ok(!canEnter(legacy, lowLevel));
    assert.ok(canEnter(legacy, { ...lowLevel, itemLevelNum: 1730, combatPower: undefined }));
    const weak = { ...char("A"), itemLevelNum: 1810, combatPower: "6899.99" };
    const draft = { ...group, slots: [weak, null, null, null] };
    assert.equal(groupWarning(draft), "");
    assert.equal(canEnter(draft, weak), false);
    assert.match(validatePlanner([draft]), /입장 조건 미달/);
});

test("old parties remain intact but require a valid difficulty for new assignments", () => {
    for (const old of [{...group, difficulty: "노말"}, {...group, raidName: "지평의 성당"}]) {
        assert.ok(groupWarning(old));
        assert.equal(validatePlanner([old], [old]), "");
        assert.ok(validatePlanner([old]));
        assert.ok(validatePlanner([{...old, slots: [char("B"),null,null,null]}], [old]));
    }
    const weak = { ...char("약함"), combatPower: "4400" };
    const slots = [weak, null, null, null, char("가능")];
    const { kept, removed } = reassignSlots(nightmare, slots, []);
    assert.deepEqual(removed, [weak]);
    assert.equal(kept[0]?.name, "가능");
    assert.equal(slots[0], weak);
    assert.ok(validatePlanner([{...group, slots:[weak,null,null,null]}], [{...group, ...hard, slots:[weak,null,null,null]}]));
});

test("bulk checks never change a companion, disabled or differently configured task", () => {
    const task = { enabled:true, difficulty:"하드" as const, gates:[1], isGold:true, legacyGates:[1,2] };
    for (const other of [{...task, difficulty:"동료 하드" as const}, {...task, enabled:false}, {...task, gateDifficulties:{2:"마스터" as const}}]) {
        assert.ok(!matchesTask(hard, other));
        assert.equal(checkedTask(hard, other, 2, true), other);
    }
    assert.equal(checkedTask(hard, undefined, 2, true), undefined);
    assert.ok(pendingTask(hard, task));
    const done = checkedTask(hard, task, 2, true);
    assert.deepEqual(done, {...task, gates:[1,2]});
    assert.ok(!pendingTask(hard, done));
    assert.deepEqual(checkedTask(hard, done, 1, false), {...task, gates:[]});
    assert.deepEqual(task.gates, [1]);
});

test("smart fill handles displaced supports, repeated classes and flexible seats", () => {
    const pool = ["A","B","C","D"].map(n => char(n));
    const slots = fillGroup([healer("S"),null,null,null], pool, strict);
    assert.equal(slots.filter(Boolean).length, 4);
    assert.equal(slots[3]?.className, "소서리스");
    assert.equal(fillGroup(Array(4).fill(null), pool, strict).filter(Boolean).length, 3);
    assert.equal(fillGroup(Array(4).fill(null), pool, relaxed).filter(Boolean).length, 4);
    const filled = fillGroup([char("A"),null,null,null], [char("alt","A"),healer("S"),char("D")], strict);
    assert.equal(filled[3]?.name, "S");
    assert.ok(!filled.some(c => c?.name === "alt"));
});

test("new groups distribute scarce roles and alts before enforcing minimum size", () => {
    const pool = [char("A"),char("B"),char("C"),char("D"),char("D2","D"),healer("S"),healer("S2","S"),char("C2","C")];
    const parties = buildParties(pool, 4, 8, strict);
    assert.equal(parties.length, 2);
    for (const party of parties) {
        assert.equal(new Set(party.map(c => c?.ownerId)).size, 4);
        assert.ok(isSupporter(party[3]!));
    }
    const six = Array.from("ABCDEF", n => char(n));
    assert.deepEqual(buildParties(six,4,3,relaxed).map(g => g.filter(Boolean).length), [3,3]);
    assert.equal(buildParties(six,4,4,strict).length, 0);
    assert.equal(buildParties([...six, healer("G"), healer("H")],8,4,strict)[0].filter(Boolean).length, 8);
});

test("최소 4명으로 설정한 8인 레이드에 대기 중인 다섯 번째 유저를 한 번만 편성한다", () => {
    const registered = [char("A"), char("B"), char("C"), healer("D")];
    const spares = [char("A2", "A"), char("E"), char("E2", "E")];
    for (const options of [relaxed, strict, { ...relaxed, sort: "cp" as const }]) {
        const [slots] = buildTaskParties(registered, spares, 8, 4, options);
        assert.equal(slots.filter(Boolean).length, 5);
        assert.equal(slots.slice(4).filter(Boolean).length, 1);
        assert.equal(slots.filter(c => c?.ownerId === "E").length, 1);
        assert.ok(registered.every(c => slots.includes(c)));
    }
    const [party] = buildTaskParties(registered, spares, 8, 5, relaxed);
    const members = party.filter((c): c is PlannerCharacter => !!c);
    assert.equal(members.length, 5);
    assert.ok(registered.every(c => members.includes(c)));
    assert.equal(members.filter(c => c.ownerId === "E").length, 1);
    assert.deepEqual(buildTaskParties(registered, spares, 8, 6, relaxed), []);
    assert.deepEqual(buildTaskParties([], spares, 8, 2, relaxed), []);
    const [six] = buildTaskParties(registered, [...spares, healer("F")], 8, 5, relaxed);
    assert.equal(six.filter(Boolean).length, 6);
    const [full] = buildTaskParties(registered, [...spares, ...Array.from("FGHI", n => char(n))], 8, 4, relaxed);
    assert.equal(full.filter(Boolean).length, 8);
});

test("여러 난이도의 최소 인원을 먼저 확보한 다음 빈자리를 채운다", () => {
    const shared = char("공통");
    const first = { raidName: "벨가르딘", registered: Array.from("ABCD", n => char(n)), spares: [shared, char("추가")], size: 8 };
    const second = { ...first, registered: Array.from("EFG", n => char(n)), spares: [shared] };
    const other = { ...second, raidName: "세르카", size: 4 };
    const [[a], [b], [c]] = buildTaskBatches([first, second, other], 4, relaxed);
    assert.equal(a.filter(Boolean).length, 5);
    assert.equal(b.filter(Boolean).length, 4);
    assert.ok(!a.includes(shared) && b.includes(shared) && c.includes(shared));
    assert.equal(new Set([...a,...b].filter(Boolean).map(x => x?.name)).size, 9);
});

test("supplemental characters respect role limits and cannot be reused across groups", () => {
    const registered = Array.from("ABC", n => char(n));
    assert.deepEqual(buildTaskParties(registered, [char("D")], 4, 4, strict), []);
    const alts = registered.map(c => char(c.name + "2", c.ownerId));
    const pool = [...registered, ...alts];
    assert.equal(buildTaskParties(pool, [healer("S")], 4, 4, strict).length, 1);
    const groups = buildTaskParties(pool, [healer("S"), healer("S2", "S")], 4, 4, strict);
    assert.equal(groups.length, 2);
    assert.equal(new Set(groups.flat().map(c => c?.name)).size, 8);
    for (const slots of groups) {
        assert.equal(new Set(slots.map(c => c?.ownerId)).size, 4);
        assert.equal(slots[3]?.ownerId, "S");
    }
});

test("planner highlights the overall difficulty only when every gate agrees", () => {
    for (const raidName of ["벨가르딘", "세르카"]) {
        for (const difficulty of ["하드", "마스터", "나메"] as const) {
            const base = difficulty === "하드" ? "나메" : "하드";
            assert.equal(getCommonGateDifficulty(raidName, { difficulty }), difficulty);
            for (const gate of [1, 2]) {
                assert.equal(getCommonGateDifficulty(raidName, {
                    difficulty: base, gateDifficulties: { [gate]: difficulty },
                }), null);
            }
            assert.equal(getCommonGateDifficulty(raidName, {
                difficulty: base, gateDifficulties: { 1: difficulty, 2: difficulty },
            }), difficulty);
        }
    }
    assert.equal(getCommonGateDifficulty("아브렐슈드", {
        difficulty: "노말", gateDifficulties: { 1: "하드", 2: "하드", 3: "하드" },
    }), null);
});

test("planner ranks party entries only and keeps homework mode labels intact", () => {
    const sorted = sortRaidEntriesByPriority(plannerRaidEntries, "recommended", 1800, 2650);
    const names = sorted.map(([name]) => name);
    assert.ok(names.indexOf("세르카") < names.indexOf("벨가르딘"));
    assert.ok(names.indexOf("지평의 성당") < names.indexOf("벨가르딘"));
    assert.equal(sortRaidEntriesByPriority(plannerRaidEntries, "recommended", 1700, "6,900")[0][0], "세르카");
    assert.equal(sortRaidEntriesByPriority(plannerRaidEntries, "recommended", 1700, "8,800")[0][0], "벨가르딘");
    for (const [raidName, info] of sorted) {
        const keys = Object.keys(info.difficulty);
        assert.ok(keys.length > 0 && keys.length <= 3);
        assert.ok(keys.every(difficulty => validPartySelection({ raidName, difficulty })));
    }
    assert.ok(raidInformation["세르카"].difficulty["동료 하드"]);
    const mixed = { difficulty: "마스터", gateDifficulties: { 2: "나메" } } as const;
    assert.equal(getSelectionLabel("벨가르딘", mixed, "planner"), "1관 마스터 · 2관 나이트메어");
    assert.equal(getSelectionLabel("벨가르딘", mixed), "1관 파티 마스터 · 2관 파티 나이트메어");
});

test("role and synergy lookup uses learned styles and fixed tracer crit damage", () => {
    assert.equal(isSupporter(healer("A")), true);
    assert.equal(isSupporter({...healer("A"), styleName:"진실된 용맹"}), false);
    assert.equal(isSupporter({...char("x"), jobEngraving:"축복의 오라"}), true);
    assert.deepEqual(TRACER_SYNERGY, { type: "치피증", percent: 8 });
    const tracer = { ...char("T", "T", "트레이서"), synergy: "치적" };
    assert.ok(compositionScore(tracer, [char("L", "L", "창술사")], strict) < 0);
    assert.equal(compositionScore(tracer, [char("D", "D", "데빌헌터")], strict), 0);
    assert.ok(compositionScore(char("A","A","블레이드"),[],strict) > 0);
    assert.ok(compositionScore(char("A","A","워로드"),[char("B","B","블레이드")],strict) > 0);
});

test("both planner endpoints reject fabricated power and duplicate guest assignments", async () => {
    const state = { summary:{roster:[{name:"A", itemLevelNum:1699, combatPower:"0"}]}, prefsByChar:{A:{manualCombatPower:"5000"}} };
    const rows: Record<string,unknown[]> = {
        party_members:[{user_id:"A"}], raid_task_state:[{user_id:"A", state_json:JSON.stringify(state)}],
        characters:[{name:"G", data:{roster:[{name:"G",itemLevelNum:1699,combatPower:"6800"}]}}],
    };
    const db = {collection:(name:string) => ({find:()=>({toArray:async()=>rows[name]}),findOne:async()=>({})})} as unknown as Db;
    for (const temporary of [true,false]) {
        assert.equal((await checkPlannerSave(db, 1, "A", [structuredClone(group)], temporary))?.status,400);
        const guest = {...char("G"),isGuest:true,ownerName:"G"};
        assert.equal((await checkPlannerSave(db,1,"A",[{...group,slots:[guest,null,null,null]}],temporary))?.status,400);
        assert.equal(await checkPlannerSave(db,1,"A",[{...group,...hard,slots:[guest,null,null,null]}],temporary),null);
        assert.equal(await checkPlannerSave(db,1,"A",[{...structuredClone(group), ...hard}],temporary),null);
        assert.equal((await checkPlannerSave(db,1,"unknown",[],temporary))?.status,403);
    }
    assert.ok(validatePlanner([group], [], [{...group,id:"b",slots:[{...char("A"),isGuest:true},null,null,null]}]));
});
