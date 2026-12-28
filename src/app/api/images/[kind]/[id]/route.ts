import { ObjectId } from "mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getDb } from "@/db/client";
import { ownsSupportPost } from "@/server/support-owner";
import { isSupportAdminForDiscordId } from "@/server/support-admin";
import { readImage } from "@/server/image-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
    const { kind, id } = await params;
    const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    if (kind !== "profile" && kind !== "support" && kind !== "notice") return missing();
    const db = await getDb();
    let key = new URL(req.url).searchParams.get("v");
    if (kind === "profile") {
        if (!/^\d{1,22}$/.test(id)) return missing();
        const user = await db.collection("users").findOne({ id }, { projection: { profileKey: 1, image: 1 } });
        if (!user?.profileKey && user?.image?.startsWith("https://cdn.discordapp.com/")) {
            return Response.redirect(user.image, 302);
        }
        key = user?.profileKey;
    } else {
        if (!key || !ObjectId.isValid(id)) return missing();
        const post = await db.collection(kind === "notice" ? "notices" : "support_posts")
            .findOne({ _id: new ObjectId(id) }, { projection: { images: 1, isAnonymous: 1, authorId: 1, isGuest: 1, guestKeyHash: 1 } });
        if (!post?.images?.includes(key)) return missing();
        if (kind === "support" && post.isAnonymous) {
            const userId = (await getServerSession(authOptions))?.user?.id;
            if (!ownsSupportPost(req, post, userId) && !await isSupportAdminForDiscordId(userId)) return missing();
        }
    }
    if (!key) return missing();
    const file = await readImage(kind, key).catch(() => null);
    if (!file) return missing();
    return new Response(new Uint8Array(file), { headers: {
        "Content-Type": "image/webp",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": kind === "support" ? "private, no-store" : "public, max-age=300",
    } });
}
