import { parseCP, type PlannerCharacter } from "./planner";

export type AutoOptions = { sort: "synergy" | "cp"; flexible: boolean };

const supportClasses: Record<string, string> = {
    "바드": "진실된 용맹", "홀리나이트": "심판자", "도화가": "회귀", "발키리": "빛의 기사",
};

export function isSupporter(char: Pick<PlannerCharacter, "className" | "jobEngraving" | "styleName">) {
    const attack = supportClasses[char.className ?? ""];
    const style = (char.styleName || char.jobEngraving || "").replace(/\s/g, "");
    if (attack && style.includes(attack.replace(/\s/g, ""))) return false;
    return !!attack || ["절실한구원", "축복의오라", "만개", "해방자"].some(s => style.includes(s));
}

export const TRACER_SYNERGY = { type: "치피증", percent: 8 } as const;

const POSITIONAL_TYPES: Record<string, "BACK_HEAD" | "HIT_MASTER" | "QUASI"> = {
    "디스트로이어(분노의 망치)": "BACK_HEAD", "디스트로이어(중력 수련)": "BACK_HEAD", "슬레이어(포식자)": "BACK_HEAD", "슬레이어(처단자)": "BACK_HEAD",
    "워로드(고독한 기사)": "BACK_HEAD", "홀리나이트(심판자)": "BACK_HEAD", "배틀마스터(초심)": "BACK_HEAD", "브레이커(수라의 길)": "BACK_HEAD",
    "스트라이커(오의난무)": "BACK_HEAD", "스트라이커(일격필살)": "BACK_HEAD", "인파이터(극의: 체술)": "BACK_HEAD", "인파이터(충격 단련)": "BACK_HEAD",
    "창술사(절정)": "BACK_HEAD", "창술사(절제)": "BACK_HEAD", "데빌헌터(전술 탄환)": "BACK_HEAD", "리퍼(갈증)": "BACK_HEAD",
    "리퍼(달의 소리)": "BACK_HEAD", "블레이드(잔재된 기운)": "BACK_HEAD", "블레이드(버스트)": "BACK_HEAD", "가디언나이트(드레드 로어)": "BACK_HEAD",

    "버서커(광기)": "QUASI", "버서커(광전사의 비기)": "QUASI", "워로드(전투 태세)": "QUASI", "배틀마스터(오의 강화)": "QUASI",
    "데빌헌터(핸드거너)": "QUASI", "데모닉(완벽한 억제)": "QUASI",

    "발키리(빛의 기사)": "HIT_MASTER", "기공사(세맥타통)": "HIT_MASTER", "기공사(연천지체)": "HIT_MASTER", "브레이커(권왕파천무)": "HIT_MASTER",
    "건슬링어(사냥의 시간)": "HIT_MASTER", "건슬링어(피스메이커)": "HIT_MASTER", "블래스터(포격 강화)": "HIT_MASTER", "블래스터(화력 강화)": "HIT_MASTER",
    "스카우터(진화의 유산)": "HIT_MASTER", "스카우터(아르데타인의 기술)": "HIT_MASTER", "호크아이(두 번째 동료)": "HIT_MASTER", "호크아이(죽음의 습격)": "HIT_MASTER",
    "바드(진실된 용맹)": "HIT_MASTER", "서머너(상급 소환사)": "HIT_MASTER", "서머너(넘치는 교감)": "HIT_MASTER", "소서리스(점화)": "HIT_MASTER",
    "소서리스(환류)": "HIT_MASTER", "아르카나(황제의 칙령)": "HIT_MASTER", "아르카나(황후의 은총)": "HIT_MASTER", "데모닉(멈출 수 없는 충동)": "HIT_MASTER",
    "소울이터(그믐의 경계)": "HIT_MASTER", "소울이터(만월의 집행자)": "HIT_MASTER", "기상술사(질풍노도)": "HIT_MASTER", "기상술사(이슬비)": "HIT_MASTER",
    "도화가(회귀)": "HIT_MASTER", "환수사(환수 각성)": "HIT_MASTER", "환수사(야성)": "HIT_MASTER", "가디언나이트(업화의 계승자)": "HIT_MASTER",
};

