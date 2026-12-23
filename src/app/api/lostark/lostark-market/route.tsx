import { marketRoute } from "@/server/market-prices";

export const dynamic = "force-dynamic";
export const GET = marketRoute([
    "생명의 파괴석", "생명의 수호석", "루멘테르 융화 재료", "위대한 불씨", "위대한 바늘",
    "장신구 마력핵", "보구 마력핵", "장신구 마력 제어기", "보구 마력 제어기",
], "craft");
