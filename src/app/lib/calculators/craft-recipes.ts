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


export const CRAFT_OUTPUTS = ["루멘테르 융화 재료", "장신구 마력핵", "보구 마력핵"];
export const CRAFT_MARKET_ITEMS = [...CRAFT_OUTPUTS, "생명의 결정"].map(name => ({name}));
// Enter the recipe shown in the stronghold. No old quantities are carried over.
export function winterRecipe(input: Record<string, string>, name = CRAFT_OUTPUTS[0]): CraftRecipe {
    const amount = (key: string) => Math.max(0, Number(input[name + key]) || 0);
    return {
        id: name, name, group: name, source: "영지",
        outputItem: name, outputCount: amount("output"),
        activity: amount("activity"), baseCraftGold: amount("fee"),
        materials: [{ name: "생명의 결정", quantity: amount("cost") }],
    };
}
