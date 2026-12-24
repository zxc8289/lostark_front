import test from "node:test";
import assert from "node:assert/strict";
import {
    CRAFT_NAMES, CRAFT_OUTPUTS, CRYSTAL, DEFAULT_SETTINGS, FARM_CRYSTAL, FARM_FUSION,
    calculateCraft, craftEffects, normalizeSettings, winterRecipe,
} from "../src/app/lib/calculators/craft-recipes";

const settings = normalizeSettings({
    timeDiscountRate: "11", activityDiscountRate: "6.5", craftDiscountRate: "14",
    greatSuccessRate: "5", greatSuccessBonus: "7",
});
const prices = { [CRAFT_OUTPUTS[0]]: "185", [CRYSTAL]: "8.85" };

test("stronghold costs and duration match all six workshop screens", () => {
    const rows = CRAFT_NAMES.map(name => calculateCraft(winterRecipe({}, name), prices, settings));
    assert.deepEqual(rows.map(r => r.recipe.materials[0].quantity), [120, 300, 900, 120, 300, 900]);
    assert.deepEqual(rows.map(r => r.craftGold), [447, 516, 1548, 447, 516, 1548]);
    assert.ok(rows.every(r => r.activity === 336 && r.recipe.outputCount === 10));
    assert.equal(craftEffects(settings).seconds, 4005);
    assert.equal(craftEffects(DEFAULT_SETTINGS).seconds, 4500);
    assert.equal(rows[0].batches, 29);
    assert.equal(rows[0].craftCost, 1509);
    assert.equal(rows[0].batchProfit, rows[0].saleProfit! * 29);
    assert.equal(rows[0].hourlyProfit, rows[0].saleProfit! * 3600 / 4005);
});

test("farm cores use their own tradable counterpart for savings and never count as sales", () => {
    for (const [name, quantity] of [["장신구 마력핵", 300], ["보구 마력핵", 900]] as const) {
        const farmName = name + " (귀속)";
        assert.ok(CRAFT_NAMES.includes(farmName));
        const recipe = winterRecipe({ [name + "cost"]: "1" }, farmName);
        assert.equal(recipe.outputItem, name);
        assert.deepEqual(recipe.materials, [{ name: FARM_CRYSTAL, quantity }]);
        const row = calculateCraft(recipe, { [name]: "400", [FARM_CRYSTAL]: "2" }, settings);
        assert.equal(row.canCalculate, true);
        assert.equal(row.saleProfit, null);
        assert.equal(row.materialCost, quantity * 2);
        assert.equal(row.directProfit, 400 * row.expectedOutputCount - row.craftCost);
    }
});

test("success bonus scales the chosen base rate, previous settings remain valid", () => {
    const previous = normalizeSettings({ greatSuccessRate: "7.5", craftDiscountRate: "10" });
    assert.equal(craftEffects(previous).successRate, 7.5);
    assert.equal(craftEffects(settings).successRate, 5.35);
    const row = calculateCraft(winterRecipe({}), prices, settings);
    assert.equal(row.expectedOutputCount, 10.535);
    assert.ok(row.saleProfit! > 0 && row.saleProfit! < row.directProfit);
    assert.equal(craftEffects({...settings, greatSuccessRate: "0"}).successRate, 0);
    assert.equal(craftEffects({...settings, greatSuccessRate: "99"}).successRate, 100);
    assert.deepEqual(normalizeSettings(JSON.parse(JSON.stringify(settings))), settings);
});

test("farm uses separate crystal value and cannot generate sale income", () => {
    const recipe = winterRecipe({}, FARM_FUSION);
    const farm = calculateCraft(recipe, prices, settings);
    assert.equal(farm.saleProfit, null);
    assert.equal(farm.materialCost, 0);
    assert.equal(farm.canCalculate, true);
    assert.equal(farm.batchProfit, farm.directProfit * farm.batches);
    assert.equal(calculateCraft(recipe, {...prices, [FARM_CRYSTAL]: "2"}, settings).materialCost, 240);
    assert.equal(calculateCraft(recipe, {}, settings).canCalculate, false);
    assert.equal(calculateCraft(winterRecipe({}), {[CRAFT_OUTPUTS[0]]: "100"}, settings).canCalculate, false);
});

test("adjusted costs truncate only after discount and zero activity never divides by zero", () => {
    const row = calculateCraft(winterRecipe({}), prices, {...settings, craftDiscountRate: "15", availableActivity: "335"});
    assert.equal(row.craftGold, 442);
    assert.equal(row.batches, 0);
    const invalid = calculateCraft(winterRecipe({}), prices, {...settings, activityDiscountRate: "100"});
    assert.equal(invalid.canCalculate, false);
    assert.equal(invalid.batches, 0);
});
