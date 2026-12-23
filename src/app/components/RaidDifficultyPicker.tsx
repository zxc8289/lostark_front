import { isPartyDifficulty, isWinterRaid, type DifficultyKey } from "@/server/data/raids";
import { difficultyStyles, difficultyTone } from "@/app/lib/tasks/raid-display";

type Props = {
    raid: string;
    options: DifficultyKey[];
    selected: DifficultyKey;
    onSelect: (difficulty: DifficultyKey) => void;
};

export default function RaidDifficultyPicker({ raid, options, selected, onSelect }: Props) {
    const winter = isWinterRaid(raid);
    return (
        <div className="space-y-3">
            {(winter ? ["동료", "파티"] : ["난이도"]).map(group => {
                const choices = options.filter(d => !winter || isPartyDifficulty(raid, d) === (group === "파티"));
                return (
                    <fieldset key={group} className="min-w-0">
                        <legend className={winter
                            ? "mb-1.5 flex items-center gap-1.5 text-xs font-bold text-gray-300"
                            : "mb-2 text-xs font-bold text-gray-500 tracking-wider"}>
                            {winter && <span className={`h-1.5 w-1.5 rounded-full ${group === "동료" ? "bg-teal-400" : "bg-indigo-400"}`} />}
                            {group}
                        </legend>
                        <div className={`grid ${!winter && choices.length === 2 ? "grid-cols-2" : "grid-cols-3"} gap-1 p-1 bg-[var(--surface-121318)] rounded-lg border border-[var(--overlay-ink)]/5`}>
                            {choices.map(d => {
                                const style = difficultyStyles[difficultyTone(d)];
                                return (
                                    <button key={d} type="button" aria-pressed={selected === d} onClick={() => onSelect(d)}
                                        className={`min-w-0 whitespace-nowrap rounded-md border py-2 font-bold transition-colors ${winter ? "text-xs" : "text-sm"} ${selected === d
                                            ? style.check
                                            : `bg-[var(--surface-1b222d)] text-gray-400 border-transparent ${style.hover}`}`}>
                                        {d === "나메" ? "나이트메어" : d.replace(/^동료 /, "")}
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                );
            })}
        </div>
    );
}
