export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { ObjectId, type Document } from "mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getReplyActor } from "@/server/reply-permissions";
import { canManageReply } from "@/server/reply-authorization";
import { deletePostReplies, replyFields } from "@/server/reply-content";
import { ownsSupportPost } from "@/server/support-owner";
import { authorImages } from "@/server/author-images";
import { formattedPost } from "@/server/post-content";
import { deleteImages, ImageError, imageError, saveAttachments } from "@/server/image-store";

type PostStatus = "대기중" | "확인" | "답변완료";

function toObjectId(id: string) {
    if (!ObjectId.isValid(id)) return null;
    return new ObjectId(id);
}
function safePostWithPerm(p: Document, canEdit: boolean, isAdmin: boolean) {
    const isAnon = !!p.isAnonymous;

    return {
        id: String(p._id),
        title: p.title,
        content: p.content,
        richContent: p.richContent,
        images: !isAnon || canEdit || isAdmin ? p.images ?? [] : [],
        author: p.authorName,
        authorImage: isAnon ? null : (p.authorImage ?? null),
        isAnonymous: !!p.isAnonymous,
        status: (p.status as PostStatus) || "대기중",
        createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
        updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : null,

        // 프론트 편의 필드
        isGuestPost: !!p.isGuest,
        canEdit,
        canDelete: canEdit,
    };
}

async function getPerm(req: Request, post: Document) {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as { id?: string } | undefined)?.id || null;

    return ownsSupportPost(req, post, userId);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const _id = toObjectId(id);
    if (!_id) return NextResponse.json({ ok: false, error: "invalid id" }, { status: 400 });

    const db = await getDb();
    const post = await db.collection("support_posts").findOne({ _id });
    if (!post) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const canEdit = await getPerm(req, post);
    const session = await getServerSession(authOptions);
    const currentUserId = (session?.user as { id?: string } | undefined)?.id;

    // ✨ 내 아이디와 글의 authorId가 일치하면 알림을 끕니다.
    if (currentUserId && post.authorId && String(currentUserId) === String(post.authorId)) {
        if (post.hasUnreadAdminReply) {
            await db.collection("support_posts").updateOne(
                { _id: _id },
                { $set: { hasUnreadAdminReply: false } }
            );
        }
    }

    const repliesRows = await db
        .collection("support_replies")
        .find({ postId: _id })
        .sort({ createdAt: 1 })
        .toArray();
    const replyActor = await getReplyActor();
    const avatar = await authorImages(db, [post, ...repliesRows]);

    const replies = repliesRows.map((r) => ({
        id: String(r._id),
        postId: String(r.postId),
        parentId: r.parentId ? String(r.parentId) : null,
        content: r.content,
        ...replyFields(r),
        author: r.author || "관리자",
        authorImage: avatar(r),
        isStaff: !!r.isStaff,
        isDeleted: !!r.isDeleted,
        canEdit: canManageReply(r, replyActor),
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
    }));

    return NextResponse.json({ ok: true, post: safePostWithPerm({ ...post, authorImage: avatar(post) }, canEdit, replyActor.isAdmin), replies },
        { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const _id = toObjectId(id);
    if (!_id) {
        return NextResponse.json({ ok: false, error: "invalid id" }, { status: 400 });
    }

    const body = await req.json().catch(() => null);

    const title = body?.title != null ? String(body.title).trim().slice(0, 120) : null;
    const content = body?.content != null ? String(body.content).trim().slice(0, 5000) : null;
    const isAnonymous = body?.isAnonymous != null ? !!body.isAnonymous : null;

    if (title === null && content === null && isAnonymous === null && body?.images === undefined) {
        return NextResponse.json({ ok: false, error: "nothing to update" }, { status: 400 });
    }

    const db = await getDb();
    // (기존 코드에서) post 정보를 찾은 직후, 이 유저가 작성자라면 알림을 읽음 처리합니다!
    const post = await db.collection("support_posts").findOne({ _id });
    if (!post) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const session = await getServerSession(authOptions);
    // 현재 접속자가 글 작성자이고, 안 읽은 알림이 떠 있다면 읽음(false)으로 변경!
    if (session?.user?.name === post.authorName && post.hasUnreadAdminReply) {
        await db.collection("support_posts").updateOne(
            { _id: _id },
            { $set: { hasUnreadAdminReply: false } }
        );
    }

    const canEdit = await getPerm(req, post);
    if (!canEdit) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

    // 작성자명 규칙 유지 (익명 토글 시 갱신)
    let authorName = post.authorName;
    if (isAnonymous !== null) {
        if (isAnonymous) authorName = "비공개 회원";
        else authorName = post.isGuest ? "비회원" : (post.authorName === "비공개 회원" ? "회원" : post.authorName);
    }

    const $set: { updatedAt: Date; authorName: string; title?: string; content?: string; isAnonymous?: boolean } = { updatedAt: new Date(), authorName };
    if (title !== null) $set.title = title;
    if (content !== null) $set.content = content;
    if (isAnonymous !== null) $set.isAnonymous = isAnonymous;

    try {
        await saveAttachments("support", body.images, post.images ?? [], async images => {
            const format = content !== null || body.images !== undefined
                ? formattedPost("support", body.richContent, images) : {};
            const result = await db.collection("support_posts").updateOne(
                { _id, images: post.images ?? null }, { $set: { ...$set, images, ...format } });
            if (!result.matchedCount) throw new ImageError("글이 변경됐어요. 다시 열어주세요.", 409);
        });
    } catch (error) { return imageError(error); }
    return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;          // ✅
    const _id = toObjectId(id);
    if (!_id) return NextResponse.json({ ok: false, error: "invalid id" }, { status: 400 });

    const db = await getDb();
    const post = await db.collection("support_posts").findOne({ _id });
    if (!post) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });

    const canDelete = await getPerm(req, post);
    if (!canDelete) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

    const deleted = await db.collection("support_posts").findOneAndDelete({ _id });
    if (deleted) await deleteImages("support", deleted.images ?? []);
    await deletePostReplies(db, _id);

    return NextResponse.json({ ok: true });
}
