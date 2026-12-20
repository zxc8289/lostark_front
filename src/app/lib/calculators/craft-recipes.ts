export type CraftRecipe = {
    id: string;
    name: string;
    outputItem: string;
    group: string;
    source: string;
    outputCount: number;
    activity: number;
    baseCraftGold: number;
    materials: { name: string; quantity: number }[];
};

const SOURCE_MATERIALS = {
    벌목: { common: "목재", uncommon: "부드러운 목재", oreha: "튼튼한 목재", abydos: "아비도스 목재" },
    고고학: { common: "고대 유물", uncommon: "희귀한 유물", oreha: "오레하 유물", abydos: "아비도스 유물" },
    채광: { common: "철광석", uncommon: "묵직한 철광석", oreha: "단단한 철광석", abydos: "아비도스 철광석" },
    식물채집: { common: "들꽃", uncommon: "수줍은 들꽃", oreha: "화사한 들꽃", abydos: "아비도스 들꽃" },
    낚시: { common: "생선", uncommon: "붉은 살 생선", oreha: "오레하 태양 잉어", abydos: "아비도스 태양 잉어" },
    수렵: { common: "두툼한 생고기", uncommon: "다듬은 생고기", oreha: "오레하 두툼한 생고기", abydos: "아비도스 두툼한 생고기" },
};

type LegacyCraftSource = keyof typeof SOURCE_MATERIALS;
const SOURCES = Object.keys(SOURCE_MATERIALS) as LegacyCraftSource[];

function makeRecipe(
    group: CraftRecipe["group"],
    source: LegacyCraftSource,
    config: {
        outputItem: string;
        outputCount: number;
        activity: number;
        baseCraftGold: number;
        common: number;
        uncommon: number;
        special: number;
        specialKind: "oreha" | "abydos";
    }
): CraftRecipe {
    const materials = SOURCE_MATERIALS[source];

    return {
        id: `${group}-${source}`,
        name: `${config.outputItem}(${source})`,
        outputItem: config.outputItem,
        group,
        source,
        outputCount: config.outputCount,
        activity: config.activity,
        baseCraftGold: config.baseCraftGold,
        materials: [
            { name: materials.common, quantity: config.common },
            { name: materials.uncommon, quantity: config.uncommon },
            { name: materials[config.specialKind], quantity: config.special },
        ],
    };
}

export const CRAFT_RECIPES: CraftRecipe[] = [
    ...SOURCES.map((source) =>
        makeRecipe("상급 아비도스", source, {
            outputItem: "상급 아비도스 융화 재료",
            outputCount: 10,
            activity: 360,
            baseCraftGold: 520,
            common: 112,
            uncommon: 59,
            special: 43,
            specialKind: "abydos",
        })
    ),
    ...SOURCES.map((source) =>
        makeRecipe("아비도스", source, {
            outputItem: "아비도스 융화 재료",
            outputCount: 10,
            activity: 288,
            baseCraftGold: 400,
            common: 86,
            uncommon: 45,
            special: 33,
            specialKind: "abydos",
        })
    ),
    ...SOURCES.map((source) =>
        makeRecipe("최상급 오레하", source, {
            outputItem: "최상급 오레하 융화 재료",
            outputCount: 15,
            activity: 360,
            baseCraftGold: 300,
            common: 142,
            uncommon: 69,
            special: 52,
            specialKind: "oreha",
        })
    ),
];

export const CRAFT_MARKET_ITEMS = [
    ...Array.from(new Set(CRAFT_RECIPES.map((recipe) => recipe.outputItem)),
        (name) => ({ name, categoryCode: 50000 })),
    ...Array.from(new Set(CRAFT_RECIPES.flatMap((recipe) => recipe.materials.map((material) => material.name))),
        (name) => ({ name, categoryCode: 90000 })),
];
