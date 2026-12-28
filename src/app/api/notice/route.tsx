import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { isSupportAdmin } from "@/server/support-admin";
import { ImageError, imageError, saveAttachments } from "@/server/image-store";
import { markerPattern } from "@/app/lib/uploads";
import { formattedPost } from "@/server/post-content";

export async function GET() {
    try {
        const db = await getDb();

        // 생성일 기준 내림차순(최신순) 정렬하여 가져오기
        const notices = await db.collection("notices")
            .find({}, { projection: { richContent: 0 } })
            .sort({ createdAt: -1 })
            .toArray();

        // 프론트엔드 인터페이스에 맞게 _id를 id로 변환
        const formattedNotices = notices.map((n) => ({
            id: n._id.toString(),
            title: n.title,
            content: n.images?.length ? n.content.replace(markerPattern, "") : n.content,
            category: n.category,
            createdAt: n.createdAt,
            updatedAt: n.updatedAt,
        }));

        return NextResponse.json({ ok: true, notices: formattedNotices });
    } catch (error) {
        console.error("[Notice GET] Error:", error);
        return NextResponse.json({ ok: false, error: "서버 오류가 발생했습니다." }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        if (!(await isSupportAdmin())) {
            return NextResponse.json({ ok: false, error: "권한이 없습니다." }, { status: 401 });
        }

        const body = await req.json();
        const { title, content, category } = body;

        if (typeof title !== "string" || !title.trim() || typeof content !== "string" || !content.trim()) {
            return NextResponse.json({ ok: false, error: "제목과 내용은 필수입니다." }, { status: 400 });
        }

        const db = await getDb();

        const now = new Date().toISOString();
        const newNotice = {
            title,
            content,
            category: category || "공지",
            createdAt: now,
            updatedAt: now,
        };

        const result = await saveAttachments("notice", body.images, [], images =>
            db.collection("notices").insertOne({ ...newNotice, images, ...formattedPost("notice", body.richContent, images) }));

        return NextResponse.json({ ok: true, id: result.insertedId.toString() });
    } catch (error) {
        if (error instanceof ImageError) return imageError(error);
        console.error("[Notice POST] Error:", error);
        return NextResponse.json({ ok: false, error: "생성 중 오류가 발생했습니다." }, { status: 500 });
    }
}
