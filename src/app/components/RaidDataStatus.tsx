import { officialSources } from "../lib/data-evidence";
import { isWinterRaid, type DifficultyKey } from "@/server/data/raids";

export default function RaidDataStatus({ raid }: { raid: string; difficulty: DifficultyKey }) {
  if (!isWinterRaid(raid)) return null;
  return <a className="text-xs text-[#A6AEFF] hover:underline" href={officialSources.winter.href}>
    공식 입장 전투력 및 골드 보상표 · 2026. 12. 23 ↗
  </a>;
}
