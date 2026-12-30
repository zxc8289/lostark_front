"use client";

import Image from "next/image";
import { MATERIAL_ICONS, raidMaterials } from "@/app/lib/calculators/bonus-materials";
import RaidDifficultyPicker from "@/app/components/RaidDifficultyPicker";

import { difficultyTone, difficultyStyles as DIFF } from "@/app/lib/tasks/raid-display";
import ToolMethodNote from "@/app/components/ToolMethodNote";
import HelpDisclosure from "@/app/components/HelpDisclosure";
import RaidDataStatus from "@/app/components/RaidDataStatus";

import { useMemo, useState, useEffect } from "react";
import {
    Check,
    BookOpen,
    PackageOpen,
    Coins,
} from "lucide-react";

import { isRaidBonusAvailable, isRaidGoldEligible } from "@/app/lib/tasks/raid-reward-policy";
import { isWinterRaid, raidDifficultyLabel, DifficultyKey, raidInformation, RaidKind } from "@/server/data/raids";

function RewardList({ gold, boundGold, cost, materials = {} }: {
    gold?: number; boundGold?: number; cost?: number;
    materials?: Record<string, number>;
}) {
    const entries = cost === undefined
        ? [["거골", gold ?? 0, "text-yellow-400"], ["귀속 골드", boundGold ?? 0, "text-[#7C88FF]"]] as const
        : [["더보기 골드", cost, "text-[#FF8585]"]] as const;
    return (
        <div className="flex flex-wrap gap-2">
            {entries.map(([label, value, color]) => (
                <div key={label} className={`flex items-center gap-1.5 bg-[var(--surface-0f1014)] border px-2 py-1.5 rounded-md ${cost === undefined ? "border-[var(--overlay-ink)]/10" : "border-[#FF8585]/30"}`}>
                    <Coins className={`w-4 h-4 drop-shadow-md ${color}`} />
                    <span className="text-[13px] font-medium text-gray-300">{label}</span>
                    <span className={`text-[13px] font-bold ${color}`}>{value.toLocaleString()}</span>
                </div>
            ))}
            {Object.entries(materials).map(([name, amount]) => (
                <div key={name}
                    className="flex items-center gap-1.5 bg-[var(--surface-0f1014)] border border-[var(--overlay-ink)]/10 px-2 py-1.5 rounded-md">
                    <Image src={MATERIAL_ICONS[name]} alt="" width={20} height={20} className="w-5 h-5 object-contain drop-shadow-md" />
                    <span className="text-[13px] font-medium text-gray-300">{name}</span>
                    <span className="text-[13px] font-bold text-indigo-400">x{amount.toLocaleString("ko-KR")}</span>
                </div>
            ))}
        </div>
    );
}

