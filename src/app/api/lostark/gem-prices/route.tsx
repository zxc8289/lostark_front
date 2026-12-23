import { marketRoute } from "@/server/market-prices";
import { GEM_NAMES } from "@/app/lib/calculators/gem-comparison";

export const dynamic = "force-dynamic";
export const GET = marketRoute(GEM_NAMES, "gem");
