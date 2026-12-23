"use client";

import { RAID_SORT_OPTIONS, readRaidSortMode } from "@/app/lib/tasks/raid-gates";
import ManualRewards from "./ManualRewards";
import { MAX_GOLD_CHARACTERS, raidRewardPolicy } from "@/app/lib/tasks/raid-reward-policy";

import HelpDisclosure from "@/app/components/HelpDisclosure";
import { useEffect, useMemo, useState } from "react";
import {
    AlertCircle,
    Check,
    Loader2,
    Search,
} from "lucide-react";
import {
    calculateWeeklyGoldRoster,
    getWeeklyGoldRaidOptions,
    recommendWeeklyGoldRaids,
    type WeeklyGoldSortMode,
} from "@/app/lib/calculators/weekly-gold";
import { getRaidDifficultyLabel } from "@/app/lib/tasks/raid-display";

type CharacterForm = {
    id: string;
    name: string;
    itemLevel: string;
    combatPower?: string | number;
    raidIds: string[];
    manualBoundGold?: Record<string, number>;
    earnsGold: boolean;
};

type ApiRosterCharacter = {
    name?: string;
    itemLevel?: string;
    itemLevelNum?: number;
    combatPower?: string | number;
};

const STORAGE_KEY = "loacheck_weekly_gold_calculator_part2";

const formatGold = (value: number) => Math.max(0, Math.floor(value)).toLocaleString();
const parseItemLevel = (value: string) => Number(value.replace(/[^\d.]/g, "")) || 0;

function makeCharacter(index: number): CharacterForm {
    return {
        id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
        name: `캐릭터 ${index}`,
        itemLevel: "1700",
        combatPower: "1250",
        raidIds: [],
        earnsGold: index <= MAX_GOLD_CHARACTERS,
    };
}

function normalizeCharacters(value: unknown): CharacterForm[] {
    if (!Array.isArray(value)) return [makeCharacter(1)];

    const normalized = value
        .map((character, index) => {
            const source = character as Partial<CharacterForm>;
            const raidIds = Array.isArray(source.raidIds)
                ? source.raidIds.filter((id) => typeof id === "string" && id.length > 0)
                : [];

            return {
                id: String(source.id || `${Date.now()}_${index}`),
                name: String(source.name || `캐릭터 ${index + 1}`),
                itemLevel: String(source.itemLevel || "1640"),
                combatPower: typeof source.combatPower === "string" || typeof source.combatPower === "number" ? source.combatPower : undefined,
                raidIds, manualBoundGold: source.manualBoundGold,
                earnsGold: source.earnsGold !== false,
            };
        })
        .slice(0, 12);

    return normalized.length > 0 ? normalized : [makeCharacter(1)];
}

