"use client";

import RaidDifficultyPicker from "@/app/components/RaidDifficultyPicker";

import { difficultyTone, difficultyStyles as DIFF_STYLE } from "@/app/lib/tasks/raid-display";
import { isRaidBonusAvailable } from "@/app/lib/tasks/raid-reward-policy";

import Link from "next/link";
import { summarizeRewardValue } from "@/app/lib/calculators/reward-value";
import RaidDataStatus from "@/app/components/RaidDataStatus";
import ToolMethodNote from "@/app/components/ToolMethodNote";
import HelpDisclosure from "@/app/components/HelpDisclosure";

import React, { useMemo, useState, useEffect } from "react";
import {
    PackageOpen,
    Check,
    TrendingUp,
    TrendingDown,
    RefreshCw,

} from "lucide-react";
import Image from "next/image";
import { BONUS_MATERIALS, MATERIAL_ICONS, raidMaterials } from "@/app/lib/calculators/bonus-materials";
import { raidDifficultyLabel, DifficultyKey, raidInformation, RaidKind } from "@/server/data/raids";

const BONUS_RAIDS = Object.keys(raidInformation).filter((raidName) => isRaidBonusAvailable(raidName));
const CATEGORIES = Array.from(new Set(BONUS_RAIDS.map((raidName) => raidInformation[raidName].kind)));
const INITIAL_RAID = BONUS_RAIDS[0];
const INPUT_KEY = "loacheck_bonus_inputs_20261223";

