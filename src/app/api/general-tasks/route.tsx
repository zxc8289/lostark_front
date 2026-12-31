import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { getDb } from "@/db/client";
import {
    generalTaskPolicy,
    calculateAllGeneralTasks,
    initializeRequestRest,
    LocalGeneralStorage,
    GeneralTasksData,
} from "@/app/lib/tasks/general-task-utils";
import { readTaskLayout } from "@/app/lib/tasks/general-task-layout";
import type { CharacterSummary } from "@/app/components/AddAccount";

export const runtime = "nodejs";

function getSavedRoster(json?: string) {
    if (!json) return [];
    try {
        type Account = { summary?: CharacterSummary };
        const state: Account & { accounts?: Account[] } = JSON.parse(json);
        const accounts = Array.isArray(state?.accounts) ? state.accounts : [state];
        return accounts.flatMap(account =>
            Array.isArray(account?.summary?.roster) ? account.summary.roster : []);
    } catch {
        return [];
    }
}

function normalizeLastUpdated(value: unknown): number {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === "string") {
        const parsed = new Date(value).getTime();
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    if (value instanceof Date) {
        const parsed = value.getTime();
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return Date.now();
}

async function getAuthUserId(req: NextRequest): Promise<string | null> {
    const session = await getServerSession();

    const sessionUserId =
        (session?.user as any)?.id ||
        (session?.user as any)?.userId;

    if (typeof sessionUserId === "string" && sessionUserId.trim()) {
        return sessionUserId;
    }

    const token = await getToken({
        req,
        secret: process.env.NEXTAUTH_SECRET,
    });

    const tokenUserId =
        (token as any)?.id ||
        (token as any)?.userId ||
        token?.sub;

    if (typeof tokenUserId === "string" && tokenUserId.trim()) {
        return tokenUserId;
    }

    console.error("Missing userId in general-tasks auth:", {
        session,
        token,
    });

    return null;
}

export async function GET(req: NextRequest) {
    const userId = await getAuthUserId(req);

    if (!userId) {
        return NextResponse.json(
            { error: "Unauthorized or missing userId" },
            { status: 401 }
        );
    }

    try {
        const db = await getDb();
        const collection = db.collection("general_task_state");

        const [data, raid] = await Promise.all([
            collection.findOne({ userId }),
            db.collection("raid_task_state").findOne({ user_id: userId }, { projection: { state_json: 1 } }),
        ]);
        const roster = getSavedRoster(raid?.state_json);

        const savedData: LocalGeneralStorage = {
            tasks: (data?.tasks || {}) as GeneralTasksData,
            lastUpdated: normalizeLastUpdated(data?.lastUpdated),
        };

        const calculated = initializeRequestRest(calculateAllGeneralTasks(savedData), roster);

        if (calculated !== savedData) {
            // A concurrent check in another tab must win over this initial read.
            const result = data
                ? await collection.updateOne({ _id: data._id, lastUpdated: data.lastUpdated ?? null }, { $set: calculated })
                : await collection.updateOne({ userId }, { $setOnInsert: calculated }, { upsert: true });
            if (data ? !result.matchedCount : !result.upsertedCount) {
                const latest = await collection.findOne({ userId });
                if (latest?.tasks) return NextResponse.json({
                    tasks: latest.tasks, lastUpdated: normalizeLastUpdated(latest.lastUpdated), layout: readTaskLayout(latest.layout),
                });
            }
        }

        return NextResponse.json({ ...calculated, layout: readTaskLayout(data?.layout) });
    } catch (error) {
        console.error("General tasks GET error:", error);

        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}

// Layout changes never touch counters or advance the daily reset timestamp.
export async function PATCH(req: NextRequest) {
    const userId = await getAuthUserId(req);
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json().catch(() => null);
    if (!Array.isArray(body?.order) || !Array.isArray(body?.hidden)) {
        return NextResponse.json({ error: "Invalid layout" }, { status: 400 });
    }
    const db = await getDb();
    await db.collection("general_task_state").updateOne(
        { userId }, { $set: { layout: readTaskLayout(body) } }, { upsert: true }
    );
    return NextResponse.json({ success: true });
}

export async function POST(req: NextRequest) {
    const userId = await getAuthUserId(req);

    if (!userId) {
        return NextResponse.json(
            { error: "Unauthorized or missing userId" },
            { status: 401 }
        );
    }

    try {
        const body = await req.json();
        if (!body?.tasks || Array.isArray(body.tasks) || typeof body.tasks !== "object") {
            return NextResponse.json({ error: "Invalid tasks" }, { status: 400 });
        }
        const tasks = body.tasks as GeneralTasksData;
        const now = Date.now();

        const db = await getDb();
        const collection = db.collection("general_task_state");

        // Older tabs can post a partial snapshot. Never erase archived counters or rest.
        const existing = await collection.findOne({userId}, {projection: {tasks: 1}});
        for (const [name, records] of Object.entries((existing?.tasks ?? {}) as GeneralTasksData)) {
            const archived = Object.entries(records).filter(([task]) => generalTaskPolicy.archived.has(task));
            if (archived.length) tasks[name] = {...tasks[name], ...Object.fromEntries(archived)};
        }
        await collection.updateOne(
            { userId },
            {
                $set: {
                    userId,
                    tasks,
                    lastUpdated: now,
                },
            },
            { upsert: true }
        );

        return NextResponse.json({
            success: true,
            userId,
            tasks,
            lastUpdated: now,
        });
    } catch (error) {
        console.error("General tasks POST error:", error);

        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}