export default function WeeklyGoldCalculatorPage() {
    const raidOptions = useMemo(() => getWeeklyGoldRaidOptions(), []);
    const [characters, setCharacters] = useState<CharacterForm[]>(() => [makeCharacter(1)]);
    const [searchName, setSearchName] = useState("");
    const [isSearchingRoster, setIsSearchingRoster] = useState(false);
    const [searchStatus, setSearchStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [sortMode, setSortMode] = useState<WeeklyGoldSortMode>("trade");
    const [goldLimitEnabled, setGoldLimitEnabled] = useState(true);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                const mode = readRaidSortMode(parsed.sortMode);
                setCharacters(normalizeCharacters(parsed.characters).map((character, index) =>
                    recommend(character, index, mode, parsed.goldLimitEnabled !== false)));
                setSortMode(mode);
                if (typeof parsed.goldLimitEnabled === "boolean") setGoldLimitEnabled(parsed.goldLimitEnabled);
            } else {
                    setCharacters([recommend(makeCharacter(1), 0)]);
            }
        } catch { }

        setLoaded(true);
    }, [raidOptions]);

    useEffect(() => {
        if (!loaded) return;

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ characters, sortMode, goldLimitEnabled }));
        } catch { }
    }, [characters, sortMode, goldLimitEnabled, loaded]);

    const result = useMemo(() => {
        return calculateWeeklyGoldRoster(
            characters.map((character) => ({
                id: character.id,
                name: character.name,
                itemLevel: parseItemLevel(character.itemLevel),
                raidIds: character.raidIds.filter(Boolean), manualBoundGold: character.manualBoundGold,
                earnsGold: character.earnsGold,
            })),
            raidOptions,
            goldLimitEnabled
        );
    }, [characters, goldLimitEnabled, raidOptions]);

    const visibleResults = useMemo(
        () => (goldLimitEnabled ? result.characters.filter((character) => character.earnsGold) : result.characters),
        [goldLimitEnabled, result.characters]
    );

    const loadRosterFromSearch = async () => {
        const trimmed = searchName.trim();
        if (!trimmed || isSearchingRoster) return;

        setIsSearchingRoster(true);
        setSearchStatus(null);

        try {
            const response = await fetch(`/api/lostark/character/${encodeURIComponent(trimmed)}`, {
                cache: "no-store",
            });
            const payload = await response.json();

            if (!response.ok || !Array.isArray(payload?.roster) || payload.roster.length === 0) {
                if (response.status === 429 || payload?.error === "TOO_MANY_REQUESTS") {
                    throw new Error("검색 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.");
                }

                throw new Error("캐릭터 정보를 찾을 수 없습니다.");
            }

            const sortedRoster = [...(payload.roster as ApiRosterCharacter[])].sort((a, b) => {
                const levelA = Number(a.itemLevelNum) || parseItemLevel(a.itemLevel ?? "");
                const levelB = Number(b.itemLevelNum) || parseItemLevel(b.itemLevel ?? "");
                return levelB - levelA;
            });

            const rosterCharacters = sortedRoster
                .map((character, index) => {
                    const itemLevel = Number(character.itemLevelNum) || parseItemLevel(character.itemLevel ?? "");
                    const recommended = recommendWeeklyGoldRaids(itemLevel, raidOptions, sortMode, { combatPower: character.combatPower, boundOnly: index >= MAX_GOLD_CHARACTERS });

                    return {
                        id: `${character.name || "character"}_${index}_${Date.now()}`,
                        name: character.name || `캐릭터 ${index + 1}`,
                        itemLevel: itemLevel > 0 ? String(itemLevel) : "0",
                        combatPower: character.combatPower,
                        raidIds: recommended.map(({ id }) => id),
                        earnsGold: index < MAX_GOLD_CHARACTERS,
                    };
                })
                .filter((character) => parseItemLevel(character.itemLevel) > 0);

            if (rosterCharacters.length === 0) {
                throw new Error("계산할 수 있는 원정대 캐릭터가 없습니다.");
            }

            setCharacters(rosterCharacters);
            setGoldLimitEnabled(true);
            setSearchStatus({
                type: "success",
                text: `${payload.name ?? trimmed} 원정대 ${rosterCharacters.length}명을 불러왔습니다.`,
            });
        } catch (error) {
            setSearchStatus({
                type: "error",
                text: error instanceof Error ? error.message : "원정대 정보를 불러오지 못했습니다.",
            });
        } finally {
            setIsSearchingRoster(false);
        }
    };

    function recommend(character: CharacterForm, index: number, mode = sortMode, limited = goldLimitEnabled) {
        const recommended = recommendWeeklyGoldRaids(parseItemLevel(character.itemLevel), raidOptions, mode, {
            combatPower: character.combatPower,
            boundOnly: limited && (index >= MAX_GOLD_CHARACTERS || !character.earnsGold),
        });
        return { ...character, raidIds: recommended.map(raid => raid.id) };
    }

    function editRequirements(id: string, changes: Partial<CharacterForm>) {
        setCharacters(prev => prev.map((character, index) => character.id === id
            ? recommend({ ...character, ...changes }, index) : character));
    }

    const applyRecommendationAll = () => setCharacters(prev => prev.map((c, i) => recommend(c, i)));

    const reset = () => {
        setCharacters([recommend(makeCharacter(1), 0, "trade", true)]);
        setSortMode("trade");
        setGoldLimitEnabled(true);
    };

    return (
        <>
            <style jsx global>{`
                input[type="number"]::-webkit-outer-spin-button,
                input[type="number"]::-webkit-inner-spin-button {
                    -webkit-appearance: none;
                    margin: 0;
                }
                input[type="number"] {
                    -moz-appearance: textfield;
                    appearance: textfield;
                }
            `}</style>

            <div className="-mx-4 space-y-6 animate-in fade-in duration-300 sm:mx-0">
                <header className="px-4 pb-5 sm:px-0">
                    <div className="space-y-2">
                        <div className="text-xs font-medium text-[#5B69FF]">레이드 계산 도구</div>
                        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                            주간 레이드 수익 계산기
                        </h1>
                        <p className="max-w-3xl break-keep text-sm leading-relaxed text-gray-400">
                            캐릭터별 아이템 레벨과 레이드 {raidRewardPolicy.maxGoldRaids}개를 기준으로 이번 주 거래 가능 골드, 귀속 골드,
                            전체 레이드 수익을 간단하게 계산합니다.
                        </p>
                    </div>
                </header>

                <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[280px_1fr]">
                    <aside className="space-y-4">
                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-xl sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="flex items-center gap-2 font-semibold text-white">
                                    <span className="h-4 w-1 rounded-full bg-indigo-500" />
                                    계산 설정
                                </h2>
                            </div>
                            <div className="space-y-6 p-5">
                                <div className="space-y-2">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                        추천 기준
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                    {RAID_SORT_OPTIONS.map((mode) => (
                                            <button
                                                key={mode.value}
                                                type="button"
                                                onClick={() => {
                                        setSortMode(mode.value as WeeklyGoldSortMode);
                                        setCharacters(prev => prev.map((c, i) => recommend(c, i, mode.value as WeeklyGoldSortMode)));
                                    }}
                                                className={`h-10 rounded-lg border text-sm font-bold transition-colors ${sortMode === mode.value
                                                    ? "border-indigo-500/40 bg-indigo-500/15 text-white"
                                                    : "border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] text-gray-400 hover:bg-[var(--overlay-ink)]/5"
                                                    }`}
                                            >
                                                {mode.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <label className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                        골드 제한
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                    setGoldLimitEnabled(!goldLimitEnabled);
                                    setCharacters(prev => prev.map((c, i) => recommend(c, i, sortMode, !goldLimitEnabled)));
                                }}
                                        className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${goldLimitEnabled
                                            ? "border-indigo-500/30 bg-indigo-500/10"
                                            : "border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)]"
                                            }`}
                                    >
                                        <span>
                                            <span className="block text-sm font-bold text-white">6캐릭 제한 적용</span>
                                            <span className="mt-1 block text-xs text-gray-500">
                                                상위 6명 지정 · 이후 캐릭터 귀속 골드
                                            </span>
                                        </span>
                                        <span
                                            className={`flex h-5 w-5 items-center justify-center rounded border ${goldLimitEnabled
                                                ? "border-indigo-400 bg-indigo-500 text-white"
                                                : "border-[var(--overlay-ink)]/20 text-transparent"
                                                }`}
                                        >
                                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                                        </span>
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={applyRecommendationAll}
                                        className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--overlay-ink)]/5 px-3 text-sm font-bold text-gray-200 hover:bg-[var(--overlay-ink)]/10"
                                    >
                                        추천
                                    </button>
                                    <button
                                        type="button"
                                        onClick={reset}
                                        className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] px-3 text-sm font-bold text-gray-300 hover:bg-[var(--overlay-ink)]/5"
                                    >
                                        초기화
                                    </button>
                                </div>
                            </div>
                        </section>

                        <HelpDisclosure title="사용법">
                            <ol className="space-y-2 break-keep text-[13px] leading-relaxed text-gray-400">
                                <li>1. 캐릭터명으로 원정대를 불러옵니다.</li>
                                <li>2. 장착 레벨과 전투력 기준으로 가능한 레이드 {raidRewardPolicy.maxGoldRaids}개를 자동 추천합니다.</li>
                                <li>3. 거래 가능 골드와 귀속 골드를 나누어 합산합니다.</li>
                                <li>4. 6캐릭 제한을 켜면 상위 6명을 지정하고 이후 캐릭터는 귀속 골드만 계산합니다.</li>
                            </ol>
                        </HelpDisclosure>
                    </aside>

                    <main className="space-y-5">
                        <section className="rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] p-5 sm:rounded-xl sm:border">
                            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                    <h2 className="flex items-center gap-2 font-semibold text-white">
                                        <Search className="h-4 w-4 text-indigo-300" />
                                        캐릭터명으로 원정대 불러오기
                                    </h2>
                                    <p className="mt-1 break-keep text-xs leading-relaxed text-gray-500">
                                        검색한 캐릭터의 원정대 목록을 불러와 장착 레벨과 전투력 기준으로 레이드 {raidRewardPolicy.maxGoldRaids}개를 자동 추천합니다.
                                    </p>
                                </div>
                            </div>

                            <form
                                className="grid gap-3 lg:grid-cols-[1fr_auto]"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    loadRosterFromSearch();
                                }}
                            >
                                <div className="relative">
                                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                                    <input
                                        value={searchName}
                                        onChange={(event) => setSearchName(event.target.value)}
                                        className="h-12 w-full rounded-lg border border-[var(--overlay-ink)]/10 bg-[var(--surface-0f1014)] py-3 pl-11 pr-4 text-sm font-bold text-white outline-none transition-colors placeholder:text-gray-700 focus:border-indigo-500/50"
                                        placeholder="캐릭터명을 입력하세요"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={isSearchingRoster || !searchName.trim()}
                                    className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-5 text-sm font-bold text-white transition-colors hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {isSearchingRoster ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Search className="h-4 w-4" />
                                    )}
                                    원정대 불러오기
                                </button>
                            </form>

                            {searchStatus && (
                                <div
                                    className={`mt-3 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm font-bold ${searchStatus.type === "success"
                                        ? "border-indigo-500/20 bg-indigo-500/10 text-indigo-100"
                                        : "border-red-500/20 bg-red-500/10 text-red-100"
                                        }`}
                                >
                                    {searchStatus.type === "success" ? (
                                        <Check className="mt-0.5 h-4 w-4 shrink-0" />
                                    ) : (
                                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                    )}
                                    <span className="break-keep">{searchStatus.text}</span>
                                </div>
                            )}
                        </section>

                        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <SummaryCard
                                label="총 주간 수익"
                                value={`${formatGold(result.totalGold)} G`}
                                tone="text-white"
                            />
                            <SummaryCard
                                label="거래 가능 골드"
                                value={`${formatGold(result.gold)} G`}
                                tone="text-indigo-200"
                            />
                            <SummaryCard
                                label="귀속 골드"
                                value={`${formatGold(result.boundGold)} G`}
                                subText={result.characters.some(c => c.pendingBoundGold) ? "일부 확인 중" : undefined}
                                tone="text-blue-200"
                            />
                            <SummaryCard
                                label="계산 대상"
                                value={`${result.countedCharacters}명`}
                                subText={`(${result.selectedRaidCount}개 레이드)`}
                                tone="text-gray-100"
                            />
                        </section>

                        <section className="overflow-hidden rounded-none border-y border-[var(--overlay-ink)]/5 bg-[var(--surface-16181d)] sm:rounded-sm sm:border">
                            <div className="border-b border-[var(--overlay-ink)]/5 px-5 py-4">
                                <h2 className="text-sm font-bold text-white sm:text-base">계산 결과 상세</h2>
                                <p className="mt-1 text-xs text-gray-500 break-keep">
                                    장착 레벨과 전투력 기준으로 자동 추천된 레이드 {raidRewardPolicy.maxGoldRaids}개를 캐릭터별로 보여줍니다.
                                </p>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] text-center text-sm">
                                    <thead className="bg-[var(--surface-0f1014)] text-center text-[11px] uppercase tracking-wider text-gray-500">
                                        <tr>
                                            <th className="px-5 py-3">캐릭터</th>
                                            <th className="px-5 py-3">레이드</th>
                                            <th className="px-5 py-3">거래 가능</th>
                                            <th className="px-5 py-3">귀속</th>
                                            <th className="px-5 py-3">합계</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--overlay-ink)]/5">
                                        {visibleResults.map((character) => (
                                            <tr key={character.id} className={character.earnsGold ? "text-gray-300" : "text-gray-500"}>
                                                <td className="px-5 py-4 align-top text-center">
                                                    <div className="font-bold text-white">{character.name}</div>
                                                    <div className="mt-1 text-xs text-gray-500">
                                                        <div className="mb-1 flex justify-center gap-2">
                                                {(["itemLevel", "combatPower"] as const).map(field => {
                                                    const label = field === "itemLevel" ? "레벨" : "전투력";
                                                    return <label key={field}>{label}
                                                        <input aria-label={character.name + " " + label} inputMode="decimal"
                                                            className="ml-1 w-16 rounded bg-[var(--surface-0f1014)] p-1 text-center text-gray-200"
                                                            value={characters.find(c => c.id === character.id)?.[field] ?? ""}
                                                            onChange={event => editRequirements(character.id, { [field]: event.target.value.replace(/[^0-9.]/g, "") })} />
                                                    </label>;
                                                })}
                                            </div> {character.goldMode === "character-bound" ? "캐릭터 귀속" : character.earnsGold ? "골드 포함" : "골드 제외"}
                                                    </div>
                                                </td>
                                                <td className="px-5 py-4 text-center">
                                                    <div className="flex flex-wrap justify-center gap-2">
                                                        {character.raids.length > 0 ? (
                                                            character.raids.map((raid) => (
                                                                <span
                                                                    key={raid.id}
                                                                    className="rounded-full bg-[var(--overlay-ink)]/5 px-2.5 py-1 text-xs font-bold text-gray-300"
                                                                >
                                                                    {raid.raidName} {getRaidDifficultyLabel(raid.raidName, raid.difficulty)}
                                                        {character.goldMode === "character-bound" && raid.characterBoundGold === undefined && (
                                                            <input aria-label={character.name + " " + raid.raidName + " 귀속 골드 합계"}
                                                                placeholder="귀속 G 확인 중" inputMode="numeric"
                                                                className="ml-2 w-24 rounded bg-[var(--surface-0f1014)] p-1 text-right text-xs"
                                                                value={characters.find(c => c.id === character.id)?.manualBoundGold?.[raid.id] ?? ""}
                                                                onChange={event => {
                                                                    const value = event.target.value.replace(/[^0-9]/g, "").slice(0, 9);
                                                                    setCharacters(prev => prev.map(c => {
                                                                        if (c.id !== character.id) return c;
                                                                        const amounts = { ...c.manualBoundGold };
                                                                        if (value) amounts[raid.id] = Number(value);
                                                                        else delete amounts[raid.id];
                                                                        return { ...c, manualBoundGold: amounts };
                                                                    }));
                                                                }} />
                                                        )}
                                                                </span>
                                                            ))
                                                        ) : (
                                                            <span className="text-xs text-gray-500">입장 조건 확인</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-5 py-4 text-center font-bold text-indigo-100">
                                                    {formatGold(character.gold)} G
                                                </td>
                                                <td className="px-5 py-4 text-center font-bold text-blue-100">
                                                    {formatGold(character.boundGold)} G{character.pendingBoundGold && <small className="block text-gray-400">일부 확인 중</small>}
                                                </td>
                                                <td className="px-5 py-4 text-center text-base font-bold text-white">
                                                    {formatGold(character.totalGold)} G
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                    <details className="rounded-xl bg-[var(--surface-16181d)] p-4">
                            <summary className="cursor-pointer text-sm">직접 계산</summary>
                            <ManualRewards characters={characters} limited={goldLimitEnabled}/>
                        </details>
                    </main>
                </div>
            </div>
        </>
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
            <div className={`text-2xl font-bold ${tone}`}>
                {value}
                {subText && <span className="ml-2 align-middle text-xs font-bold text-gray-500">{subText}</span>}
            </div>
        </div>
    );
}