export default function MoreRewardCalculatorPage() {
    const [category, setCategory] = useState<RaidKind>(raidInformation[INITIAL_RAID]?.kind ?? "카제로스");
    const [raid, setRaid] = useState<string>(INITIAL_RAID);
    const [diff, setDiff] = useState<DifficultyKey>("노말");

    const [marketPrices, setMarketPrices] = useState<Record<string, number>>({});
    const [isFetchingPrices, setIsFetchingPrices] = useState<boolean>(false);
    const [priceStatus, setPriceStatus] = useState("시세 조회 전입니다.");
    const [priceUpdatedAt, setPriceUpdatedAt] = useState<string | null>(null);

    const [editGate, setEditGate] = useState<string | null>(null);
    const [values, setValues] = useState<Record<string, string>>({});
    const [excludedItems, setExcludedItems] = useState<Set<string>>(new Set());
    const [isMounted, setIsMounted] = useState(false);



    const availableRaids = useMemo(
        () =>
            BONUS_RAIDS.filter(
                (k) => raidInformation[k].kind === category
            ),
        [category]
    );

    const availableDiffs = useMemo(() => {
        const info = raidInformation[raid];
        return info ? (Object.keys(info.difficulty) as DifficultyKey[]) : [];
    }, [raid]);

    const gates = useMemo(
        () => raidInformation[raid]?.difficulty[diff]?.gates || [],
        [raid, diff]
    );

    const handleCategoryChange = (cat: RaidKind) => {
        setCategory(cat);

        const firstRaid = BONUS_RAIDS.find(
            (k) => raidInformation[k].kind === cat
        );

        if (firstRaid) {
            handleRaidChange(firstRaid);
        }
    };

    const handleRaidChange = (r: string) => {
        setRaid(r);

        const diffs = Object.keys(
            raidInformation[r].difficulty
        ) as DifficultyKey[];

        if (!diffs.includes(diff) && diffs.length > 0) {
            setDiff(diffs[0]);
        }
    };

    const toggleExcludeItem = (gateKey: string, itemName: string) => {
        const excludeKey = `${gateKey}-${itemName}`;

        setExcludedItems((prev) => {
            const newSet = new Set(prev);

            if (newSet.has(excludeKey)) {
                newSet.delete(excludeKey);
            } else {
                newSet.add(excludeKey);
            }

            return newSet;
        });
    };

    const fmt = (v: number) => Math.floor(v).toLocaleString();

    const fetchMarketPrices = async () => {
        setIsFetchingPrices(true);
        setPriceStatus("시세를 불러오는 중입니다.");

        try {
            const response = await fetch("/api/lostark/lostark-market");

            if (!response.ok) {
                throw new Error("시세 불러오기 실패");
            }

            const data = await response.json();
            const validPrices = Object.fromEntries(Object.entries(data.prices ?? {}).filter(([, value]) => typeof value === "number" && Number.isFinite(value) && value > 0)) as Record<string, number>;
            if (!Object.keys(validPrices).length) throw new Error("조회된 가격 없음");
            setMarketPrices(validPrices);
            const at = data.updatedAt;
            setPriceUpdatedAt(at && Number.isFinite(Date.parse(at)) ? at : null);
            setPriceStatus("조회된 재료 가격을 반영했습니다. 가격 없는 재료는 평가에서 빠집니다.");
        } catch (error) {
            console.error(error);
            setPriceStatus("시세 조회에 실패했습니다. 표시된 가격이 있다면 이전 조회값입니다. 다시 갱신해 주세요.");
        } finally {
            setIsFetchingPrices(false);
        }
    };

    useEffect(() => {
        fetchMarketPrices();
    }, []);

    useEffect(() => {
        if (isMounted) {
            try { localStorage.setItem(INPUT_KEY, JSON.stringify(values)); } catch {}
        }
    }, [values, isMounted]);

    const getDiffLabel = (raid: string, d: DifficultyKey) => {
        return raidDifficultyLabel(raid, d);
    };

    useEffect(() => {
        setIsMounted(true);
        try {
            const parsed = JSON.parse(localStorage.getItem(INPUT_KEY) || "{}");
            if (parsed && typeof parsed === "object") setValues(parsed);
        } catch {}

        const savedItems = localStorage.getItem("loacheck_more_reward_excluded");

        if (savedItems) {
            try {
                const parsed = JSON.parse(savedItems);

                if (Array.isArray(parsed)) {
                    setExcludedItems(new Set(parsed));
                }
            } catch (error) {
                console.error("Failed to load excluded items:", error);
            }
        }
    }, []);

    useEffect(() => {
        if (isMounted) {
            localStorage.setItem(
                "loacheck_more_reward_excluded",
                JSON.stringify(Array.from(excludedItems))
            );
        }
    }, [excludedItems, isMounted]);

    // if (!isMounted) {
    //     return <div className="min-h-screen bg-[var(--surface-111217)]" />;
    // }

    return (
        <div className="-mx-4 sm:mx-0 space-y-6 animate-in fade-in duration-300">
            <div className="mx-auto max-w-[1400px] space-y-4">
                <div className="relative pb-7 px-4 sm:px-0">
                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B69FF]">
                            <PackageOpen className="h-4 w-4" strokeWidth={2.5} />
                            <span>보상 분석 도구</span>
                        </div>

                        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                            더보기 효율 계산기
                        </h1>

                        <p className="text-sm text-gray-400 max-w-2xl leading-relaxed break-keep">
                            조회한 거래소 시세를 반영하여 더보기 보상 가치를 계산합니다.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 sm:gap-6 items-start">
                    <div className="space-y-4">
                        <section className="rounded-none sm:rounded-xl bg-[var(--surface-16181d)] border-y sm:border border-[var(--overlay-ink)]/5 overflow-hidden shadow-sm">
                            <div className="px-5 py-4 border-b border-[var(--overlay-ink)]/5">
                                <h2 className="font-semibold text-white flex items-center gap-2">
                                    <span className="w-1 h-4 bg-indigo-500 rounded-full" />
                                    레이드 설정
                                </h2>
                            </div>

                            <div className="p-5 space-y-6">
                                <div className="space-y-2">
                                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                                        카테고리
                                    </label>

                                    <div className="flex flex-col border border-[var(--overlay-ink)]/5 rounded-lg overflow-hidden">
                                        {CATEGORIES.map((cat) => (
                                            <button
                                                key={cat}
                                                onClick={() => handleCategoryChange(cat)}
                                                className={`flex w-full items-center gap-3 px-4 py-3 transition-colors border-b border-[var(--overlay-ink)]/5 last:border-b-0 ${category === cat
                                                    ? "bg-[#5B69FF]/15 text-white"
                                                    : "text-gray-400 hover:bg-[var(--overlay-ink)]/5 hover:text-gray-200"
                                                    }`}
                                            >
                                                <div
                                                    className={`flex items-center justify-center w-4 h-4 ${category === cat
                                                        ? "text-[#5B69FF]"
                                                        : "text-transparent"
                                                        }`}
                                                >
                                                    <Check className="h-4 w-4" strokeWidth={3} />
                                                </div>

                                                <span className="text-sm font-bold">{cat}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <RaidDifficultyPicker raid={raid} options={availableDiffs} selected={diff} onSelect={setDiff} />

                                <div className="space-y-2">
                                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                                        레이드 선택
                                    </label>

                                    <div className="grid grid-cols-2 gap-2">
                                        {availableRaids.map((a) => (
                                            <button
                                                key={a}
                                                onClick={() => handleRaidChange(a)}
                                                className={`relative flex items-center justify-center py-2 px-3 text-sm font-bold rounded-lg border transition-all ${raid === a
                                                    ? "bg-[#5B69FF]/15 border-[#5B69FF]/30 text-white"
                                                    : "bg-transparent border-[var(--overlay-ink)]/5 text-gray-500 hover:bg-[var(--overlay-ink)]/5 hover:text-gray-300"
                                                    }`}
                                            >
                                                <span className="truncate">{a}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </section>

                        <HelpDisclosure title="사용법">
                            <ol className="space-y-2 text-[13px] leading-relaxed text-gray-400 break-keep">
                                <li>1. 카테고리, 레이드, 난이도를 선택합니다.</li>
                                <li>2. 관문별 더보기 재료를 확인하고 필요하면 수량과 단가를 수정합니다.</li>
                                <li>3. 최신 시세 갱신 버튼으로 거래소 기준을 업데이트합니다.</li>
                                <li>4. 필요 없는 재료는 클릭해서 계산에서 제외합니다.</li>
                                <li>5. 가격 누락과 재료 필요도를 확인한 뒤 평가 차액을 비교합니다.</li>
                            </ol>
                        </HelpDisclosure>
                    </div>

                    <div className="space-y-4 sm:space-y-5">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between bg-[var(--surface-16181d)] rounded-none sm:rounded-xl border-y sm:border border-[var(--overlay-ink)]/5 p-4 sm:px-5 shadow-sm">
                                <div className="space-y-1">
                                    <span className="font-semibold text-gray-200">
                                        거래소 시세 조회 상태
                                    </span>
                                    <p className="text-xs text-gray-500 break-keep">
                                        재료 가격은 API로 불러온 거래소 기준값을 사용합니다.
                                        귀속 재료의 구매 대체 가치이며 판매 수익이 아닙니다.
                                    </p>
                                    <p role="status" className="text-xs leading-6 text-gray-400">{priceStatus}{priceUpdatedAt && <> · 가격 조회 {new Date(priceUpdatedAt).toLocaleString("ko-KR", {timeZone: "Asia/Seoul"})} KST</>}
                                    </p>
                                </div>

                                <button
                                    onClick={fetchMarketPrices}
                                    disabled={isFetchingPrices}
                                    className="flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#5B69FF] hover:bg-[#4a56d9] rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <RefreshCw
                                        className={`w-3.5 h-3.5 ${isFetchingPrices ? "animate-spin" : ""
                                            }`}
                                    />
                                    {isFetchingPrices ? "시세 갱신 중..." : "최신 시세 갱신"}
                                </button>
                            </div>

                            </div>
                        {gates.length > 0 ? (
                            <div className="grid gap-4 sm:grid-cols-1 xl:grid-cols-2">
                                {gates.map((g) => {
                                    const gateKey = `${raid}-${diff}-${g.index}`;
                                const { bonus } = raidMaterials(raid, diff, g.index);
                                const editing = editGate === gateKey;
                                const names = new Set([...Object.keys(bonus), ...BONUS_MATERIALS, "기타 재료 합계"]);
                                const calculatedItems = Array.from(names).map(name => {
                                    const countKey = gateKey + "-" + name;
                                    const priceKey = "price-" + name;
                                    const other = name === "기타 재료 합계";
                                    const unitPrice = other ? 1 : Number(values[priceKey] || marketPrices[name]) || 0;
                                    const count = Number(values[countKey] || bonus[name]) || 0;
                                    return {
                                        name, countKey, priceKey, other, count, unitPrice,
                                        itemTotalValue: unitPrice * count, isExcluded: excludedItems.has(countKey),
                                    };
                                }).filter(item => editing || item.name in bonus || item.count > 0);
                                const included = calculatedItems.filter(item => item.count > 0 && !item.isExcluded);
                                const valuation = summarizeRewardValue(included, g.bonusCost);
                                const { totalValue } = valuation;
                                const ready = included.length > 0 && valuation.canCalculate;
                                const netProfit = valuation.difference;
                                    const isProfitable = netProfit >= 0;
                                    const isPartial = !ready || valuation.missingCount > 0;

                                    return (
                                        <div
                                            key={gateKey}
                                            className={`relative flex flex-col gap-4 rounded-none sm:rounded-xl border-y sm:border p-5 shadow-sm transition-all ${isPartial ? "bg-[var(--surface-16181d)] border-[var(--overlay-ink)]/5 hover:border-[var(--overlay-ink)]/10" : isProfitable
                                                ? "bg-[var(--surface-16181d)] border-[var(--overlay-ink)]/5 hover:border-indigo-500/30"
                                                : "bg-[var(--surface-16181d)] border-[var(--overlay-ink)]/5 hover:border-red-500/30"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between border-b border-[var(--overlay-ink)]/5 pb-3 gap-3">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div
                                                        className={`px-2 py-1 rounded-md text-[11px] font-bold shrink-0 ${DIFF_STYLE[difficultyTone(diff)]?.badge}`}
                                                    >
                                                        {getDiffLabel(raid, diff)}
                                                    </div>
                                                    <span className="font-semibold text-gray-200 truncate">
                                                        {g.name}
                                                    </span>
                                                </div>

                                                <div className="text-sm font-bold text-gray-400 shrink-0">
                                                    더보기 비용{" "}
                                                    <span className="text-white">
                                                        {fmt(g.bonusCost)} G
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="space-y-2">
                                            <div className="flex justify-between items-center gap-2">
                                                <span className="text-[11px] font-bold text-gray-500">
                                                    더보기 획득 재료 <span className="font-normal text-gray-500">(클릭 시 제외)</span>
                                                </span>
                                                <button type="button" aria-expanded={editGate === gateKey}
                                                    className="text-xs text-[#A6AEFF] hover:underline"
                                                    onClick={() => setEditGate(editGate === gateKey ? null : gateKey)}>
                                                    {editGate === gateKey ? "완료" : "수량 · 단가 수정"}
                                                </button>
                                            </div>

                                            <div className="bg-[var(--surface-0f1014)] rounded-lg border border-[var(--overlay-ink)]/5 p-3 space-y-2">
                                                {calculatedItems.map(item => {
                                                    const icon = MATERIAL_ICONS[item.name];
                                                    return (
                                                        <div key={item.name}>
                                                            <button type="button" aria-pressed={!item.isExcluded}
                                                                onClick={() => toggleExcludeItem(gateKey, item.name)}
                                                                className={`flex w-[calc(100%+0.75rem)] justify-between items-center gap-2 text-xs p-1.5 -mx-1.5 rounded transition-colors hover:bg-[var(--overlay-ink)]/5 ${item.isExcluded ? "opacity-40 line-through" : ""}`}>
                                                                <span className="flex items-center gap-1.5 min-w-0 text-gray-300">
                                                                    {icon ? <Image src={icon} alt="" width={16} height={16} className="w-4 h-4 object-contain shrink-0" />
                                                                        : <PackageOpen className="w-4 h-4 text-gray-500 shrink-0" />}
                                                                    <span className="truncate">{item.name}</span>
                                                                    {!item.other && <span className="text-gray-500">x{item.count.toLocaleString()}</span>}
                                                                </span>
                                                                <span className="text-gray-400 shrink-0">{fmt(item.itemTotalValue)} G</span>
                                                            </button>
                                                            {editing && (
                                                                <div className="grid grid-cols-2 gap-2 pb-1 text-xs text-gray-400">
                                                                    {[item.countKey, ...(item.other ? [] : [item.priceKey])].map(key => {
                                                                        const price = key === item.priceKey;
                                                                        const label = price ? "단가(G)" : item.other ? "합계(G)" : "수량";
                                                                        return (
                                                                            <label className="flex min-w-0 items-center gap-1 whitespace-nowrap" key={key}>
                                                                                {label}
                                                                                <input inputMode={price ? "decimal" : "numeric"}
                                                                                    aria-label={g.name + " " + item.name + " " + label}
                                                                                    className="w-full min-w-0 rounded bg-[var(--surface-1b222d)] p-1.5 text-right text-white"
                                                                                    placeholder={String(price ? marketPrices[item.name] ?? 0 : bonus[item.name] ?? 0)}
                                                                                    value={values[key] ?? ""}
                                                                                    onChange={event => {
                                                                                        const value = event.target.value;
                                                                                        if ((price ? /^\d*\.?\d*$/ : /^\d*$/).test(value) && (value === "." || Number.isFinite(Number(value)))) {
                                                                                            setValues(prev => ({ ...prev, [key]: value }));
                                                                                        }
                                                                                    }} />
                                                                            </label>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                    <div
                                                className={`mt-auto pt-3 border-t flex items-center justify-between ${isPartial ? "border-[var(--overlay-ink)]/10" : isProfitable
                                                    ? "border-indigo-500/20"
                                                    : "border-red-500/20"
                                                    }`}
                                            >
                                                <div className="flex flex-col">
                                                    <span className="text-[11px] text-gray-400 font-medium">
                                                        확인된 재료 가치 {ready ? `${fmt(totalValue)} G` : "0 G"}
                                                    </span>

                                                    <span
                                                        className={`text-sm font-bold flex items-center gap-1 ${isPartial ? "text-gray-400" : isProfitable
                                                            ? "text-indigo-400"
                                                            : "text-red-400"
                                                            }`}
                                                    >
                                                        {included.length ? valuation.label : "재료 수량 입력"}
                                                        {ready && valuation.missingCount === 0 && (isProfitable ? (
                                                            <TrendingUp className="w-4 h-4" />
                                                        ) : (
                                                            <TrendingDown className="w-4 h-4" />
                                                        ))}
                                                    </span>
                                                </div>

                                                <div className="text-right">
                                                    <span className="text-[10px] text-gray-500">
                                                        {valuation.missingCount > 0 ? "부분 평가 차액" : "평가 차액"}
                                                    </span>

                                                    <div
                                                        className={`text-xl font-black ${isPartial ? "text-gray-300" : isProfitable
                                                            ? "text-white"
                                                            : "text-red-400"
                                                            }`}
                                                    >
                                                        {ready ? `${isProfitable ? "+" : ""}${fmt(netProfit)} G` : "0 G"}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="py-20 text-center text-gray-500 bg-[var(--surface-16181d)] rounded-none sm:rounded-xl border-y sm:border border-dashed border-[var(--overlay-ink)]/10">
                                해당 레이드의 관문 정보가 없습니다.
                            </div>
                        )}

                        <HelpDisclosure title="재료 평가와 제외 설정">
                            <p>확인된 재료의 수량 × 개당 단가를 합한 뒤 더보기 기본 비용을 뺍니다. 귀속 재료를 직접 사용할 때의 구매 대체 가치이며, 지갑에 들어오는 순수익이 아닙니다.</p>
                            <p>가격 미확인은 거래 불가능하다는 뜻이 아닙니다. 조회 누락·매물 없음·평가 대상 밖일 수 있습니다. 일부 재료만 평가한 값이 음수여도 나머지 보상을 포함한 손해를 확정할 수 없습니다. 쐐기돌·코어 등 성장 보상은 별도로 판단하세요.</p>
                            <p>재료를 누르면 평가에서 제외하거나 포함할 수 있습니다. 주차 캐릭터나 파편이 충분한 캐릭터는 실제 사용할 재료만 남기세요. 제외 설정은 현재 브라우저에 저장됩니다.</p>
                            <Link className="inline-block text-[#A6AEFF] hover:underline" href="/articles/more-reward-efficiency">에기르 노말 성장·주차 캐릭터별 계산 사례 →</Link>
                        </HelpDisclosure>
                        <ToolMethodNote tool="more-reward" className="" />
                        {!raidInformation[raid]?.difficulty[diff]?.pending && <RaidDataStatus raid={raid} difficulty={diff} />}
                    </div>
                </div>
            </div>
        </div>
    );
}
