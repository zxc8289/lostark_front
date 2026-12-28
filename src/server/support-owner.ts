import { createHash } from "node:crypto";
import type { Document } from "mongodb";

export function hashGuestKey(key: string) {
    const salt = process.env.SUPPORT_GUEST_SALT || "dev-guest-salt";
    return createHash("sha256").update(`${salt}:${key}`).digest("hex");
}

export function ownsSupportPost(req: Request, post: Document, userId?: string | null) {
    if (userId && post.authorId && String(post.authorId) === userId) return true;
    const key = req.headers.get("x-guest-key")?.trim();
    return !!(post.isGuest && key && hashGuestKey(key) === post.guestKeyHash);
}
