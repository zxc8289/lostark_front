import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getDb } from "@/db/client";
import { isSupportAdminForDiscordId } from "@/server/support-admin";
import { deleteImages, ImageError, imageError, storeUpload } from "@/server/image-store";
import { imageUrl } from "@/app/lib/uploads";

async function setProfile(id: string, key: string | null) {
    const db = await getDb();
    const users = db.collection("users");
    const user = await users.findOne({ id }, { projection: { image: 1, profileKey: 1, discordImage: 1 } });
    if (!user) throw new ImageError("회원 정보를 찾지 못했어요.", 404);
    const discordImage = user.discordImage ?? user.image;
    const image = key ? imageUrl("profile", id, key) : discordImage;
    const result = await users.updateOne({ _id: user._id, image: user.image ?? null, profileKey: user.profileKey ?? null },
        { $set: { image, profileKey: key, discordImage, updatedAt: new Date() } });
    if (!result.matchedCount) throw new ImageError("프로필이 변경됐어요. 다시 시도해주세요.", 409);
    if (user.profileKey) await deleteImages("profile", [user.profileKey]);
    return Response.json({ ok: true, image });
}

async function handle(req: Request) {
    try {
        const kind = req.headers.get("x-image-kind");
        if ((kind !== "notice" && kind !== "support" && kind !== "reply" && kind !== "profile") ||
            req.headers.get("sec-fetch-site") === "cross-site") throw new ImageError("잘못된 요청입니다.");
        const session = await getServerSession(authOptions);
        const id = session?.user?.id;
        if (kind === "notice" && !await isSupportAdminForDiscordId(id)) throw new ImageError("권한이 없어요.", 403);
        if (kind === "profile" && !id) throw new ImageError("로그인이 필요해요.", 401);
        if (req.method === "DELETE") {
            if (kind !== "profile" || !id) throw new ImageError("잘못된 요청입니다.");
            return await setProfile(id, null);
        }
        const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
        const key = await storeUpload(req, kind, id || "guest-" + (ip || "unknown"));
        if (kind !== "profile") return Response.json({ ok: true, upload: key });
        try {
            return await setProfile(id!, key);
        } catch (error) {
            await deleteImages("profile", [key]);
            throw error;
        }
    } catch (error) { return imageError(error); }
}

export { handle as POST, handle as DELETE };