export const SYNERGY_MAP: Record<string, string[]> = {
    "디스트로이어": ["방깎", "무력화"],
    "버서커": ["피증"],
    "워로드": ["백헤드 피증", "받피감", "공깎"],
    "워로드(고독한 기사)": ["백헤드 피증", "받피감", "공깎"],
    "워로드(전투 태세)": ["방깎", "백헤드 피증", "받피감", "공깎"],
    "홀리나이트(심판자)": ["치피증"],
    "슬레이어": ["피증"],
    "발키리(빛의 기사)": ["치피증"],
    "기공사": ["공증", "받피감", "공깎"],
    "배틀마스터": ["치적", "공이속"],
    "인파이터": ["피증", "무력화"],
    "창술사": ["치피증"],
    "트레이서": [TRACER_SYNERGY.type],
    "브레이커": ["피증"],
    "스트라이커": ["치적", "공속"],
    "데빌헌터": ["치적"],
    "블래스터": ["방깎", "무력화"],
    "스카우터": ["공증"],
    "호크아이": ["피증", "공깎"],
    "호크아이(두 번째 동료)": ["피증", "이속", "공깎"],
    "호크아이(죽음의 습격)": ["피증", "공깎"],
    "건슬링어": ["치적"],
    "바드(진실된 용맹)": ["방깎", "공속", "공깎", "마회", "뎀감"],
    "서머너": ["방깎", "마회"],
    "소서리스": ["피증"],
    "아르카나": ["치적"],
    "데모닉": ["피증"],
    "리퍼": ["방깎"],
    "블레이드": ["백헤드 피증", "공이속", "공깎"],
    "소울이터": ["피증"],
    "기상술사": ["치적"],
    "기상술사(이슬비)": ["치적", "공깎"],
    "기상술사(질풍노도)": ["치적", "공이속"],
    "도화가(회귀)": ["방깎", "받피감", "공속", "마회"],
    "환수사": ["방깎"],
    "가디언나이트": ["피증"]
};

function synergies(c: PlannerCharacter) {
    const name = c.className ?? "";
    return SYNERGY_MAP[name + "(" + (c.styleName || c.jobEngraving) + ")"] ?? SYNERGY_MAP[name] ?? [];
}

function position(c: PlannerCharacter) {
    return POSITIONAL_TYPES[c.className + "(" + (c.styleName || c.jobEngraving) + ")"] ?? "HIT_MASTER";
}

// These are composition weights, not a damage forecast.
export function compositionScore(c: PlannerCharacter, party: PlannerCharacter[], options: AutoOptions) {
    const effects = new Set(party.flatMap(synergies));
    const incoming = synergies(c);
    const weight = options.sort === "synergy" ? 1 : 0.4;
    let score = 0;
    for (const effect of incoming) {
        if (effect !== "방깎" && effect !== "백헤드 피증" && effects.has(effect)) {
            score -= (effect === "치적" ? 9 / 10 : 1) * (options.sort === "synergy" ? 15000 : 5000);
        }
    }
    if (incoming.includes("백헤드 피증")) {
        score += 1000 * 5 / 4;
        score += party.filter(m => position(m) !== "HIT_MASTER").length * 3000 * 2 / 5;
        if (party.some(m => m.className !== c.className && synergies(m).includes("백헤드 피증"))) score += 20000;
    }
    if (effects.has("백헤드 피증")) {
        score += ({ BACK_HEAD: 5000, QUASI: 2000, HIT_MASTER: 0 })[position(c)] * 2 / 5;
    }
    return score * weight;
}

type Counts = { d: number; s: number };
function byOwner(chars: PlannerCharacter[]) {
    const counts = new Map<string, Counts>();
    for (const c of chars) {
        const count = counts.get(c.ownerId) ?? { d: 0, s: 0 };
        count[isSupporter(c) ? "s" : "d"]++;
        counts.set(c.ownerId, count);
    }
    return counts;
}

// Each owner can play at most one character per group, regardless of role.
function capacity(counts: Map<string, Counts>, groups: number) {
    let total = 0, d = 0, s = 0;
    for (const owner of counts.values()) {
        total += Math.min(groups, owner.d + owner.s);
        d += Math.min(groups, owner.d);
        s += Math.min(groups, owner.s);
    }
    return { total, d, s };
}

function seats(counts: Map<string, Counts>, groups: number, size: number, d: number, s: number, flexible: boolean) {
    const available = capacity(counts, groups);
    const maxD = Math.min(flexible ? size : d, available.d);
    const maxS = Math.min(flexible ? size : s, available.s);
    const total = Math.min(available.total, size, maxD + maxS);
    const supports = Math.max(total - maxD, Math.min(total, maxS, s));
    return { total, d: total - supports, s: supports };
}

