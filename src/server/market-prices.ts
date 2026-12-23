import { NextResponse } from "next/server";

type Category = { Code: number; CodeName: string; Subs?: Category[] };
type MarketItem = { Name: string; CurrentMinPrice: number; BundleCount: number };
const normalize = (text: string) => text.replace(/\s+/g, "");

export function unitPrice(items: MarketItem[], name: string) {
    const item = items.find(i => i.Name && normalize(i.Name) === normalize(name));
    if (!item || !(item.CurrentMinPrice > 0) || !(item.BundleCount > 0)) return null;
    return item.CurrentMinPrice / item.BundleCount;
}

export function marketRoute(names: string[], group: "gem" | "craft") {
    let cache: { prices: Record<string, number>; updatedAt: string } | undefined;
    let pending: Promise<void> | undefined;
    let retryAt = 0;

    async function refresh(token: string) {
        const base = "https://developer-lostark.game.onstove.com/markets/";
        const request = async (path: string, body?: object) => {
            const response = await fetch(base + path, {
                method: body ? "POST" : "GET",
                headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                body: body ? JSON.stringify(body) : undefined,
                signal: AbortSignal.timeout(8000), cache: "no-store",
            });
            if (!response.ok) throw new Error("Market unavailable");
            return response.json();
        };

        const options = await request("options");
        const categories: Category[] = options.Categories ?? [];
        const prices: Record<string, number> = {};
        await Promise.allSettled(names.map(async name => {
            const match = group === "gem" ? /보석/ : name === "생명의 결정" ? /생활/ : /재련|성장|강화/;
            // Prefer an exact subcategory when exposed by the current market API.
            const category = categories.flatMap(c => c.Subs ?? []).find(c => normalize(c.CodeName).includes(normalize(name.replace(/^\d+레벨 /, ""))))
                ?? categories.find(c => match.test(c.CodeName))
                ?? categories.flatMap(c => c.Subs ?? []).find(c => match.test(c.CodeName));
            if (!category) return;
            const data = await request("items", { Sort: "CURRENT_MIN_PRICE", SortCondition: "ASC",
                CategoryCode: category.Code, ItemName: name, PageNo: 1 });
            const price = unitPrice(data.Items ?? [], name);
            if (price !== null) prices[name] = price;
        }));
        if (!Object.keys(prices).length) throw new Error("No matching listings");
        cache = { prices, updatedAt: new Date().toISOString() };
    }

    return async function GET() {
        const token = process.env.LOSTARK_OPENAPI_JWT?.split(",")[0].replace(/[\s"]/g, "");
        const now = Date.now();
        if (token && now >= retryAt && (!cache || now - Date.parse(cache.updatedAt) >= 300000)) {
            pending ??= refresh(token).catch(() => { retryAt = Date.now() + 60000; }).finally(() => { pending = undefined; });
            await pending;
        }
        if (!cache || now - Date.parse(cache.updatedAt) >= 300000) {
            return NextResponse.json({error: "시세 확인 불가"}, {status: 503});
        }
        return NextResponse.json(cache);
    };
}
