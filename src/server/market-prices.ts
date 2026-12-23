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

    async function refresh(tokens: string[]) {
        const base = "https://developer-lostark.game.onstove.com/markets/";
        const request = async (path: string, body?: object) => {
            for (const token of tokens) {
                const response = await fetch(base + path, {
                    method: body ? "POST" : "GET",
                    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
                    body: body ? JSON.stringify(body) : undefined,
                    signal: AbortSignal.timeout(8000), cache: "no-store",
                });
                if (response.ok) return response.json();
                if (![401, 403, 429].includes(response.status)) break;
            }
            throw new Error("Market unavailable");
        };

        const options = await request("options");
        const categories: Category[] = options.Categories ?? [];
        const prices: Record<string, number> = {};
        // 같은 카테고리는 한 번만 조회한다. 미출품 품목에는 다른 아이템 시세를 쓰지 않는다.
        const groups = new Map<number, string[]>();
        for (const name of names) {
            const label = group === "gem" ? "보석" : name === "생명의 결정" ? "생활" : "성장 재료";
            const parent = categories.find(c => normalize(c.CodeName) === normalize(label));
            const category = parent?.Subs?.find(s => s.CodeName === "슬롯 성장 재료") ?? parent;
            if (!category) continue;
            groups.set(category.Code, [...(groups.get(category.Code) ?? []), name]);
        }
        await Promise.allSettled([...groups].map(async ([code, targets]) => {
            const items: MarketItem[] = [];
            for (let page = 1; page <= 5; page++) {
                const data = await request("items", { Sort: "CURRENT_MIN_PRICE", SortCondition: "ASC",
                    CategoryCode: code, ItemName: "", PageNo: page });
                if (!Array.isArray(data.Items) || !data.Items.length) break;
                items.push(...data.Items);
                if (!data.TotalCount || items.length >= data.TotalCount) break;
            }
            for (const name of targets) {
                const price = unitPrice(items, name);
                if (price !== null) prices[name] = price;
            }
        }));
        if (!Object.keys(prices).length) throw new Error("No matching listings");
        cache = { prices, updatedAt: new Date().toISOString() };
    }

    return async function GET() {
        const tokens = (process.env.LOSTARK_OPENAPI_JWT ?? "").split(/[,\n]/).map(t => t.trim()).filter(Boolean);
        const now = Date.now();
        if (tokens.length && now >= retryAt && (!cache || now - Date.parse(cache.updatedAt) >= 300000)) {
            pending ??= refresh(tokens).catch(() => { retryAt = Date.now() + 60000; }).finally(() => { pending = undefined; });
            await pending;
        }
        if (!cache || now - Date.parse(cache.updatedAt) >= 300000) {
            return NextResponse.json({error: "시세 확인 불가"}, {status: 503});
        }
        return NextResponse.json(cache);
    };
}
