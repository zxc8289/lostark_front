"use client";

import { useEffect, useState } from "react";
import { GEM_NAMES, WINTER_GEM_RECIPES, compareGemSynthesis } from "@/app/lib/calculators/gem-comparison";
import {
    Calculator,
    Check,
    Gem,
    Loader2,
    RefreshCw,
    RotateCcw,
} from "lucide-react";

const STORAGE_KEY = "loacheck_part2_gem_prices";
const TARGET_KEY = "loacheck_part2_gem_target";
const GEM_TYPES = [
    { label: "광휘의 보석", min: 2, max: 10 },
    { label: "성휘의 보석", min: 11, max: 12 },
];
const RECIPES = WINTER_GEM_RECIPES.map(recipe => ({
    ...recipe,
    level: GEM_NAMES.indexOf(recipe.target) + 1,
    lowerLevel: GEM_NAMES.indexOf(recipe.ingredient) + 1,
})).sort((a, b) => a.level - b.level);

const formatGold = (value: number) => Math.max(0, Math.floor(value)).toLocaleString("ko-KR");

export default function GemCalculatorPage() {
    const [manual, setManual] = useState<Record<string, string>>({});
    const [market, setMarket] = useState<Record<string, number>>({});
    const [targetLevel, setTargetLevel] = useState(9);
    const [isFetchingPrices, setIsFetchingPrices] = useState(false);
    const [priceStatus, setPriceStatus] = useState<string | null>(null);
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);

    const fetchGemPrices = async () => {
        setIsFetchingPrices(true);
        setPriceStatus(null);
        try {
            const response = await fetch("/api/lostark/gem-prices", { cache: "no-store" });
            if (!response.ok) throw new Error();
            const data = await response.json();
            const prices: Record<string, number> = {};
            for (const name of GEM_NAMES) {
                const price = data.prices?.[name];
                if (Number.isFinite(price) && price > 0) prices[name] = price;
            }
            const count = Object.keys(prices).length;
            if (!count) throw new Error();
            setMarket(prices);
            setUpdatedAt(typeof data.updatedAt === "string" && Number.isFinite(Date.parse(data.updatedAt)) ? data.updatedAt : null);
            setPriceStatus(count < GEM_NAMES.length ? `거래소 시세 ${count}/${GEM_NAMES.length}개 조회` : null);
        } catch {
            setPriceStatus("시세를 불러오지 못했습니다. 보석 가격을 직접 입력할 수 있습니다.");
        } finally {
            setIsFetchingPrices(false);
        }
    };

    useEffect(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
            const prices: Record<string, string> = {};
            for (const name of GEM_NAMES) {
                if (typeof saved?.[name] === "string" && /^\d+$/.test(saved[name])) prices[name] = saved[name];
            }
            setManual(prices);
            const level = Number(localStorage.getItem(TARGET_KEY) ??
                JSON.parse(localStorage.getItem("loacheck_gem_calculator_settings") || "null")?.targetLevel);
            if (RECIPES.some(recipe => recipe.level === level)) setTargetLevel(level);
        } catch { }
        void fetchGemPrices();
    }, []);

    const selectLevel = (level: number) => {
        setTargetLevel(level);
        try { localStorage.setItem(TARGET_KEY, String(level)); } catch { }
    };

    const updatePrices = (values: Record<string, string>) => {
        setManual(values);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(values)); } catch { }
    };

    const price = (name: string) => Number(manual[name] || market[name] || 0);
    const synthesisRows = RECIPES.map(recipe => ({
        ...recipe,
        ...compareGemSynthesis(price(recipe.target), price(recipe.ingredient), recipe.quantity),
    }));
    const result = synthesisRows.find(row => row.level === targetLevel)!;
    const recommendationLabel = isFetchingPrices && !result.canCalculate ? "시세를 불러오는 중입니다" : result.label;
    const recommendationTone = "border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 text-gray-200";

    const renderPriceInput = (name: string) => (
        <label key={name} className="block space-y-1.5 text-xs font-medium text-gray-400">
            <span>{name}</span>
            <span className="flex items-center gap-2 rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] px-3 focus-within:border-[#5B69FF]/60">
                <input
                    aria-label={name + " 단가"}
                    className="h-10 w-full min-w-0 bg-transparent text-right text-sm font-bold tabular-nums text-white outline-none placeholder:text-gray-500"
                    inputMode="numeric"
                    placeholder={market[name] ? formatGold(market[name]) : "직접 입력"}
                    value={manual[name] ?? ""}
                    onChange={event => updatePrices({ ...manual, [name]: event.target.value.replace(/\D/g, "") })}
                />
                <span className="font-bold text-gray-500">G</span>
            </span>
        </label>
    );
    const updatedAtLabel = updatedAt
        ? new Date(updatedAt).toLocaleString("ko-KR", {
            year: "numeric",
            timeZone: "Asia/Seoul",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        })
        : null;

    return (
        <>

            <div className="-mx-4 sm:mx-0 space-y-6 animate-in fade-in duration-300">
                <header className="relative pb-5 px-4 sm:px-0">
                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B69FF]">
                            <Gem className="h-4 w-4" strokeWidth={2.5} />
                            <span>보석 계산 도구</span>
                        </div>
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="space-y-2">
                                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                                    보석 합성/구매 비교 계산기
                                </h1>
                                <p className="max-w-3xl break-keep text-sm leading-relaxed text-gray-400">
                                광휘·성휘 보석의 거래소 가격과 한 단계 합성 비용을 비교합니다.
                                </p>
                            </div>

                        </div>
                    </div>
                </header>

                <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[280px_1fr]">
                    <aside className="space-y-4">
                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-xl sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="flex items-center gap-2 font-semibold text-white">
                                    <span className="h-4 w-1 rounded-full bg-indigo-500" />
                                    목표 설정
                                </h2>
                            </div>
                            <div className="space-y-6 p-5">
                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                        목표 레벨
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {RECIPES.map(({ level }) => (
                                            <button
                                                key={level}
                                                type="button"
                                                aria-pressed={targetLevel === level}
                                                onClick={() => selectLevel(level)}
                                                className={`flex h-11 items-center justify-center rounded-lg border text-sm font-bold transition-colors ${targetLevel === level
                                                    ? "border-[#5B69FF]/40 bg-[#5B69FF]/15 text-white"
                                                    : "border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] text-gray-400 hover:border-[var(--overlay-ink)]/10 hover:text-gray-200"
                                                    }`}
                                            >
                                                {level}레벨
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                        목표 보석
                                    </label>
                                    <div className="space-y-2">
                                        {GEM_TYPES.map((type) => (
                                            <button
                                                key={type.label}
                                                type="button"
                                                aria-pressed={targetLevel >= type.min && targetLevel <= type.max}
                                                onClick={() => selectLevel(Math.min(type.max, Math.max(type.min, targetLevel)))}
                                                className={`flex h-11 w-full items-center gap-3 rounded-lg border px-4 text-sm font-bold transition-colors ${targetLevel >= type.min && targetLevel <= type.max
                                                    ? "border-[#5B69FF]/40 bg-[#5B69FF]/15 text-white"
                                                    : "border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] text-gray-400 hover:border-[var(--overlay-ink)]/10 hover:text-gray-200"
                                                    }`}
                                            >
                                                <div
                                                    className={`flex h-4 w-4 items-center justify-center ${targetLevel >= type.min && targetLevel <= type.max
                                                        ? "text-[#5B69FF]"
                                                        : "text-transparent"
                                                        }`}
                                                >
                                                    <Check className="h-4 w-4" strokeWidth={3} />
                                                </div>
                                                <span>{type.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </section>

                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-xl sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="flex items-center gap-2 font-semibold text-white">
                                    <span className="h-4 w-1 rounded-full bg-indigo-500" />
                                    보석 가격
                                </h2>
                            </div>
                            <div className="space-y-4 p-5">
                                {renderPriceInput(result.target)}
                                {renderPriceInput(result.ingredient)}
                                <details className="group border-t border-[var(--overlay-ink)]/5 pt-3">
                                    <summary className="cursor-pointer text-xs font-bold text-gray-400 hover:text-white">
                                        나머지 레벨 가격
                                    </summary>
                                    <div className="mt-4 grid gap-4">
                                        {GEM_NAMES.filter(name => name !== result.target && name !== result.ingredient).map(renderPriceInput)}
                                    </div>
                                </details>
                            </div>
                        </section>
                    </aside>

                    <main className="min-w-0 space-y-5">
                        <section className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 shadow-sm sm:rounded-xl sm:border">
                            <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                                <div className="min-w-0 max-w-3xl">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="font-semibold text-gray-200">보석 합성·구매 가격 차이</h2>
                                        {updatedAtLabel && (
                                            <span className="text-[11px] font-medium text-gray-500">
                                                (가격 조회 {updatedAtLabel} KST)
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex shrink-0 flex-row flex-wrap gap-2 xl:flex-nowrap">
                                    <button
                                        type="button"
                                        onClick={fetchGemPrices}
                                        disabled={isFetchingPrices}
                                        className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 px-3 py-2 text-xs font-bold text-gray-300 transition hover:bg-[var(--overlay-ink)]/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {isFetchingPrices ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                                        시세 불러오기
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => updatePrices({})}
                                        disabled={isFetchingPrices}
                                        className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 py-2 text-xs font-bold text-gray-400 transition hover:bg-[var(--overlay-ink)]/5 hover:text-gray-200"
                                    >
                                        <RotateCcw className="h-4 w-4" />
                                        직접 입력 초기화
                                    </button>
                                </div>
                            </div>

                            {(priceStatus || isFetchingPrices) && (
                                <div role="status" aria-live="polite" className="mb-4 rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-4 py-3 text-xs font-medium text-gray-300">
                                    {isFetchingPrices ? "시세를 불러오는 중입니다." : priceStatus}
                                </div>
                            )}

                            <div className="overflow-x-auto rounded-xl border border-[var(--overlay-ink)]/5">
                                <div className="min-w-[720px]">
                                    <div className="grid grid-cols-[1.2fr_1fr_1fr_1fr_0.8fr] bg-[var(--surface-0f1014)] px-3 py-3 text-xs font-bold text-gray-500">
                                        <div>합성</div>
                                        <div className="text-right">비용</div>
                                        <div className="text-right">결과 가치</div>
                                        <div className="text-right">가격 차이</div>
                                        <div className="text-right">차이율</div>
                                    </div>
                                    {synthesisRows.map((row) => {
                                        const selected = row.level === targetLevel;
                                        const isProfit = row.profit > 0;
                                        const profitClass = row.canCalculate
                                            ? isProfit
                                                ? "text-emerald-300"
                                                : row.profit < 0
                                                    ? "text-rose-300"
                                                    : "text-gray-300"
                                            : "text-gray-500";

                                        return (
                                            <button
                                                key={row.level}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => selectLevel(row.level)}
                                                className={`grid w-full grid-cols-[1.2fr_1fr_1fr_1fr_0.8fr] items-center border-t border-[var(--overlay-ink)]/5 px-3 py-3 text-sm transition-colors ${selected
                                                    ? "bg-[#5B69FF]/10"
                                                    : "hover:bg-[var(--overlay-ink)]/[0.03]"
                                                    }`}
                                            >
                                                <div className="text-left font-bold text-gray-100">
                                                    {row.lowerLevel}Lv ×{row.quantity} → {row.level}Lv
                                                </div>
                                                <div className="text-right font-bold text-gray-200">
                                                    {row.synthesisCost > 0 ? `${formatGold(row.synthesisCost)}G` : "-"}
                                                </div>
                                                <div className="text-right font-bold text-gray-200">
                                                    {row.targetPrice > 0 ? `${formatGold(row.targetPrice)}G` : "-"}
                                                </div>
                                                <div className={`text-right font-bold ${profitClass}`}>
                                                    {row.canCalculate ? `${row.profit > 0 ? "+" : row.profit < 0 ? "−" : ""}${formatGold(Math.abs(row.profit))}G` : "-"}
                                                </div>
                                                <div className="text-right">
                                                    <span className={`inline-flex rounded-md border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] px-2 py-1 text-xs font-bold ${profitClass}`}>
                                                        {row.canCalculate ? `${row.profitRate > 0 ? "+" : ""}${row.profitRate.toFixed(1)}%` : "-"}
                                                    </span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </section>

                        <section className="grid gap-4 lg:grid-cols-3">
                            <ResultCard
                                label="바로 구매"
                                value={result.targetPrice > 0 ? `${formatGold(result.targetPrice)} G` : "0 G"}
                                subText={`${result.target} 단가`}
                            />
                            <ResultCard
                                label="1회 합성 비용"
                                value={result.synthesisCost > 0 ? `${formatGold(result.synthesisCost)} G` : "0 G"}
                                subText={`${result.ingredient} ${result.quantity}개 기준`}
                            />
                            <ResultCard
                                label="차액"
                                value={result.canCalculate ? `${result.diff > 0 ? "+" : result.diff < 0 ? "−" : ""}${formatGold(Math.abs(result.diff))} G` : "0 G"}
                                subText={recommendationLabel}
                            />
                        </section>

                        <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                            <div className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 sm:rounded-xl sm:border">
                                <div className="mb-4 flex items-center justify-between">
                                    <h2 className="font-semibold text-gray-200">합성 계산 상세</h2>
                                    <span className="rounded-full border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 px-2.5 py-1 text-[11px] font-bold text-gray-400">
                                        {result.target}
                                    </span>
                                </div>
                                <div className="space-y-3">
                                    <DetailRow label="사용할 하위 보석" value={result.ingredient} />
                                    <DetailRow label="하위 보석 단가" value={result.lowerUnitPrice > 0 ? `${formatGold(result.lowerUnitPrice)} G` : "0 G"} />
                                    <DetailRow label="필요 수량" value={`${result.quantity}개`} />
                                    <DetailRow label="1회 합성 비용" value={result.synthesisCost > 0 ? `${formatGold(result.synthesisCost)} G` : "0 G"} />
                                </div>
                            </div>

                            <div className={`rounded-none border-y p-5 sm:rounded-xl sm:border ${recommendationTone}`}>
                                <div className="mb-4 flex items-center gap-3">
                                    <Calculator className="h-5 w-5" />
                                    <h2 className="font-semibold">판단 결과</h2>
                                </div>
                                {result.canCalculate ? (
                                    <div className="space-y-2 break-keep">
                                        <div className="text-xl font-bold text-white">
                                            {recommendationLabel}
                                        </div>
                                        <p className="text-sm leading-relaxed text-gray-400">
                                            {result.diff === 0 ? "목표 보석 구매가와 1회 합성 비용의 차이가 없습니다." : result.isSynthesisCheaper
                                                ? `바로 구매보다 합성 비용이 ${formatGold(Math.abs(result.diff))} G 저렴합니다.`
                                                : `합성보다 바로 구매가 ${formatGold(Math.abs(result.diff))} G 저렴합니다.`}
                                        </p>
                                    </div>
                                ) : (
                                    <p className="break-keep text-sm leading-relaxed">
                                        {recommendationLabel}. 목표 보석과 하위 보석의 가격이 모두 있어야 비교할 수 있습니다.
                                    </p>
                                )}
                            </div>
                        </section>

                    </main>
                </div>
            </div>
        </>
    );
}

function ResultCard({
    label,
    value,
    subText,
}: {
    label: string;
    value: string;
    subText: string;
}) {
    return (
        <div className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 sm:rounded-xl sm:border">
            <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-300">{label}</span>
            </div>
            <div className="break-words text-2xl font-bold text-white">{value}</div>
            <p className="mt-2 break-keep text-xs leading-relaxed text-gray-500">{subText}</p>
        </div>
    );
}

function DetailRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-[var(--overlay-ink)]/5 bg-[var(--surface-0f1014)] px-4 py-3">
            <span className="break-keep text-sm text-gray-400">{label}</span>
            <span className="shrink-0 text-sm font-bold text-gray-100">{value}</span>
        </div>
    );
}
