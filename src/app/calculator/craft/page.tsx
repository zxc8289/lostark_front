"use client";

import {
    CRAFT_OUTPUTS, CRAFT_MARKET_ITEMS, CRAFT_NAMES, FARM_CRYSTAL, CRYSTAL,
    DEFAULT_SETTINGS, normalizeSettings, winterRecipe, craftEffects, calculateCraft,
    type CraftSettings,
} from "@/app/lib/calculators/craft-recipes";
import HelpDisclosure from "@/app/components/HelpDisclosure";
import { Fragment, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
    AlertCircle,
    Check,
    Hammer,
    Loader2,
    RefreshCw,
    RotateCcw,
} from "lucide-react";

type PriceMap = Record<string, string>;

const PRICE_STORAGE_KEY = "loacheck_craft_prices_part2";
const SETTINGS_STORAGE_KEY = "loacheck_craft_calculator_settings";

const GROUPS = ["전체", ...CRAFT_OUTPUTS];

const SETTINGS_FIELDS = [
    ["saleFeeRate", "판매 수수료"],
    ["craftDiscountRate", "제작 수수료 감소"],
    ["activityDiscountRate", "활동력 소모 감소"],
    ["timeDiscountRate", "제작 시간 감소"],
    ["greatSuccessRate", "기본 대성공 확률"],
    ["greatSuccessBonus", "대성공 확률 증가"],
    ["availableActivity", "보유 활동력"],
] as const;

function formatDuration(seconds: number) {
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(value => String(value).padStart(2, "0")).join(":");
}

const parseGold = (value: string) => Number(value.replace(/[^\d.]/g, "")) || 0;
const formatGold = (value: number, digits = 0) =>
    Math.max(0, value).toLocaleString(undefined, {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0,
    });
const formatUnitGold = (value: number) => formatGold(value, value % 1 === 0 ? 0 : 2);
const formatSignedGold = (value: number, digits = 0) => `${value >= 0 ? "+" : "-"}${formatGold(Math.abs(value), digits)} G`;
const formatRate = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;

function normalizePriceMap(value: unknown): PriceMap {
    const source = value as Record<string, string | number> | null;
    return Object.fromEntries(
        [...CRAFT_MARKET_ITEMS, { name: FARM_CRYSTAL }].map(({ name: itemName }) => {
            const raw = source?.[itemName];
            const price = typeof raw === "number" ? raw : parseGold(String(raw ?? ""));
            return [itemName, price > 0 ? String(Number(price.toFixed(2))) : ""];
        })
    );
}

function recommendationFor(row: ReturnType<typeof calculateCraft>) {
    if (!row.canCalculate) return { label: "입력 필요", detail: "제작식·시세 확인", tone: "bg-amber-500/10 text-amber-300" };
    if (row.saleProfit !== null && row.saleProfit > 0) {
        return { label: "판매 이득", detail: "수수료 차감 후", tone: "bg-indigo-500/10 text-indigo-200" };
    }
    if (row.directProfit >= 0) {
        return { label: "직접 사용", detail: row.recipe.bound ? "귀속" : "구매 대비 절약", tone: "bg-emerald-500/10 text-emerald-300" };
    }
    return { label: "제작 비추천", detail: "구매가 유리", tone: "bg-red-500/10 text-red-300" };
}