// Keep owners that must appear in every remaining group, and reserve scarce roles.
function feasible(counts: Map<string, Counts>, used: Set<string>, required: Set<string>, d: number, s: number) {
    let available = 0, dealers = 0, supports = 0, must = 0, mustD = 0, mustS = 0;
    for (const [id, c] of counts) {
        if (used.has(id)) continue;
        available++;
        if (c.d) dealers++;
        if (c.s) supports++;
        if (required.has(id)) {
            must++;
            if (!c.d) mustS++;
            if (!c.s) mustD++;
        }
    }
    return must <= d + s && mustD <= d && mustS <= s && available >= d + s && dealers >= d && supports >= s;
}

function fill<T extends PlannerCharacter>(slots: (T | null)[], pool: T[], quota: Counts, required: Set<string>, options: AutoOptions) {
    const counts = byOwner(pool);
    const used = new Set<string>();
    const powered = pool.filter(c => parseCP(c.combatPower));
    const average = powered.reduce((sum, c) => sum + parseCP(c.combatPower), 0) / (powered.length || 1);
    // Prefer a free fourth seat, but count supports already in any seat of the subgroup.
    const supportSeats = new Set<number>();
    const dealerSeats: number[] = [];
    for (let start = 0; start < slots.length; start += 4) {
        const team = slots.slice(start, start + 4);
        const empty = team.flatMap((c, i) => c ? [] : [start + i]);
        if (empty.length && !team.some(c => c && isSupporter(c))) supportSeats.add(empty.pop()!);
        dealerSeats.push(...empty);
    }
    const order = [...dealerSeats, ...supportSeats];
    for (const index of order) {
        if (!quota.d && !quota.s) break;
        const support = supportSeats.has(index) ? quota.s > 0 : quota.d === 0;
        if (support && !supportSeats.has(index) && quota.s <= supportSeats.size) continue;
        if (supportSeats.has(index)) supportSeats.delete(index);
        const start = index - index % 4;
        const party = slots.slice(start, start + 4).filter((c): c is T => !!c);
        const remaining = slots.filter(c => !c).length;
        const target = (average * slots.length - slots.reduce((sum, c) => sum + parseCP(c?.combatPower), 0)) / remaining;
        const ranked = pool.filter(c => !used.has(c.ownerId) && isSupporter(c) === support).map(c => {
            const cp = parseCP(c.combatPower);
            const score = cp && target > 0
                ? 10000 - Math.abs(cp - target) / target * (options.sort === "cp" ? 30000 : 10000)
                : cp ? -cp : c.itemLevelNum ?? 0;
            const duplicate = c.className && party.some(m => m.className === c.className && isSupporter(m) === support);
            return { c, score: score + compositionScore(c, party, options), duplicate: !!duplicate };
        }).sort((a,b) => Number(a.duplicate) - Number(b.duplicate) || b.score - a.score);
        const role = support ? "s" : "d";
        quota[role]--;
        for (const { c } of ranked) {
            used.add(c.ownerId);
            if (feasible(counts, used, required, quota.d, quota.s)) {
                slots[index] = c;
                break;
            }
            used.delete(c.ownerId);
        }
    }
    return slots;
}

export function fillGroup<T extends PlannerCharacter>(existing: (T | null)[], candidates: T[], options: AutoOptions, limit = existing.length) {
    const pool = candidates.filter(c => !existing.some(m => m && (m.ownerId === c.ownerId || m.name === c.name)));
    const empty = existing.filter(c => !c).length;
    let supports = 0;
    for (let i = 0; i < existing.length; i += 4) {
        const team = existing.slice(i, i + 4);
        if (team.includes(null) && !team.some(c => c && isSupporter(c))) supports++;
    }
    const quota = seats(byOwner(pool), 1, Math.min(empty, limit), empty - supports, supports, options.flexible);
    return fill([...existing], pool, quota, new Set(), options);
}

