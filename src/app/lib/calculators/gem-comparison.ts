const valid = (price: number) => Number.isFinite(price) && price > 0;

export function compareGemPrices(targetPrice: number, lowerDamagePrice: number, lowerCooldownPrice: number) {
  const lowerPrices = [lowerDamagePrice, lowerCooldownPrice].filter(valid);
  const lowerUnitPrice = lowerPrices.length ? Math.min(...lowerPrices) : 0;
  return compareGemSynthesis(targetPrice, lowerUnitPrice, 3);
}

export const WINTER_GEM_RECIPES = [
  { target: "11레벨 성휘의 보석", ingredient: "10레벨 광휘의 보석", quantity: 3 },
  { target: "12레벨 성휘의 보석", ingredient: "11레벨 성휘의 보석", quantity: 2 },
    ...Array.from({ length: 9 }, (_, i) => ({
        target: (i + 2) + "레벨 광휘의 보석", ingredient: (i + 1) + "레벨 광휘의 보석", quantity: 3,
    })),
] as const;

export const GEM_NAMES = Array.from({length: 12}, (_, i) => (i + 1) + "레벨 " + (i < 10 ? "광휘" : "성휘") + "의 보석");

export function compareGemSynthesis(targetPrice: number, lowerUnitPrice: number, quantity: number) {
  const synthesisCost = valid(lowerUnitPrice) ? lowerUnitPrice * quantity : 0;
  const canCalculate = valid(targetPrice) && valid(synthesisCost);
  const diff = canCalculate ? synthesisCost - targetPrice : 0;
  return {
    targetPrice: valid(targetPrice) ? targetPrice : 0,
    lowerUnitPrice,
    synthesisCost,
    canCalculate,
    diff,
    profit: -diff,
    profitRate: canCalculate ? (-diff / synthesisCost) * 100 : 0,
    isSynthesisCheaper: canCalculate && diff < 0,
    label: !canCalculate ? "가격 확인 필요" : diff === 0 ? "구매와 1회 합성 비용이 같습니다" : diff > 0 ? "구매가 더 저렴합니다" : "1회 합성 비용이 더 저렴합니다",
  };
}
