import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { checkPlannerSave } from "@/server/planner-save";
import { getDb } from "@/db/client";

export const runtime = "nodejs";

type RouteParams = Promise<{ partyId: string }>;

export async function GET(
    req: NextRequest,
    { params }: { params: RouteParams }
) {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
        return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { partyId } = await params;
    const partyIdNum = Number(partyId);

    if (!partyIdNum || Number.isNaN(partyIdNum)) {
        return NextResponse.json({ message: "Invalid party id" }, { status: 400 });
    }

    try {
        const db = await getDb();
        const partiesCol = db.collection("parties");

        const partyRow = await partiesCol.findOne(
            { id: partyIdNum },
            { projection: { planner_data: 1 } }
        );

        if (!partyRow) {
            return NextResponse.json({ message: "Not found" }, { status: 404 });
        }

        return NextResponse.json({ groups: partyRow.planner_data || [] }, { status: 200 });
    } catch (e) {
        console.error("Planner Load Error:", e);
        return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
    }
}

export async function POST(
    req: NextRequest,
    { params }: { params: RouteParams }
) {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
        return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { partyId } = await params;
    const partyIdNum = Number(partyId);

    let body: any;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
    }

    const { groups } = body;
    if (!groups || !Array.isArray(groups)) {
        return NextResponse.json({ message: "No groups data" }, { status: 400 });
    }

    try {
        const db = await getDb();
        const snapshot: Record<string, unknown> = {};
        const issue = await checkPlannerSave(db, partyIdNum, (session.user as { id: string }).id, groups, false, snapshot);
        if (issue) return NextResponse.json({ message: issue.message }, { status: issue.status });
        const partiesCol = db.collection("parties");

        // 🔥 MongoDB는 배열 데이터를 planner_data 필드에 그대로 꽂아넣으면 됩니다.
        const result = await partiesCol.updateOne(
            { id: partyIdNum, ...snapshot },
            {
                $set: {
                    planner_data: groups,
                }
            }
        );

        if (!result.matchedCount) return NextResponse.json({ message: "편성이 변경됐습니다. 그룹 탭을 다시 열어주세요." }, { status: 409 });
        return NextResponse.json({ ok: true }, { status: 200 });
    } catch (e) {
        console.error("Planner Save Error:", e);
        return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
    }
}
