import test from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { checkPlannerSave } from "../src/server/planner-save";
import {
    availabilityRow, availableSlots, changePlan, conflicts, dateLabel, eventKey, halfHour, owners, recommendations, replyFor, setAvailabilityRange,
    calendarDay, calendarMidnight, calendarSlot, scheduleEntries, scheduleMembers, startSlot, times, weekSlots, weekStart, when, type Entry,
} from "../src/app/lib/tasks/party-schedule";

const week = Date.parse("2026-12-23T06:00:00+09:00");
const nextWeek = week + weekSlots * halfHour;
const player = (ownerId: string) => ({ ownerId, name: ownerId, itemLevelNum: 1800, combatPower: "10000" });
function raid(id: string, slot: number, ...users: string[]): Entry {
    return { mode: "planner", group: {
        id, groupName: id, raidName: "세르카", difficulty: "하드", ...when(slot),
        maxMembers: 4, slots: [...users.map(player), ...Array(4 - users.length).fill(null)],
    }};
}

test("수요일 6시 경계와 새벽 시간은 KST 기준으로 왕복한다", () => {
    assert.equal(weekStart(week), week);
    assert.equal(weekStart(nextWeek - 1), week);
    assert.equal(dateLabel(week), "12/23");
    assert.deepEqual(when(335), { scheduleDay: "수", scheduleTime: "05:30" });
    assert.deepEqual(when(36), { scheduleDay: "목", scheduleTime: "00:00" });
    for (let i = 0; i < weekSlots; i++) assert.equal(startSlot(when(i)), i);
    assert.equal(startSlot({ scheduleDay: "수" }), -1);
});

test("다른 캐릭터와 자율편성도 유저 단위로 중복을 검사하고 용병은 제외한다", () => {
    const a = raid("1", 0, "A", "A", "B");
    a.group.slots[2].isGuest = true;
    const b = raid("1", 1, "A");
    b.mode = "temp_planner";
    b.group.slots[0].name = "부캐";
    assert.deepEqual(owners(a.group), ["A"]);
    assert.deepEqual(conflicts(a, [a, b, raid("2", 2, "A"), raid("3", 0, "B")]), [b]);
    assert.deepEqual(conflicts(a, [raid("4", 335, "A")]).length, 1);
    assert.equal(conflicts(a, [raid("4", 334, "A")]).length, 0);
});

test("만료 그룹과 고정되지 않은 초기화 대상만 제외하고 원본을 유지한다", () => {
    const a = raid("a", 0, "A", "B").group;
    a.slots[0].isSlotPinned = true;
    const entries = scheduleEntries({ planner: [], temp_planner: [
        { ...a, isPinned: true, resetAt: week }, { ...a, id: "b", expiresAt: week },
    ] }, week);
    assert.equal(entries.length, 1);
    assert.deepEqual(owners(entries[0].group), ["A"]);
    assert.deepEqual(owners(a), ["A", "B"]);
});

test("이번 주 전체 해제와 미입력을 구분하고 다음 주 반복 일정을 복원한다", () => {
    const plan = changePlan({ regular: [1, 2] }, week, { kind: "availability", scope: "week", slots: [] });
    assert.deepEqual(availableSlots(plan, week), []);
    assert.equal(availableSlots(undefined, week), undefined);
    assert.deepEqual(availableSlots(plan, nextWeek), [1, 2]);
    const restored = changePlan(plan, week, { kind: "availability", scope: "week", slots: null });
    assert.deepEqual(availableSlots(restored, week), [1, 2]);
});

test("표시 날짜가 자정에 바뀌어도 저장된 수요일 06시 기준 슬롯은 유지한다", () => {
    for (let slot = 0; slot < weekSlots; slot++) {
        const day = calendarDay(slot);
        const row = times.indexOf(when(slot).scheduleTime);
        assert.equal(calendarSlot(day % 7, row), slot);
        assert.equal(calendarMidnight(week, day) + row * halfHour, week + slot * halfHour);
    }
    assert.equal(calendarDay(-1), -1);
    assert.equal(calendarDay(35), 0);
    assert.equal(calendarDay(36), 1);
    assert.equal(calendarDay(324), 7);
    assert.equal(dateLabel(calendarMidnight(week, 7)), "12/30");
    assert.equal(weekStart(calendarMidnight(week, 7)), week);
    assert.equal(weekStart(nextWeek), nextWeek);
});

test("가능 시간은 00:00부터 23:30까지 표시하며 자정 종료는 24:00으로 처리한다", () => {
    for (let row = 0; row < 48; row++) {
        const time = times[row];
        assert.equal(availabilityRow(time), row);
        assert.equal(availabilityRow(time.replace(":", "")), row);
        assert.equal(availabilityRow(time, true), row || 48);
    }
    assert.equal(availabilityRow("20"), 40);
    assert.equal(availabilityRow("930"), 19);
    assert.equal(availabilityRow("24:00", true), 48);
    for (const bad of ["", "99", "24:00", "24:30", "20:15", "7:3", "-1"]) assert.equal(availabilityRow(bad), -1);
});

