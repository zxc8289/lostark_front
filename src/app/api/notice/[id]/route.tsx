import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { ObjectId } from "mongodb";
import { isSupportAdmin } from "@/server/support-admin";
import { getReplyActor } from "@/server/reply-permissions";
import { canManageReply } from "@/server/reply-authorization";
import { deletePostReplies, replyFields } from "@/server/reply-content";
import { deleteImages, ImageError, imageError, saveAttachments } from "@/server/image-store";
import { authorImages } from "@/server/author-images";
import { formattedPost } from "@/server/post-content";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const { id } = await params;

        if (!ObjectId.isValid(id)) {
            return NextResponse.json({ ok: false, error: "잘못된 ID 형식입니다." }, { status: 400 });
        }
        const db = await getDb();

        const notice = await db.collection("notices").findOne({ _id: new ObjectId(id) });

        if (!notice) {
            return NextResponse.json({ ok: false, error: "공지사항을 찾을 수 없습니다." }, { status: 404 });
        }

        // 2. 해당 공지사항의 댓글(Replies) 가져오기 
        // (postId 필드에 공지사항 id가 저장된다고 가정합니다)
        const repliesDocs = await db.collection("replies").find({ postId: id }).sort({ createdAt: 1 }).toArray();
        const actor = await getReplyActor();
        const avatar = await authorImages(db, repliesDocs);

        const replies = repliesDocs.map(r => ({
            id: r._id.toString(),
            postId: r.postId,
            content: r.content,
            ...replyFields(r),
            parentId: r.parentId || null,
            author: r.author,
            authorImage: avatar(r),
            isStaff: r.isStaff || false,
            isDeleted: !!r.isDeleted,
            canEdit: canManageReply(r, actor),
            createdAt: r.createdAt,
            updatedAt: r.updatedAt || null,
        }));

        return NextResponse.json({
            ok: true,
            notice: {
                id: notice._id.toString(),
                title: notice.title,
                content: notice.content,
                richContent: notice.richContent,
                images: notice.images ?? [],
                category: notice.category,
                createdAt: notice.createdAt,
                updatedAt: notice.updatedAt,
            },
            replies, // 💡 프론트엔드로 댓글 데이터 함께 반환
        });
    } catch (error) {
        console.error("[Notice Detail GET] Error:", error);
        return NextResponse.json({ ok: false, error: "서버 오류가 발생했습니다." }, { status: 500 });
    }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        if (!(await isSupportAdmin())) {
            return NextResponse.json({ ok: false, error: "권한이 없습니다." }, { status: 401 });
        }

        const { id } = await params;

        if (!ObjectId.isValid(id)) {
            return NextResponse.json({ ok: false, error: "잘못된 ID 형식입니다." }, { status: 400 });
        }

        const { title, content, category, images: manifest, richContent } = await req.json();
        if (typeof title !== "string" || !title.trim() || typeof content !== "string" || !content.trim()) {
            throw new ImageError("제목과 내용은 필수입니다.");
        }
        const db = await getDb();
        const notices = db.collection("notices");
        const _id = new ObjectId(id);
        const post = await notices.findOne({ _id });
        if (!post) throw new ImageError("수정할 공지사항이 없습니다.", 404);
        await saveAttachments("notice", manifest, post.images ?? [], async images => {
            const result = await notices.updateOne({ _id, images: post.images ?? null },
                { $set: { title, content, category, images, ...formattedPost("notice", richContent, images), updatedAt: new Date().toISOString() } });
            if (!result.matchedCount) throw new ImageError("글이 변경됐어요. 다시 열어주세요.", 409);
        });

        return NextResponse.json({ ok: true });
    } catch (error) {
        if (error instanceof ImageError) return imageError(error);
        console.error("[Notice PATCH] Error:", error);
        return NextResponse.json({ ok: false, error: "수정 중 오류가 발생했습니다." }, { status: 500 });
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        if (!(await isSupportAdmin())) {
            return NextResponse.json({ ok: false, error: "권한이 없습니다." }, { status: 401 });
        }

        const { id } = await params;

        if (!ObjectId.isValid(id)) {
            return NextResponse.json({ ok: false, error: "잘못된 ID 형식입니다." }, { status: 400 });
        }

        const db = await getDb();
        const result = await db.collection("notices").findOneAndDelete({ _id: new ObjectId(id) });

        if (!result) {
            return NextResponse.json({ ok: false, error: "삭제할 공지사항이 없습니다." }, { status: 404 });
        }

        await deletePostReplies(db, id);
        await deleteImages("notice", result.images ?? []);
        return NextResponse.json({ ok: true });
    } catch (error) {
        console.error("[Notice DELETE] Error:", error);
        return NextResponse.json({ ok: false, error: "삭제 중 오류가 발생했습니다." }, { status: 500 });
    }
}
