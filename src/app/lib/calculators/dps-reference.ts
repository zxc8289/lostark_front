import { raidInformation, type DifficultyKey } from "@/server/data/raids";

export type RaidCategory = "카제로스" | "그림자" | "어비스 던전";
type DifficultyRows = Partial<Record<DifficultyKey, GateRow[]>>;

type GateRow = {
    gate: number;
    hp: number;
    range: [number, number]; // [강투 컷, 잔혈 컷]
};

// 8인 레이드: 잔혈 20% / 강투 15%
// 4인 레이드(세르카, 지평의 성당): 잔혈 40% / 강투 30%
export const RAID_DATA = {
    "카제로스": {
        "1막": {
            노말: [
                { gate: 1, hp: 1615, range: [270, 365] },
                { gate: 2, hp: 2132, range: [335, 450] },
            ],
            하드: [
                { gate: 1, hp: 2698, range: [450, 600] },
                { gate: 2, hp: 3985, range: [600, 800] },
            ],
        },
        "2막": {
            노말: [
                { gate: 1, hp: 2754, range: [450, 600] },
                { gate: 2, hp: 3994, range: [610, 810] },
            ],
            하드: [
                { gate: 1, hp: 5163, range: [900, 1200] },
                { gate: 2, hp: 8253, range: [1200, 1600] },
            ],
        },
        "3막": {
            노말: [
                { gate: 1, hp: 3687, range: [525, 700] },
                { gate: 2, hp: 3346, range: [460, 620] },
                { gate: 3, hp: 7319, range: [1000, 1360] },
            ],
            하드: [
                { gate: 1, hp: 5872, range: [846, 1125] },
                { gate: 2, hp: 5968, range: [873, 1170] },
                { gate: 3, hp: 12527, range: [1828, 2508] },
            ],
        },
        "4막": {
            노말: [
                { gate: 1, hp: 4750, range: [740, 990] },
                { gate: 2, hp: 5250, range: [950, 1270] },
            ],
            하드: [
                { gate: 1, hp: 9500, range: [1425, 1900] },
                { gate: 2, hp: 10500, range: [1575, 2250] },
            ],
        },
        종막: {
            노말: [
                { gate: 1, hp: 8041, range: [1190, 1590] },
                { gate: 2, hp: 7629, range: [1050, 1400] },
            ],
            하드: [
                { gate: 1, hp: 13719, range: [2030, 2706] },
                { gate: 2, hp: 19619, range: [3433, 4577] },
            ],
        },
    },
    그림자: {
        // 동료 노말은 '노말' 키를 사용한다. 관문별 최대 체력은 억 단위로 환산한다.
        세르카: winterRows("세르카", {
            노말: [97_768_815_902 / 1e8, 126_178_296_407 / 1e8],
            "동료 하드": [244_930_068_879 / 1e8, 316_094_242_005 / 1e8],
            "동료 마스터": [544_068_648_077 / 1e8, 702_149_374_217 / 1e8],
            하드: [652_255_861_101 / 1e8, 775_988_399_593 / 1e8],
            마스터: [1_485_235_640_443 / 1e8, 1_767_021_360_458 / 1e8],
            나메: [3_192_315_474_225 / 1e8, 3_797_965_595_082 / 1e8],
        }),
        벨가르딘: winterRows("벨가르딘", {
            노말: [136_359_676_373 / 1e8, 205_832_886_042 / 1e8],
            "동료 하드": [274_694_350_940 / 1e8, 388_681_542_749 / 1e8],
            "동료 마스터": [665_980_357_258 / 1e8, 921_407_246_860 / 1e8],
            하드: [1_796_602_325_518 / 1e8, 1_979_707_460_876 / 1e8],
            마스터: [4_195_221_574_955 / 1e8, 4_622_772_026_024 / 1e8],
            나메: [8_416_987_875_259 / 1e8, 9_274_840_091_708 / 1e8],
        }),
    },
    "어비스 던전": {
        "지평의 성당": winterRows("지평의 성당", {
            노말: [75_758_614_680 / 1e8, 84_739_735_748 / 1e8],
            "동료 하드": [191_430_476_045 / 1e8, 223_040_475_077 / 1e8],
            "동료 마스터": [437_618_708_153 / 1e8, 509_931_127_178 / 1e8],
            하드: [618_000_185_466 / 1e8, 608_534_156_675 / 1e8],
            마스터: [1_422_673_639_393 / 1e8, 1_434_490_511_863 / 1e8],
        }),
    },
} satisfies Record<RaidCategory, Record<string, DifficultyRows>>;

export function damageCuts(raid: string) {
    return raid === "세르카" || raid === "지평의 성당"
        ? { strongCut: 30, bleedCut: 40 }
        : { strongCut: 15, bleedCut: 20 };
}

function winterRows(raid: string, health: Partial<Record<DifficultyKey, number[]>> = {}): DifficultyRows {
    const { strongCut, bleedCut } = damageCuts(raid);
    const difficulties = raidInformation[raid].difficulty;
    const rows: DifficultyRows = {};
    for (const diff of Object.keys(difficulties) as DifficultyKey[]) {
        rows[diff] = difficulties[diff]?.gates.map(({ index: gate }) => {
            const hp = health[diff]?.[gate - 1] ?? 0;
            return { gate, hp, range: [hp * strongCut / 100, hp * bleedCut / 100] };
        });
    }
    return rows;
}

export function damageRows(category: RaidCategory, raid: string): DifficultyRows {
    const raids: Record<string, DifficultyRows> = RAID_DATA[category];
    return raids[raid] ?? {};
}

export function damageBasis(raid: string, row: GateRow) {
    return row.range[1] / (damageCuts(raid).bleedCut / 100);
}

// 미입력 관문은 내 피해량만 0으로 두고, 전체 지분의 분모에는 포함한다.
export function totalDamageShare(raid: string, rows: readonly GateRow[], damageByGate: Record<number, number>) {
    let totalDamage = 0;
    let totalBasis = 0;
    for (const row of rows) {
        const basis = damageBasis(raid, row);
        if (basis <= 0) return null;
        totalBasis += basis;
        totalDamage += Math.max(0, damageByGate[row.gate] ?? 0);
    }
    return totalBasis > 0 ? totalDamage / totalBasis * 100 : null;
}

// 입력과 계산은 억 단위를 유지하고, 출력만 조·억으로 나눈다.
export function formatDamage(value: number) {
    const rounded = Math.round(value * 100) / 100;
    const trillion = Math.floor(rounded / 10000);
    const rest = rounded % 10000;
    const units = rest.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) + "억";
    if (!trillion) return units;
    return trillion + "조" + (rest ? " " + units : "");
}