test("여러 요일의 자정 너머 시간 추가와 일부 빼기는 다른 선택을 보존한다", () => {
    const before = new Set([5, 35]);
    const slots = setAvailabilityRange(before, [0,6], availabilityRow("2330"), availabilityRow("1:00", true), true);
    assert.deepEqual([...slots], [5,35,36,37,323,324,325]);
    assert.deepEqual([...setAvailabilityRange(slots, [1], 0, 2, false)], [5,35,323,324,325]);
    assert.deepEqual([...before], [5,35]);
    assert.deepEqual([...setAvailabilityRange(new Set(), [6], 47, 48, true)], [323]);
    assert.deepEqual([...setAvailabilityRange(new Set(), [0], 11, 13, true)], [335,0]);
    const fullWeek = setAvailabilityRange(new Set(), [0,1,2,3,4,5,6], 0, 48, true);
    assert.equal(fullWeek.size, weekSlots);
    assert.ok([...fullWeek].every(n => n >= 0 && n < weekSlots));
});

test("화요일 밤과 수요일 새벽은 같은 주로 추천하되 수요일 06시를 넘기지 않는다", () => {
    const a = raid("a", 10, "A");
    const slots = setAvailabilityRange(new Set(), [6], 47, 2, true);
    const plans = { A: { regular: [...slots, 335, 0] } };
    const result = recommendations(a, [a], plans, week + 323 * halfHour);
    assert.deepEqual(result, [{ slot: 323, count: 1 }]);
    assert.deepEqual(when(result[0].slot), { scheduleDay: "화", scheduleTime: "23:30" });
    assert.equal(calendarDay(result[0].slot + 1), 7);
});

test("추천은 배정된 유저의 전체 소요 시간과 기존 일정, 현재 시각을 반영한다", () => {
    const a = raid("1", 0, "A", "B", "C");
    a.group.scheduleDuration = 90;
    const plans = {
        A: { regular: [0,1,2,3,4,5,6,7,8,10,11,12] },
        B: { regular: [0,1,2,3,4,5,6,7,8,10,11] },
        D: { regular: [10,11,12] },
    };
    assert.deepEqual(recommendations(a, [a, raid("2", 3, "C")], plans, week + 1),
        [{ slot: 5, count: 2 }, { slot: 10, count: 1 }]);
    assert.deepEqual(recommendations(a, [a], plans, nextWeek - halfHour), []);
});

test("참석 응답은 해당 주와 일정에만 적용된다", () => {
    const a = raid("1", 0, "A");
    const plan = changePlan({}, week, { kind: "attendance", mode: a.mode, id: "1", expected: eventKey(a), answer: "참석" });
    assert.equal(replyFor(plan, week, a), "참석");
    assert.equal(replyFor(plan, nextWeek, a), "미정");
    assert.equal(replyFor(plan, week, raid("1", 2, "A")), "미정");
    a.group.scheduleVersion = 100;
    assert.equal(replyFor(plan, week, a), "미정");
});

test("시간이 안 맞는 파티원도 편성을 유지하고 불참, 불가, 미입력을 구분한다", () => {
    const entry = raid("1", 332, "A", "B", "C", "D");
    entry.group.slots[0].ownerName = "닉네임";
    const plans = {
        A: { regular: [332, 333], override: { week, slots: [332] } },
        B: { regular: [], replies: [{ week, key: eventKey(entry), answer: "불참" as const }] },
        D: { regular: [], replies: [{ week, key: eventKey(entry), answer: "참석" as const }] },
    };
    assert.deepEqual(scheduleMembers(entry, [entry], plans, week), [
        { id: "A", name: "닉네임", status: "불가" },
        { id: "B", name: "B", status: "불참" },
        { id: "C", name: "C", status: "미입력" },
        { id: "D", name: "D", status: "참석" },
    ]);
    assert.equal(calendarDay(startSlot(entry.group)), 7);
    assert.deepEqual(owners(entry.group), ["A", "B", "C", "D"]);
    assert.equal(scheduleMembers(entry, [entry], plans, nextWeek)[0].status, "가능");
});

test("다른 편성과 시간이 겹치는 멤버만 표시하고 해당 일정에 불참하면 중복을 해제한다", () => {
    const entry = raid("1", 10, "A", "B", "A", "C");
    entry.group.slots[3].isGuest = true;
    const other = raid("2", 11, "A", "C");
    other.mode = "temp_planner";
    const entries = [entry, other];
    const plans = { A: { regular: [10,11] }, B: { regular: [10,11] } };
    assert.deepEqual(scheduleMembers(entry, entries, plans, week).map(m => m.status), ["일정 중복", "가능"]);
    const A = changePlan(plans.A, week, { kind: "attendance", mode: other.mode, id: "2", expected: eventKey(other), answer: "불참" });
    assert.equal(scheduleMembers(entry, entries, { ...plans, A }, week)[0].status, "가능");
    assert.equal(scheduleMembers(other, entries, { ...plans, A }, week)[0].status, "불참");
});

test("이전 편성 화면에서 저장해도 변경한 스케줄을 덮어쓰지 않는다", async () => {
    const original = raid("1", 0).group;
    for (const temporary of [true, false]) {
        const key = temporary ? "temp_planner_data" : "planner_data";
        const db = { collection: () => ({
            find: () => ({ toArray: async () => [{user_id: "A"}] }),
            findOne: async () => ({ [key]: [{ ...original, scheduleVersion: 1 }] }),
        }) } as unknown as Db;
        assert.equal((await checkPlannerSave(db, 1, "A", [original], temporary))?.status, 409);
    }
});
