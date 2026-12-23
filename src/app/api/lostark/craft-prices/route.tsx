import { marketRoute } from "@/server/market-prices";
import { CRAFT_MARKET_ITEMS } from "@/app/lib/calculators/craft-recipes";

export const dynamic = "force-dynamic";
export const GET = marketRoute(CRAFT_MARKET_ITEMS.map(item => item.name), "craft");
