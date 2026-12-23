"use client";

import { difficultyTone, difficultyStyles as DIFF } from "@/app/lib/tasks/raid-display";
import ToolMethodNote from "@/app/components/ToolMethodNote";
import HelpDisclosure from "@/app/components/HelpDisclosure";
import RaidDataStatus from "@/app/components/RaidDataStatus";

import { useMemo, useState, useEffect } from "react";
import {
    Check,
    BookOpen,
    Coins,
} from "lucide-react";

import { isRaidBonusAvailable, isRaidGoldEligible } from "@/app/lib/tasks/raid-reward-policy";
import { isWinterRaid, raidDifficultyLabel, DifficultyKey, raidInformation, RaidKind } from "@/server/data/raids";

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
    const rows = currentDiffData?.gates || [];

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

                                <div className="space-y-2">
                                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                                        난이도
                                    </label>

                                    <div className="grid grid-cols-3 gap-2 p-1 bg-[var(--surface-121318)] rounded-lg border border-[var(--overlay-ink)]/5">
                                        {availableDiffs.map((d) => (
                                            <button
                                                key={d}
                                                onClick={() => setDiff(d)}
                                                className={`py-2 rounded-md text-sm font-bold transition-all border ${diff === d
                                                    ? DIFF[difficultyTone(d)].check
                                                    : `bg-[var(--surface-1b222d)] text-gray-400 border-transparent ${DIFF[difficultyTone(d)].hover}`
                                                    }`}
                                            >
                                                {getDiffLabel(act, d)}
                                            </button>
                                        ))}
                                    </div>
                                </div>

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
                                <li>3. 상단에서 입장 레벨과 골드 보상을 확인합니다.</li>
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

                            <div className="flex items-center gap-6 text-right ml-auto sm:ml-0 self-end sm:self-auto flex-wrap justify-end">
                                <div>
                                    <div className="text-xs text-gray-500">입장 레벨</div>
                                    <div className="text-gray-200 font-medium text-lg">
                                        {currentDiffData?.entryCombatPower && <span className="text-sm">전투력 {currentDiffData.entryCombatPower} · </span>}{currentDiffData?.level} <span className="text-xs">Lv</span>
                                    </div>
                                </div>

                                {hasGoldReward && currentDiffData?.gold !== undefined && currentDiffData.gold > 0 && (
                                    <div>
                                        <div className="text-xs text-gray-500">거래 가능 골드</div>
                                        <div className="text-yellow-400 font-bold text-lg flex items-center justify-end gap-1">
                                            <Coins className="w-4 h-4 text-yellow-500" />
                                            {currentDiffData.gold.toLocaleString()}
                                        </div>
                                    </div>
                                )}

                                {hasGoldReward && currentDiffData?.boundGold !== undefined &&
                                    currentDiffData.boundGold > 0 && (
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

                        {hasGoldReward && currentDiffData && (
                        <div className="overflow-x-auto bg-[var(--surface-16181d)] sm:rounded-xl border-y sm:border border-[var(--overlay-ink)]/5">
                            <table className="w-full text-center text-xs sm:text-sm">
                                <thead className="bg-[var(--surface-121318)] text-gray-400">
                                    <tr>{["관문", "거래 가능", "귀속", "더보기 비용"].map(title =>
                                        <th key={title} className="px-1 py-4 font-bold">{title}</th>)}</tr>
                                </thead>
                                <tbody>
                                    {[...rows, { name: "총합", gold: currentDiffData.gold, boundGold: currentDiffData.boundGold, bonusCost: totalBonusCost }].map(row =>
                                        <tr key={row.name} className="border-t border-[var(--overlay-ink)]/5 last:font-bold">
                                            <th className="px-1 py-4">{row.name}</th>
                                            <td className="text-amber-300">{row.gold.toLocaleString()} G</td>
                                            <td className="text-blue-300">{row.boundGold.toLocaleString()} G</td>
                                            <td className="text-[#FF8585]">{row.bonusCost.toLocaleString()} G</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div className="mt-6 space-y-4">
                            <HelpDisclosure title="보상표 읽는 방법">
                                <div className="space-y-3">
                                    <p>클리어 보상은 기본 보상이며, 더보기 보상은 골드를 추가로 사용해 받는 재료입니다. 총합 행은 선택한 난이도의 전체 관문을 합산합니다.</p>
                                    <p>귀속 골드는 거래 가능 골드와 나눠 확인하세요. 실제 사용처와 더보기 할인은 게임 내 표시를 기준으로 판단합니다.</p>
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
