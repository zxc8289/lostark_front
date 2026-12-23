import { marketRoute } from "@/server/market-prices";
import { BONUS_MATERIALS } from "@/app/lib/calculators/bonus-materials";

export const dynamic = "force-dynamic";
export const GET = marketRoute(BONUS_MATERIALS, "craft");
