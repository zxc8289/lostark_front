import type { Db, ObjectId } from "mongodb";
import { deleteImages, ImageError, saveAttachments } from "./image-store";
import { formattedPost } from "./post-content";

export function saveReplyContent<T>(
    body: { content?: unknown; richContent?: unknown; images?: unknown } | null,
    previous: string[],
    save: (data: { content: string; richContent: unknown; images: string[] }) => Promise<T>,
) {
    return saveAttachments("reply", body?.images, previous, images => {
        const formatted = formattedPost("reply", body?.richContent, images);
        const content = "content" in formatted ? formatted.content : (typeof body?.content === "string" ? body.content.trim() : "");
        if ((!content && !images.length) || content.length > 5000) {
            throw new ImageError("댓글 내용을 확인해주세요. 최대 5,000자까지 작성할 수 있어요.");
        }
        return save({ content: content || "이미지", richContent: formatted.richContent, images });
    });
}

export function replyFields(reply: Record<string, unknown>) {
    // Older comments stored only the anonymous display name.
    const isAnonymous = reply.isAnonymous ?? (reply.author === "익명" || reply.author === "비공개 회원");
    return { isAnonymous, images: reply.images ?? [], richContent: reply.richContent ?? null };
}

export async function deletePostReplies(db: Db, postId: string | ObjectId) {
    const replies = db.collection(typeof postId === "string" ? "replies" : "support_replies");
    const rows = await replies.find({ postId, "images.0": { $exists: true } }, { projection: { images: 1 } }).toArray();
    await replies.deleteMany({ postId });
    await deleteImages("reply", rows.flatMap(row => row.images));
}