export default function RaidInfoPage() {
    const categories = useMemo(() => {
        const kinds = new Set<RaidKind>();
        Object.values(raidInformation).forEach((data) => kinds.add(data.kind));
        return Array.from(kinds);
    }, []);

    const [category, setCategory] = useState<RaidKind>("그림자");

    const availableRaids = useMemo(() => {
        return Object.keys(raidInformation).filter(
            (raidName) => raidInformation[raidName].kind === category
        );
    }, [category]);

    const [act, setAct] = useState<string>(availableRaids[0]);
    const [diff, setDiff] = useState<DifficultyKey>("노말");

    const handleCategoryChange = (cat: RaidKind) => {
        setCategory(cat);

        const newAvailableRaids = Object.keys(raidInformation).filter(
            (raidName) => raidInformation[raidName].kind === cat
        );

        const firstAct = newAvailableRaids[0];
        setAct(firstAct);

        const firstDiff = Object.keys(
            raidInformation[firstAct].difficulty
        )[0] as DifficultyKey;

        setDiff(firstDiff);
    };

    useEffect(() => {
        if (!raidInformation[act]) return;

        const availableDiffs = Object.keys(
            raidInformation[act].difficulty
        ) as DifficultyKey[];

        if (!availableDiffs.includes(diff)) {
            setDiff(availableDiffs[0]);
        }
    }, [act, diff]);

    const currentRaidData = raidInformation[act];
    const hasGoldReward = isRaidGoldEligible(act);
    const hasBonusReward = isRaidBonusAvailable(act);

    const availableDiffs = currentRaidData
        ? (Object.keys(currentRaidData.difficulty) as DifficultyKey[])
        : [];

    const currentDiffData = currentRaidData?.difficulty[diff];
    const rows = (currentDiffData?.gates ?? []).map(gate => ({
        ...gate, materials: raidMaterials(act, diff, gate.index),
    }));
    const totals = raidMaterials(act, diff);

    const getDiffLabel = (raid: string, d: DifficultyKey) => {
        return raidDifficultyLabel(raid, d);
    };

    const totalBonusCost = useMemo(() => {
        return rows.reduce((sum, row) => sum + (row.bonusCost || 0), 0);
    }, [rows]);

    return (
        <div className="w-full text-white py-8 sm:py-12 min-h-screen">
            <div className="mx-auto max-w-[1400px] space-y-4">
                <div className="relative pb-7 px-4 sm:px-0">
                    <div className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div className="space-y-2">
                            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5B69FF]">
                                <BookOpen className="h-4 w-4" strokeWidth={2.5} />
                                <span>레이드 도감</span>
                            </div>

                            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                                레이드 보상 정보
                            </h1>

                            <p className="text-sm text-gray-400 max-w-2xl leading-relaxed break-keep">
                                관문별 골드와 더보기 비용을 한눈에 비교해보세요.
                            </p>
                        </div>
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
                                        {categories.map((cat) => (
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

                                <RaidDifficultyPicker raid={act} options={availableDiffs} selected={diff} onSelect={setDiff} />

                                <div className="space-y-2">
                                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                                        레이드 선택
                                    </label>

                                    <div className="grid grid-cols-2 gap-2">
                                        {availableRaids.map((a) => {
                                            const isActive = act === a;

                                            return (
                                                <button
                                                    key={a}
                                                    onClick={() => setAct(a)}
                                                    className={`relative flex items-center justify-center py-2 px-3 text-sm font-bold rounded-lg border transition-all ${isActive
                                                        ? "bg-[#5B69FF]/15 border-[#5B69FF]/30 text-white"
                                                        : "bg-transparent border-[var(--overlay-ink)]/5 text-gray-500 hover:bg-[var(--overlay-ink)]/5 hover:text-gray-300"
                                                        }`}
                                                >
                                                    <span className="truncate">{a}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </section>

                        <HelpDisclosure title="사용법">
                            <ol className="space-y-2 text-[13px] leading-relaxed text-gray-400 break-keep">
                                <li>1. 왼쪽에서 레이드 카테고리를 선택합니다.</li>
                                <li>2. 난이도와 레이드를 선택합니다.</li>
                                <li>3. 상단에서 입장 조건과 골드 보상을 확인합니다.</li>
                                <li>4. 표에서 관문별 골드와 더보기 비용을 비교합니다.</li>
                                <li>5. 총합 행에서 전체 보상량을 한 번에 확인합니다.</li>
                            </ol>
                        </HelpDisclosure>
                    </div>

                    <div className="space-y-4 sm:space-y-5">
                        {currentDiffData?.pending ? <section className="space-y-3 rounded-xl bg-[var(--surface-16181d)] p-6">
                            <h2 className="text-lg font-bold">{act} · {getDiffLabel(act, diff)}</h2>
                            <p className="text-sm text-gray-400">보상 미등록</p>
                        </section> : <>
                        {!isWinterRaid(act) && <p className="p-4 text-sm text-amber-300">카드·명예 보상 · 골드 및 더보기 없음</p>}
                        <section className="bg-[var(--surface-16181d)] rounded-none sm:rounded-xl border-y sm:border border-[var(--overlay-ink)]/5 px-5 py-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                            <div className="flex items-center gap-3">
                                <div
                                    className={`px-3 py-2 rounded-lg flex items-center justify-center text-sm font-bold ${DIFF[difficultyTone(diff)]?.badge}`}
                                >
                                    {getDiffLabel(act, diff)}
                                </div>

                                <div>
                                    <div className="text-sm text-gray-400 flex items-center gap-2">
                                        {act}
                                    </div>

                                    <div className="text-white font-bold text-lg">
                                        {hasGoldReward ? "총 보상 합계" : "입장 조건"}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center gap-x-4 sm:gap-x-6 gap-y-3 text-right ml-auto sm:ml-0 self-end sm:self-auto flex-wrap justify-end">
                                <dl className="flex basis-full sm:basis-auto justify-end gap-4 sm:gap-6 whitespace-nowrap">
                                    {currentDiffData?.entryCombatPower !== undefined ? (
                                        <div>
                                            <dt className="text-xs text-gray-500">입장 전투력</dt>
                                            <dd className="text-gray-200 font-medium text-lg">{currentDiffData.entryCombatPower.toLocaleString("ko-KR")}</dd>
                                        </div>
                                    ) : currentDiffData && (
                                        <div>
                                            <dt className="text-xs text-gray-500">입장 레벨</dt>
                                            <dd className="text-gray-200 font-medium text-lg">
                                                {currentDiffData.level} <span className="text-xs">Lv</span>
                                            </dd>
                                        </div>
                                    )}
                                </dl>

                                {hasGoldReward && currentDiffData && (
                                    <div>
                                        <div className="text-xs text-gray-500">거골</div>
                                        <div className="text-yellow-400 font-bold text-lg flex items-center justify-end gap-1">
                                            <Coins className="w-4 h-4 text-yellow-500" />
                                            {currentDiffData.gold.toLocaleString()}
                                        </div>
                                    </div>
                                )}

                                {hasGoldReward && currentDiffData && (
                                        <div>
                                            <div className="text-xs text-gray-500">귀속 골드</div>
                                            <div className="text-yellow-400 font-bold text-lg flex items-center justify-end gap-1">
                                                <Coins className="w-4 h-4 text-yellow-500" />
                                                {currentDiffData.boundGold.toLocaleString()}
                                            </div>
                                        </div>
                                    )}

                                {hasBonusReward && totalBonusCost > 0 && (
                                    <div>
                                        <div className="text-xs text-gray-500">더보기 골드</div>
                                        <div className="text-[#FF8585] font-bold text-lg flex items-center justify-end gap-1">
                                            <Coins className="w-4 h-4 text-[#FF8585]" />
                                            {totalBonusCost.toLocaleString()}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>

                        {hasGoldReward && rows.length > 0 && (
                            <div className="rounded-none sm:rounded-xl bg-[var(--surface-16181d)] border-y sm:border border-[var(--overlay-ink)]/5 overflow-hidden shadow-sm">
                                <div className="hidden md:block overflow-x-auto custom-scrollbar">
                                    <table className="w-full text-left border-collapse min-w-[700px]">
                                        <thead>
                                            <tr className="border-b border-[var(--overlay-ink)]/10 text-[13px] font-bold text-gray-400 bg-[var(--surface-121318)] uppercase tracking-wider">
                                                <th className="py-4 px-5 whitespace-nowrap border-r border-[var(--overlay-ink)]/5 w-[10%] text-center">
                                                    관문
                                                </th>
                                                <th className="py-4 px-5 whitespace-nowrap border-r border-[var(--overlay-ink)]/5 w-[45%] text-center text-[#7C88FF]">
                                                    클리어 보상
                                                </th>
                                                <th className="py-4 px-5 whitespace-nowrap border-r border-[var(--overlay-ink)]/5 w-[45%] text-center text-[#7C88FF]">
                                                    더보기 보상
                                                </th>
                                            </tr>
                                        </thead>

                                        <tbody className="text-[13.5px]">
                                            {rows.map((row) => (
                                                <tr
                                                    key={row.index}
                                                    className="transition-colors border-b border-[var(--overlay-ink)]/5 hover:bg-[var(--overlay-ink)]/[0.01]"
                                                >
                                                    <td className="py-5 px-5 font-bold text-gray-200 whitespace-nowrap border-r border-[var(--overlay-ink)]/5 text-center align-middle">
                                                        {row.name}
                                                    </td>

                                                    <td className="py-5 px-5 align-top border-r border-[var(--overlay-ink)]/5">
                                                        <RewardList gold={row.gold} boundGold={row.boundGold} materials={row.materials.clear} />
                                                    </td>

                                                    <td className="py-5 px-5 align-top">
                                                        <RewardList cost={row.bonusCost} materials={row.materials.bonus} />
                                                    </td>
                                                </tr>
                                            ))}

                                            <tr className="border-t border-[var(--overlay-ink)]/5">
                                                <td className="py-5 px-5 font-bold text-gray-200 whitespace-nowrap border-r border-[var(--overlay-ink)]/5 text-center align-middle">
                                                    총합
                                                </td>

                                                <td className="py-5 px-5 align-top border-r border-[var(--overlay-ink)]/5">
                                                    <RewardList gold={currentDiffData?.gold} boundGold={currentDiffData?.boundGold} materials={totals.clear} />
                                                </td>

                                                <td className="py-5 px-5 align-top">
                                                    <RewardList cost={totalBonusCost} materials={totals.bonus} />
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>

                                <div className="md:hidden flex flex-col divide-y divide-[var(--overlay-ink)]/5">
                                    {rows.map((row) => (
                                        <div
                                            key={row.index}
                                            className="p-4 sm:p-5 space-y-4 hover:bg-[var(--overlay-ink)]/[0.01] transition-colors"
                                        >
                                            <div className="flex items-center justify-between border-b border-[var(--overlay-ink)]/5 pb-3">
                                                <span className="font-bold text-gray-200 text-base">
                                                    {row.name}
                                                </span>
                                            </div>

                                            <div className="space-y-4">
                                                <div>
                                                    <div className="text-[12px] font-bold text-[#7C88FF] mb-2 flex items-center gap-1.5">
                                                        <PackageOpen className="w-3.5 h-3.5" />
                                                        클리어 보상
                                                    </div>
                                                    <RewardList gold={row.gold} boundGold={row.boundGold} materials={row.materials.clear} />
                                                </div>

                                                <div className="pt-2">
                                                    <div className="text-[12px] font-bold text-[#FF8585] mb-2 flex items-center gap-1.5">
                                                        <PackageOpen className="w-3.5 h-3.5" />
                                                        더보기 보상
                                                    </div>
                                                    <RewardList cost={row.bonusCost} materials={row.materials.bonus} />
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    <div className="p-4 sm:p-5 space-y-4 border-t border-[var(--overlay-ink)]/5">
                                        <div className="flex items-center justify-between border-b border-[var(--overlay-ink)]/5 pb-3">
                                            <span className="font-bold text-gray-200 text-base flex items-center gap-2">
                                                총합
                                            </span>
                                        </div>

                                        <div className="space-y-4">
                                            <div>
                                                <div className="text-[12px] font-bold text-[#7C88FF] mb-2 flex items-center gap-1.5">
                                                    <PackageOpen className="w-3.5 h-3.5" />
                                                    총 클리어 보상
                                                </div>

                                                <RewardList gold={currentDiffData?.gold} boundGold={currentDiffData?.boundGold} materials={totals.clear} />
                                            </div>

                                            <div className="pt-2">
                                                <div className="text-[12px] font-bold text-[#FF8585] mb-2 flex items-center gap-1.5">
                                                    <PackageOpen className="w-3.5 h-3.5" />
                                                    총 더보기 보상
                                                </div>

                                                <RewardList cost={totalBonusCost} materials={totals.bonus} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                    <div className="mt-6 space-y-4">
                            <HelpDisclosure title="보상표 읽는 방법">
                                <div className="space-y-3">
                                    <p>클리어 보상은 기본 보상이며, 더보기 보상은 골드를 추가로 사용해 받는 재료입니다. 총합 행은 선택한 난이도의 전체 관문을 합산합니다.</p>
                                    <p>귀속 골드는 거골과 나눠 확인하세요. 실제 사용처와 더보기 할인은 게임 내 표시를 기준으로 판단합니다.</p>
                                </div>
                            </HelpDisclosure>
                            <ToolMethodNote tool="raid" className="" />
                            <RaidDataStatus raid={act} difficulty={diff} />
                        </div>
                    </>}
                    </div>
                </div>
            </div>
        </div>
    );
}
