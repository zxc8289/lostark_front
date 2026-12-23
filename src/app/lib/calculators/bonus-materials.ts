import type { DifficultyKey } from "@/server/data/raids";

export const BONUS_MATERIALS = [
    "생명의 파괴석", "생명의 수호석", "루멘테르 융화 재료", "위대한 불씨", "위대한 바늘",
    "장신구 마력핵", "보구 마력핵", "장신구 마력 제어기", "보구 마력 제어기",
];

export const MATERIAL_ICONS: Record<string, string> = {
    "탈것 : 고통의 마녀 빗자루": "/icons/materials/pain-witch-broom.png",
    "클리어 메달": "/icons/materials/clear-medal.png",
    "생명의 파괴석": "/icons/materials/life-destruction-stone.png",
    "생명의 수호석": "/icons/materials/life-guardian-stone.png",
    "루멘테르 융화 재료": "/icons/materials/lumenter-fusion-material.png",
    "위대한 불씨": "/icons/materials/great-ember.png",
    "위대한 바늘": "/icons/materials/great-needle.png",
    "장신구 마력핵": "/icons/materials/accessory-magic-core.png",
    "보구 마력핵": "/icons/materials/relic-magic-core.png",
    "고대 무기 조율석": "/icons/materials/ancient-weapon-tuning-stone.png",
    "고대 방어구 조율석": "/icons/materials/ancient-armor-tuning-stone.png",
    "고대 보구 조율석": "/icons/materials/ancient-relic-tuning-stone.png",
    "고대 장신구 조율석": "/icons/materials/ancient-accessory-tuning-stone.png",
};

type Amounts = Record<string, number>;
type GateMaterials = { clear: Amounts; bonus: Amounts };
type GateTable = Record<1 | 2, GateMaterials>;

function gate(
    [destruction, guardian, medals]: [number, number, number],
    [extraDestruction, extraGuardian]: [number, number],
    stones: Amounts = {},
    clearOnly: Amounts = {},
): GateMaterials {
    return {
        clear: {
            "생명의 파괴석": destruction, "생명의 수호석": guardian, "클리어 메달": medals,
            ...stones, ...clearOnly,
        },
        bonus: { "생명의 파괴석": extraDestruction, "생명의 수호석": extraGuardian, ...stones },
    };
}

// 게임 내 관문 정보에서 클리어·더보기 수량이 모두 같은 경우만 같은 표를 사용한다.
const normal = {
    1: gate([15, 45, 1300], [30, 90]),
    2: gate([25, 75, 2100], [40, 120]),
};
const hard = {
    1: gate([20, 60, 1300], [35, 105]),
    2: gate([30, 90, 2100], [50, 150]),
};
const master = {
    1: gate([35, 105, 1300], [60, 180]),
    2: gate([50, 150, 2100], [80, 240]),
};
const belgardeHard = {
    1: gate([35, 105, 1700], [60, 180]),
    2: gate([50, 150, 2700], [80, 240]),
};
const belgardeMaster = {
    1: gate([40, 120, 1700], [65, 195]),
    2: gate([60, 180, 2700], [90, 270], { "고대 무기 조율석": 1, "고대 방어구 조율석": 3 }),
};

const materials: Record<string, Partial<Record<DifficultyKey, GateTable>>> = {
    "지평의 성당": {
        노말: normal, "동료 하드": hard, "동료 마스터": master,
        하드: hard, 마스터: master,
    },
    세르카: {
        노말: normal, "동료 하드": hard, "동료 마스터": master,
        하드: hard, 마스터: master,
        나메: {
            1: gate([40, 120, 1300], [70, 210]),
            2: gate([60, 180, 2100], [90, 270],
                { "고대 보구 조율석": 2, "고대 장신구 조율석": 6 },
                { "탈것 : 고통의 마녀 빗자루": 1 }),
        },
    },
    벨가르딘: {
        노말: {
            1: gate([20, 60, 1700], [30, 90]),
            2: gate([30, 90, 2700], [50, 150]),
        },
        "동료 하드": belgardeHard, "동료 마스터": belgardeMaster,
        하드: belgardeHard, 마스터: belgardeMaster,
        나메: {
            1: gate([45, 135, 1700], [70, 210]),
            2: gate([70, 210, 2700], [110, 330], { "고대 무기 조율석": 2, "고대 방어구 조율석": 6 }),
        },
    },
};

export function raidMaterials(raid: string, diff: DifficultyKey, gate?: number): GateMaterials {
    const gates = materials[raid]?.[diff];
    const result: GateMaterials = { clear: {}, bonus: {} };
    if (!gates) return result;
    if (gate !== undefined) return gate === 1 || gate === 2 ? gates[gate] : result;

    for (const type of ["clear", "bonus"] as const) {
        const totals = result[type];
        for (const row of Object.values(gates)) {
            for (const [name, amount] of Object.entries(row[type])) {
                totals[name] = (totals[name] ?? 0) + amount;
            }
        }
    }
    return result;
}
