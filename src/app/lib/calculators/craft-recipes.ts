export type CraftRecipe = {
    id: string;
    name: string;
    outputItem: string;
    bound: boolean;
    outputCount: number;
    activity: number;
    baseCraftGold: number;
    materials: { name: string; quantity: number }[];
};

const FUSION = "루멘테르 융화 재료";
const FARM_SUFFIX = " (귀속)";
export const FARM_FUSION = FUSION + FARM_SUFFIX;
export const CRYSTAL = "생명의 결정";
export const FARM_CRYSTAL = "생명의 결정(귀속)";

const RECIPES: Record<string, { cost: number; fee: number }> = {
    [FUSION]: { cost: 120, fee: 520 },
    "장신구 마력핵": { cost: 300, fee: 600 },
    "보구 마력핵": { cost: 900, fee: 1800 },
};

export const CRAFT_OUTPUTS = Object.keys(RECIPES);
export const CRAFT_MARKET_ITEMS = [...CRAFT_OUTPUTS, CRYSTAL].map(name => ({name}));
export const CRAFT_NAMES = [...CRAFT_OUTPUTS, ...CRAFT_OUTPUTS.map(name => name + FARM_SUFFIX)];

export const DEFAULT_SETTINGS = {
    saleFeeRate: "5",
    craftDiscountRate: "0",
    activityDiscountRate: "0",
    timeDiscountRate: "0",
    greatSuccessRate: "5",
    greatSuccessBonus: "0",
    availableActivity: "10000",
};

export type CraftSettings = typeof DEFAULT_SETTINGS;

export function normalizeSettings(value: unknown): CraftSettings {
    const source = value as Partial<CraftSettings> | null;
    const result = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(result) as (keyof CraftSettings)[]) {
        const raw = source?.[key];
        if (raw != null && Number.isFinite(Number(raw)) && Number(raw) >= 0) result[key] = String(raw);
    }
    return result;
}

export function winterRecipe(input: Record<string, string>, name = FUSION): CraftRecipe {
    const bound = name.endsWith(FARM_SUFFIX);
    const outputItem = bound ? name.slice(0, -FARM_SUFFIX.length) : name;
    const base = RECIPES[outputItem];
    const amount = (key: string, fallback: number) => {
        const value = Number(input[name + key] ?? fallback);
        return Number.isSafeInteger(value) && value > 0 ? value : 0;
    };
    return {
        id: name, name, bound, outputItem,
        outputCount: amount("output", 10),
        activity: amount("activity", 360),
        baseCraftGold: amount("fee", base.fee),
        materials: [{ name: bound ? FARM_CRYSTAL : CRYSTAL, quantity: amount("cost", base.cost) }],
    };
}

const percent = (value: string) => Math.min(100, Math.max(0, Number(value) || 0));
// Apply the discount before dropping fractional gold, activity points or seconds.
const reduced = (base: number, rate: string) =>
    Math.floor(base * (10000 - Math.round(percent(rate) * 100)) / 10000);

export function craftEffects(settings: CraftSettings) {
    const success = percent(settings.greatSuccessRate) * (100 + percent(settings.greatSuccessBonus)) / 100;
    return {
        successRate: Math.min(100, success),
        seconds: reduced(75 * 60, settings.timeDiscountRate),
    };
}

export function calculateCraft(recipe: CraftRecipe, prices: Record<string, string>, settings: CraftSettings, extra = 0) {
    const { seconds, successRate } = craftEffects(settings);
    const unitPrice = Number(prices[recipe.outputItem]) || 0;
    const material = recipe.materials[0];
    const crystalPrice = Number(prices[material.name]) || 0;
    const materialCost = extra + crystalPrice * material.quantity;
    const craftGold = reduced(recipe.baseCraftGold, settings.craftDiscountRate);
    const activity = reduced(recipe.activity, settings.activityDiscountRate);
    const craftCost = materialCost + craftGold;
    const expectedOutputCount = recipe.outputCount * (1 + successRate / 100);
    const grossValue = unitPrice * expectedOutputCount;
    const directProfit = grossValue - craftCost;
    const saleProfit = recipe.bound ? null : grossValue * (1 - percent(settings.saleFeeRate) / 100) - craftCost;
    const profit = saleProfit ?? directProfit;
    const canCalculate = unitPrice > 0 && (recipe.bound || crystalPrice > 0)
        && recipe.outputCount > 0 && material.quantity > 0 && recipe.baseCraftGold > 0 && activity > 0 && seconds > 0;
    const batches = activity > 0 ? Math.floor((Number(settings.availableActivity) || 0) / activity) : 0;
    return {
        recipe, canCalculate, materialCost, craftGold, craftCost, activity, expectedOutputCount,
        directProfit, saleProfit, batches, batchProfit: batches * profit,
        hourlyProfit: seconds > 0 ? profit * 3600 / seconds : 0,
        costRate: craftCost > 0 ? profit / craftCost * 100 : 0,
        activityProfit: activity > 0 ? profit / activity : 0,
    };
}