// Choose the largest feasible attendance first. Only then optimize the order and synergies.
export function buildParties<T extends PlannerCharacter>(candidates: T[], size: number, minimum: number, options: AutoOptions) {
    const min = Math.max(1, Math.min(size, Math.floor(minimum) || 1));
    const counts = byOwner(candidates);
    let groups = 0;
    let best = { total: 0, d: 0, s: 0 };
    if (counts.size < min) return [];
    for (let n = 1; n * min <= candidates.length; n++) {
        const seatsOpen = n * size;
        const plan = seats(counts, n, seatsOpen, seatsOpen * 3 / 4, seatsOpen / 4, options.flexible);
        if (plan.total < n * min) break;
        if (plan.total > best.total || (plan.total === best.total && plan.s > best.s && best.d > groups * size * 3 / 4)) {
            groups = n;
            best = plan;
        }
        if (plan.total === candidates.length) break;
    }
    if (!groups) return [];

    // Reserve supports from owners with spare capacity before using a dual-role owner's last seat.
    let pool: T[] = [];
    const chosen = new Map<string, number>();
    const take = (c: T) => {
        pool.push(c);
        chosen.set(c.ownerId, (chosen.get(c.ownerId) ?? 0) + 1);
    };
    const supports = candidates.filter(isSupporter);
    for (const reserve of [true, false]) {
        for (const c of supports) {
            if (pool.length === best.s) break;
            const limit = groups - (reserve ? counts.get(c.ownerId)!.d : 0);
            if (!pool.includes(c) && (chosen.get(c.ownerId) ?? 0) < limit) take(c);
        }
    }
    for (const c of candidates) {
        if (pool.length === best.total) break;
        if (!isSupporter(c) && (chosen.get(c.ownerId) ?? 0) < groups) take(c);
    }
    const result: (T | null)[][] = [];
    for (let n = groups; n > 0; n--) {
        const required = new Set([...byOwner(pool)].filter(([, c]) => c.d + c.s === n).map(([id]) => id));
        const total = Math.ceil(pool.length / n);
        const s = Math.ceil(pool.filter(isSupporter).length / n);
        const slots = fill<T>(Array(size).fill(null), pool, { d: total - s, s }, required, options);
        result.push(slots);
        pool = pool.filter(c => !slots.includes(c));
    }
    return result;
}

// Reserve only the seats needed to make each group viable before distributing spare characters.
function reserveTaskParties<T extends PlannerCharacter>(registered: T[], spares: T[], size: number, minimum: number, options: AutoOptions) {
    const min = Math.max(1, Math.min(size, Math.floor(minimum) || 1));
    const groups = buildParties(registered, size, min, options);
    if (!spares.length) return groups;

    const used = new Set(groups.flat().map(c => c?.name));
    let pending = registered.filter(c => !used.has(c.name));
    while (pending.length) {
        const slots = fillGroup<T>(Array(size).fill(null), pending, options);
        const count = slots.filter(Boolean).length;
        if (!count) break;
        const filled = count >= min ? slots
            : fillGroup(slots, spares.filter(c => !used.has(c.name)), options, min - count);
        if (filled.filter(Boolean).length < min) break;
        groups.push(filled);
        for (const c of filled) if (c) used.add(c.name);
        pending = pending.filter(c => !used.has(c.name));
    }
    return groups;
}

type TaskBucket<T> = { raidName: string; registered: T[]; spares: T[]; size: number };

// Difficulties of the same raid share a pool. A character can still play other raids.
export function buildTaskBatches<T extends PlannerCharacter>(buckets: TaskBucket<T>[], minimum: number, options: AutoOptions) {
    const usedByRaid = new Map<string, Set<string>>();
    const batches = buckets.map(({ raidName, registered, spares, size }) => {
        const used = usedByRaid.get(raidName) ?? new Set<string>();
        usedByRaid.set(raidName, used);
        const available = spares.filter(c => !used.has(c.name));
        const groups = reserveTaskParties(registered, available, size, minimum, options);
        for (const slots of groups) for (const c of slots) if (c) used.add(c.name);
        return { groups, available, used };
    });

    // Give groups with fewer eligible candidates first choice of the remaining seats.
    for (const { groups, available, used } of [...batches].sort((a, b) => a.available.length - b.available.length)) {
        for (const [index, slots] of groups.entries()) {
            if (!slots.includes(null)) continue;
            const remaining = available.filter(c => !used.has(c.name));
            if (!remaining.length) break;
            const filled = fillGroup(slots, remaining, options);
            groups[index] = filled;
            for (const c of filled) if (c) used.add(c.name);
        }
    }
    return batches.map(({ groups }) => groups);
}

export function buildTaskParties<T extends PlannerCharacter>(registered: T[], spares: T[], size: number, minimum: number, options: AutoOptions) {
    return buildTaskBatches([{ raidName: "", registered, spares, size }], minimum, options)[0];
}