export default function CraftCalculatorPage() {
    const [formula, setFormula] = useState<Record<string, string>>({});
    const [prices, setPrices] = useState<PriceMap>(() => normalizePriceMap(null));
    const [settings, setSettings] = useState<CraftSettings>(DEFAULT_SETTINGS);
    const [selectedGroup, setSelectedGroup] = useState<(typeof GROUPS)[number]>("전체");
    const [loaded, setLoaded] = useState(false);
    const [isFetchingPrices, setIsFetchingPrices] = useState(false);
    const [priceStatus, setPriceStatus] = useState<string | null>(null);
    const [marketPrices, setMarketPrices] = useState<PriceMap>({});
    const [expandedRecipeId, setExpandedRecipeId] = useState<string | null>(null);

    useEffect(() => {
        try {
            setFormula(JSON.parse(localStorage.getItem("loacheck_craft_formula_part2") || "{}") ?? {});
            const savedPrices = localStorage.getItem(PRICE_STORAGE_KEY);
            const savedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);

            if (savedPrices) setPrices(normalizePriceMap(JSON.parse(savedPrices)));
            if (savedSettings) setSettings(normalizeSettings(JSON.parse(savedSettings)));
        } catch { }

        setLoaded(true);
    }, []);

    useEffect(() => {
        if (!loaded) return;

        try {
            localStorage.setItem("loacheck_craft_formula_part2", JSON.stringify(formula));
            localStorage.setItem(PRICE_STORAGE_KEY, JSON.stringify(prices));
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        } catch { }
    }, [prices, settings, loaded, formula]);

    const fetchCraftPrices = async () => {
        setIsFetchingPrices(true);
        setPriceStatus(null);

        try {
            const response = await fetch("/api/lostark/craft-prices", { cache: "no-store" });

            if (!response.ok) {
                throw new Error("시세를 불러오지 못했습니다.");
            }

            const data = await response.json();
            const nextPrices = normalizePriceMap(data?.prices);

            setPrices((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(nextPrices).filter(([, value]) => !!value)) }));
            setMarketPrices(nextPrices);
            setPriceStatus(CRAFT_MARKET_ITEMS.every(({ name }) => nextPrices[name]) ? "시세를 불러왔습니다." : "확인되지 않은 단가는 직접 입력하세요.");
        } catch (error) {
            console.error(error);
            setPriceStatus("시세를 불러오지 못했습니다. 판매가와 재료 시세를 직접 수정할 수 있습니다.");
        } finally {
            setIsFetchingPrices(false);
        }
    };

    useEffect(() => {
        if (!loaded) return;
        fetchCraftPrices();
    }, [loaded]);

    const { seconds, successRate } = craftEffects(settings);
    const allRows = useMemo(() => CRAFT_NAMES.map(name => {
        const recipe = winterRecipe(formula, name);
        const row = calculateCraft(recipe, prices, settings, parseGold(formula[name + "extra"] ?? ""));
        return { ...row, recommendation: recommendationFor(row) };
    }), [prices, settings, formula]);

    const rows = allRows
        .filter(row => selectedGroup === "전체" || row.recipe.outputItem === selectedGroup)
        .sort((a, b) => Number(a.recipe.bound) - Number(b.recipe.bound)
            || Number(b.canCalculate) - Number(a.canCalculate) || (b.saleProfit ?? 0) - (a.saleProfit ?? 0));
    const saleRows = rows.filter(row => row.canCalculate && !row.recipe.bound);
    const bestSaleRow = saleRows[0];
    const directCount = rows.filter(row => row.canCalculate && row.directProfit > 0).length;
    const profitableCount = saleRows.filter(row => (row.saleProfit ?? 0) > 0).length;
    const toggleRecipeMaterials = (recipeId: string) => {
        setExpandedRecipeId((prev) => (prev === recipeId ? null : recipeId));
    };
    const reset = () => {
        setFormula({});
        setPrices(normalizePriceMap(marketPrices));
        setSettings(DEFAULT_SETTINGS);
        setSelectedGroup("전체");
        setPriceStatus(null);
        setExpandedRecipeId(null);
    };

    return (
        <div className="-mx-4 space-y-6 animate-in fade-in duration-300 sm:mx-0">
            <div className="mx-auto max-w-[1400px] space-y-6">
                <header className="px-4 pb-5 sm:px-0">
                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B69FF]">
                            <Hammer className="h-4 w-4" />
                            <span>영지 제작 계산 도구</span>
                        </div>
                        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                            영지 제작 수익 계산기
                        </h1>
                        <p className="max-w-3xl break-keep text-sm leading-relaxed text-gray-400">
                            원정대 영지에서 제작하는 루멘테르 융화 재료와 마력핵의 시세, 제작비, 판매 수수료를 기준으로
                            직접 사용할 때와 판매할 때의 손익을 비교합니다.
                        </p>
                    </div>
                </header>

                <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
                    <aside className="space-y-4">
                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-xl sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="flex items-center gap-2 font-semibold text-white">
                                    <span className="h-4 w-1 rounded-full bg-indigo-500" />
                                    계산 설정
                                </h2>
                            </div>
                            <div className="space-y-5 p-5">
                                {SETTINGS_FIELDS.map(([key, label]) => (
                                    <NumberInput
                                        key={key}
                                        label={label}
                                        value={settings[key]}
                                        suffix={key === "availableActivity" ? "점" : "%"}
                                        onChange={value => setSettings(prev => ({ ...prev, [key]: value }))}
                                    />
                                ))}
                                <div className="space-y-2 text-xs text-gray-400">
                                    <div className="flex justify-between">적용 대성공 확률
                                        <strong className="text-indigo-200">{formatGold(successRate, 4)}%</strong>
                                    </div>
                                    <div className="flex justify-between">1회 소요 시간
                                        <strong className="text-white">{formatDuration(seconds)}</strong>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={fetchCraftPrices}
                                        disabled={isFetchingPrices}
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 px-3 text-sm font-bold text-gray-200 hover:bg-[var(--overlay-ink)]/10 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {isFetchingPrices ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                                        시세
                                    </button>
                                    <button
                                        type="button"
                                        onClick={reset}
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 text-sm font-bold text-gray-300 hover:bg-[var(--overlay-ink)]/5"
                                    >
                                        <RotateCcw className="h-4 w-4" />
                                        초기화
                                    </button>
                                </div>
                            </div>
                        </section>

                        <section className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 sm:rounded-xl sm:border">
                            <h2 className="mb-3 text-sm font-bold text-gray-200">레시피</h2>
                            <div className="grid grid-cols-2 gap-2">
                                {GROUPS.map((group) => (
                                    <button
                                        key={group}
                                        type="button"
                                        onClick={() => setSelectedGroup(group)}
                                        className={`h-10 rounded-lg border text-xs font-bold transition-colors ${selectedGroup === group
                                            ? "border-indigo-500/40 bg-indigo-500/15 text-white"
                                            : "border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] text-gray-400 hover:bg-[var(--overlay-ink)]/5"
                                            }`}
                                    >
                                        {group}
                                    </button>
                                ))}
                            </div>
                        </section>

                        <HelpDisclosure title="계산 방식">
                            <ol className="space-y-2 break-keep text-[13px] leading-relaxed text-gray-400">
                                <li>1. 제작 공방에 표시된 최종 감소율을 입력하세요. 일반 효과와 특수 효과가 이미 합산된 값입니다.</li>
                                <li>2. 대성공 확률은 기본 확률에 영지 증가율을 곱해 반영합니다. 최종 확률을 직접 입력할 때는 증가율을 0으로 두세요.</li>
                                <li>3. 기본 제작비와 활동력은 감소 전 수치입니다. 귀속 결정은 직접 입력한 가치만 비용에 포함합니다.</li>
                                <li>4. 일반 제작은 판매 차익, 귀속 제작은 직접 사용 절약액으로 시간당·활동력당 수익을 계산합니다.</li>
                            </ol>
                        </HelpDisclosure>
                    </aside>

                    <main className="min-w-0 space-y-5">
                        <section className="space-y-4 rounded-xl bg-[var(--surface-16181d)] p-5">
                            <h2 className="font-bold">영지 제작식 · 1회 기준</h2>
                            <NumberInput label="생명의 결정 단가" suffix="G" value={prices[CRYSTAL] ?? ""}
                                onChange={value => setPrices(old => ({ ...old, [CRYSTAL]: value }))} />
                            {allRows.map(({ recipe, activity, craftGold }) => {
                                const { name, bound } = recipe;
                                const defaults = winterRecipe({}, name);
                                const fields = [
                                    ["output", "제작 수량", "개", defaults.outputCount],
                                    ["cost", recipe.materials[0].name, "개", defaults.materials[0].quantity],
                                    ["fee", "기본 제작비", "G", defaults.baseCraftGold],
                                    ["activity", "기본 활동력", "점", defaults.activity],
                                    ["extra", "추가 재료비", "G", 0],
                                ] as const;
                                const priceKey = bound ? FARM_CRYSTAL : name;
                                return (
                                    <details key={name} open={name === CRAFT_OUTPUTS[0]}>
                                        <summary className="cursor-pointer text-sm font-medium">
                                            {name}
                                            <span className="ml-2 inline-block text-xs text-gray-400">
                                                {formatGold(craftGold)} G · 활동력 {formatGold(activity)}
                                            </span>
                                        </summary>
                                        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
                                            {fields.map(([key, label, suffix, fallback]) => (
                                                <NumberInput key={key} label={label} suffix={suffix}
                                                    value={formula[name + key] ?? String(fallback)}
                                                    onChange={value => setFormula(old => ({ ...old, [name + key]: value }))} />
                                            ))}
                                            <NumberInput label={bound ? "귀속 결정 개당 가치" : "완성품 단가"} suffix="G"
                                                value={prices[priceKey] ?? ""}
                                                onChange={value => setPrices(old => ({ ...old, [priceKey]: value }))} />
                                        </div>
                                    </details>
                                );
                            })}
                        </section>
                        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            <SummaryCard
                                label="직접 사용 이득"
                                value={`${directCount}개`}
                                subText={`${rows.length}개 중`}
                                tone="text-white"
                            />
                            <SummaryCard
                                label="판매 이득"
                                value={`${profitableCount}개`}
                                subText={`거래 가능 ${rows.filter(row => !row.recipe.bound).length}개 중`}
                                tone="text-indigo-200"
                            />
                            <SummaryCard
                                label="최고 판매 차익"
                                value={bestSaleRow ? formatSignedGold(bestSaleRow.saleProfit ?? 0) : "0 G"}
                                subText={bestSaleRow?.recipe.name ?? "시세 입력 필요"}
                                tone={(bestSaleRow?.saleProfit ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"}
                            />
                        </section>

                        {priceStatus && (
                            <div className="flex items-start gap-2 rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-16181d)] px-4 py-3 text-sm font-bold text-gray-300">
                                {priceStatus.includes("불러왔") ? (
                                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
                                ) : (
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                                )}
                                <span className="break-keep">{priceStatus}</span>
                            </div>
                        )}

                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-sm sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="text-sm font-bold text-white sm:text-base">제작 수익 비교</h2>
                                <p className="mt-1 break-keep text-xs text-gray-500">
                                    레시피를 누르면 시간당 수익과 보유 활동력 기준 수익을 볼 수 있습니다.
                                </p>
                            </div>
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full min-w-[740px] table-fixed text-center text-[13px] xl:text-sm">
                                    <colgroup>
                                        <col style={{ width: "23%" }} />
                                        <col style={{ width: "12%" }} />
                                        <col style={{ width: "12%" }} />
                                        <col style={{ width: "10%" }} />
                                        <col style={{ width: "10%" }} />
                                        <col style={{ width: "10%" }} />
                                        <col style={{ width: "10%" }} />
                                        <col style={{ width: "13%" }} />
                                    </colgroup>
                                    <thead className="whitespace-nowrap bg-[var(--surface-0f1014)] text-center text-[11px] uppercase tracking-wider text-gray-500">
                                        <tr>
                                            <th className="px-3 py-3 text-left">레시피</th>
                                            <th className="px-1 py-3">개당 시세</th>
                                            <th className="px-1 py-3">제작비용</th>
                                            <th className="px-1 py-3">사용</th>
                                            <th className="px-1 py-3">판매</th>
                                            <th className="px-1 py-3">수익률</th>
                                            <th className="px-1 py-3">활동력당</th>
                                            <th className="px-1 py-3">판단</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--overlay-ink)]/5">
                                        {rows.map((row) => {
                                            const isExpanded = expandedRecipeId === row.recipe.id;

                                            return (
                                                <Fragment key={row.recipe.id}>
                                                    <tr
                                                        onClick={() => toggleRecipeMaterials(row.recipe.id)}
                                                        className={`cursor-pointer text-gray-300 transition-colors ${isExpanded ? "bg-[#5B69FF]/5" : "hover:bg-[var(--overlay-ink)]/[0.03]"}`}
                                                    >
                                                        <td className="px-3 py-4 text-left">
                                                            <div className="min-w-0">
                                                                <div className="break-keep font-bold text-white">{row.recipe.name}</div>
                                                                <div className="mt-1 break-keep text-xs text-gray-500">
                                                                    {formatGold(row.expectedOutputCount, 4)}개 · 활동력 {row.activity}
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-1.5 py-4" onClick={(event) => event.stopPropagation()}>
                                                            {row.recipe.bound ? (
                                                                <span className="text-sm text-gray-400">{prices[row.recipe.outputItem] || "0"} G</span>
                                                            ) : (
                                                                <InlineGoldInput
                                                                    value={prices[row.recipe.outputItem] ?? ""}
                                                                    onChange={(value) =>
                                                                        setPrices((prev) => ({ ...prev, [row.recipe.outputItem]: value }))
                                                                    }
                                                                />
                                                            )}
                                                        </td>
                                                        <td className="px-1.5 py-4">
                                                            <div
                                                                className="truncate font-bold text-gray-100"
                                                                title={`재료 ${formatGold(row.materialCost)} G + 수수료 ${formatGold(row.craftGold)} G`}
                                                            >
                                                                {row.canCalculate ? `${formatGold(row.craftCost)} G` : "0 G"}
                                                            </div>
                                                        </td>
                                                        <td className={`truncate px-1 py-4 font-bold ${!row.canCalculate ? "text-gray-500" : row.directProfit >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                                                            {row.canCalculate ? formatSignedGold(row.directProfit) : "0 G"}
                                                        </td>
                                                        <td className={`truncate px-1 py-4 font-bold ${!row.canCalculate || row.saleProfit === null ? "text-gray-500" : row.saleProfit >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                                                            {row.saleProfit === null ? "귀속" : row.canCalculate ? formatSignedGold(row.saleProfit) : "0 G"}
                                                        </td>
                                                        <td className={`truncate px-1 py-4 font-bold ${!row.canCalculate ? "text-gray-500" : row.costRate >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                                                            {row.canCalculate ? formatRate(row.costRate) : "0%"}
                                                        </td>
                                                        <td className={`truncate px-1 py-4 font-bold ${!row.canCalculate ? "text-gray-500" : row.activityProfit >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                                                            {row.canCalculate ? formatSignedGold(row.activityProfit, 2) : "0 G"}
                                                        </td>
                                                        <td className="px-1.5 py-4">
                                                            <div className="flex flex-col items-center gap-1">
                                                                <span className={`max-w-full truncate rounded-full px-2.5 py-1.5 text-[11px] font-bold xl:text-xs ${row.recommendation.tone}`}>
                                                                    {row.recommendation.label}
                                                                </span>
                                                                <span className="max-w-full break-keep text-[11px] font-medium text-gray-500">
                                                                    {row.recommendation.detail}
                                                                </span>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                    {isExpanded && (
                                                        <tr key={`${row.recipe.id}-materials`} className="bg-[var(--surface-0f1014)]/70">
                                                            <td colSpan={8} className="px-5 py-4">
                                                                <RecipeMaterialEditor
                                                                    row={row}
                                                                    prices={prices}
                                                                    setPrices={setPrices}
                                                                    formatGold={formatGold}
                                                                />
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <div className="divide-y divide-[var(--overlay-ink)]/5 md:hidden">
                                {rows.map((row) => {
                                    const isExpanded = expandedRecipeId === row.recipe.id;

                                    return (
                                        <article
                                            key={`${row.recipe.id}-mobile`}
                                            className={`space-y-4 px-5 py-4 transition-colors ${isExpanded ? "bg-[#5B69FF]/5" : ""}`}
                                        >
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => toggleRecipeMaterials(row.recipe.id)}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter" || event.key === " ") toggleRecipeMaterials(row.recipe.id);
                                                }}
                                                className="flex cursor-pointer items-start justify-between gap-3 text-left"
                                            >
                                                <div className="min-w-0">
                                                    <h3 className="break-keep text-sm font-bold text-white">{row.recipe.name}</h3>
                                                    <p className="mt-1 break-keep text-xs text-gray-500">
                                                        {formatGold(row.expectedOutputCount, 4)}개 · 활동력 {row.activity}
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 flex-col items-end gap-1">
                                                    <span className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold ${row.recommendation.tone}`}>
                                                        {row.recommendation.label}
                                                    </span>
                                                    <span className="whitespace-nowrap text-[11px] font-medium text-gray-500">
                                                        {row.recommendation.detail}
                                                    </span>
                                                </div>
                                            </div>

                                            {isExpanded && (
                                                <RecipeMaterialEditor
                                                    row={row}
                                                    prices={prices}
                                                    setPrices={setPrices}
                                                    formatGold={formatGold}
                                                />
                                            )}

                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-2">
                                                    <span className="text-[11px] font-bold text-gray-500">{row.recipe.bound ? "구매 대체 단가" : "판매가"}</span>
                                                    {row.recipe.bound ? (
                                                        <span className="text-sm text-gray-400">{prices[row.recipe.outputItem] || "0"} G</span>
                                                    ) : (
                                                        <InlineGoldInput
                                                            value={prices[row.recipe.outputItem] ?? ""}
                                                            onChange={(value) =>
                                                                setPrices((prev) => ({ ...prev, [row.recipe.outputItem]: value }))
                                                            }
                                                            fullWidth
                                                        />
                                                    )}
                                                </div>
                                                <div className="space-y-2">
                                                    <span className="text-[11px] font-bold text-gray-500">제작비용</span>
                                                    <div
                                                        className="flex h-10 items-center rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 text-sm font-bold text-gray-100"
                                                        title={`재료 ${formatGold(row.materialCost)} G + 수수료 ${formatGold(row.craftGold)} G`}
                                                    >
                                                        {row.canCalculate ? `${formatGold(row.craftCost)} G` : "0 G"}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] p-3">
                                                <CraftResultValue
                                                    label="직접사용"
                                                    value={row.canCalculate ? formatSignedGold(row.directProfit) : "0 G"}
                                                    tone={!row.canCalculate ? "text-gray-500" : row.directProfit >= 0 ? "text-emerald-300" : "text-red-300"}
                                                />
                                                <CraftResultValue
                                                    label="판매차익"
                                                    value={row.saleProfit === null ? "귀속" : row.canCalculate ? formatSignedGold(row.saleProfit) : "0 G"}
                                                    tone={!row.canCalculate || row.saleProfit === null ? "text-gray-500" : row.saleProfit >= 0 ? "text-emerald-300" : "text-red-300"}
                                                />
                                                <CraftResultValue
                                                    label="수익률"
                                                    value={row.canCalculate ? formatRate(row.costRate) : "0%"}
                                                    tone={!row.canCalculate ? "text-gray-500" : row.costRate >= 0 ? "text-emerald-300" : "text-red-300"}
                                                />
                                                <CraftResultValue
                                                    label="활동력당"
                                                    value={row.canCalculate ? formatSignedGold(row.activityProfit, 2) : "0 G"}
                                                    tone={!row.canCalculate ? "text-gray-500" : row.activityProfit >= 0 ? "text-emerald-300" : "text-red-300"}
                                                />
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        </section>

                        <HelpDisclosure title="결과 항목 설명">
                            <div className="grid gap-4 md:grid-cols-3">
                                <InfoBlock
                                    title="판매차익"
                                    body="현재 판매가와 예상 제작 수량에서 거래소 수수료를 제외한 뒤 재료비와 제작 수수료를 뺀 값입니다."
                                />
                                <InfoBlock
                                    title="직접사용"
                                    body="판매 수수료를 빼지 않고 현재 시세만큼의 가치를 직접 사용한다고 보고 계산한 값입니다."
                                />
                                <InfoBlock
                                    title="대성공 기대값"
                                    body="기본 확률 5%는 조정 가능한 가정값입니다. 증가율 7%를 적용하면 5.35%가 됩니다. 대성공 시 두 배 생산을 가정하며 기본 확률을 0으로 두면 제외됩니다."
                                />
                            </div>
                        </HelpDisclosure>
                    </main>
                </div>
            </div>
        </div>
    );
}

function NumberInput({
    label,
    value,
    suffix,
    onChange,
}: {
    label: string;
    value: string;
    suffix: string;
    onChange: (value: string) => void;
}) {
    return (
        <label className="block space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</span>
            <span className="flex h-10 items-center rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 focus-within:border-indigo-500/50">
                <input
                    value={value}
                    onChange={event => {
                        const next = event.target.value.replace(/[^\d.]/g, "");
                        const integer = suffix === "개" || suffix === "점";
                        if (!(integer ? /^\d*$/ : /^\d*\.?\d{0,2}$/).test(next)) return;
                        if (suffix === "%" && Number(next) > 100) return;
                        onChange(next);
                    }}
                    inputMode="decimal"
                    className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white outline-none"
                    placeholder="0"
                />
                <span className="text-xs font-bold text-gray-500">{suffix}</span>
            </span>
        </label>
    );
}

function InlineGoldInput({
    value,
    onChange,
    fullWidth = false,
}: {
    value: string;
    onChange: (value: string) => void;
    fullWidth?: boolean;
}) {
    return (
        <label className={`${fullWidth ? "w-full" : "mx-auto max-w-[118px]"} flex h-10 items-center rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 focus-within:border-indigo-500/50`}>
            <input
                value={value}
                onChange={event => {
                    const next = event.target.value.replace(/[^\d.]/g, "");
                    if (/^\d*\.?\d{0,2}$/.test(next)) onChange(next);
                }}
                inputMode="decimal"
                className="min-w-0 flex-1 bg-transparent text-right text-sm font-bold text-white outline-none"
                placeholder="0"
            />
            <span className="ml-2 text-xs font-bold text-gray-500">G</span>
        </label>
    );
}

function RecipeMaterialEditor({
    row,
    prices,
    setPrices,
    formatGold,
}: {
    row: ReturnType<typeof calculateCraft>;
    prices: PriceMap;
    setPrices: Dispatch<SetStateAction<PriceMap>>;
    formatGold: (value: number, digits?: number) => string;
}) {
    return (
        <div className="rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] p-4">
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <div className="text-xs font-bold text-gray-300">재료 시세</div>
                    <p className="mt-1 break-keep text-[11px] text-gray-500">
                        {row.recipe.bound ? "귀속 결정의 개당 가치를 직접 입력할 수 있습니다." : "생활 재료 개당 단가입니다. API 시세가 다르면 직접 수정할 수 있습니다."}
                    </p>
                </div>
                <div className="text-[11px] font-bold text-gray-500">
                    재료 {formatGold(row.materialCost)} G + 수수료 {formatGold(row.craftGold)} G
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
                {row.recipe.materials.map((material) => {
                    const unitPrice = parseGold(prices[material.name] ?? "");
                    const subtotal = unitPrice * material.quantity;

                    return (
                        <label key={material.name} className="space-y-2">
                            <span className="flex items-center justify-between gap-2 text-[11px] font-bold text-gray-500">
                                <span className="truncate">{material.name}</span>
                                <span className="shrink-0">x{material.quantity}</span>
                            </span>
                            <InlineGoldInput
                                value={prices[material.name] ?? ""}
                                onChange={(value) => setPrices((prev) => ({ ...prev, [material.name]: value }))}
                                fullWidth
                            />
                            <span className="block truncate text-[11px] text-gray-500">
                                개당 {unitPrice > 0 ? formatUnitGold(unitPrice) : "0"} G · 소계 {formatGold(subtotal, 1)} G
                            </span>
                        </label>
                    );
                })}
                <CraftResultValue
                    label={row.recipe.bound ? "시간당 절약액" : "시간당 판매 차익"}
                    value={row.canCalculate ? formatSignedGold(row.hourlyProfit) : "0 G"}
                    tone={row.hourlyProfit < 0 && row.canCalculate ? "text-red-300" : "text-gray-200"}
                />
                <CraftResultValue
                    label={`보유 활동력 · ${formatGold(row.batches)}회 ${row.recipe.bound ? "절약액" : "판매 차익"}`}
                    value={row.canCalculate ? formatSignedGold(row.batchProfit) : "0 G"}
                    tone={row.batchProfit < 0 && row.canCalculate ? "text-red-300" : "text-gray-200"}
                />
            </div>
        </div>
    );
}

function CraftResultValue({ label, value, tone }: { label: string; value: string; tone: string }) {
    return (
        <div className="min-w-0">
            <div className="text-[11px] font-bold text-gray-500">{label}</div>
            <div className={`mt-1 truncate text-sm font-bold ${tone}`}>{value}</div>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    subText,
    tone,
}: {
    label: string;
    value: string;
    subText?: string;
    tone: string;
}) {
    return (
        <div className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 sm:rounded-sm sm:border">
            <div className="mb-3 text-sm font-bold text-gray-300">{label}</div>
            <div className={`text-2xl font-bold ${tone}`}>{value}</div>
            {subText && <div className="mt-2 truncate text-xs font-medium text-gray-500">{subText}</div>}
        </div>
    );
}

function InfoBlock({ title, body }: { title: string; body: string }) {
    return (
        <div className="rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] p-4">
            <h3 className="mb-2 text-sm font-bold text-gray-100">{title}</h3>
            <p className="break-keep text-sm leading-relaxed text-gray-400">{body}</p>
        </div>
    );
}
