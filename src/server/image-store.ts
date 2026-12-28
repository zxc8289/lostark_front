import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, statfs, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { limits, maxBytes, type Board, type ImageKind } from "@/app/lib/uploads";

export class ImageError extends Error {
    constructor(message: string, readonly status = 400) { super(message); }
}

export function imageError(error: unknown) {
    if (error instanceof ImageError) return Response.json({ ok: false, error: error.message }, { status: error.status });
    console.error("[images]", error);
    return Response.json({ ok: false, error: "이미지를 저장하지 못했습니다." }, { status: 500 });
}

const root = () => path.resolve(process.env.LOACHECK_UPLOAD_DIR || path.join(homedir(), "loacheck_uploads"));
const newKey = () => randomBytes(24).toString("hex");
const valid = (key: unknown): key is string => typeof key === "string" && /^[0-9a-f]{48}$/.test(key);

function filename(kind: ImageKind, key: string, pending = false) {
    if (!valid(key)) throw new ImageError("잘못된 이미지입니다.");
    return path.join(root(), kind, pending ? "pending" : "", key + ".webp");
}

export async function readImage(kind: ImageKind, key: string) {
    return readFile(filename(kind, key));
}

export async function deleteImages(kind: ImageKind, keys: string[]) {
    await Promise.all(keys.filter(valid).map(key => unlink(filename(kind, key)).catch(error => {
        if (error.code !== "ENOENT") console.error("[images] 파일 삭제 실패", error);
    })));
}

const swept = new Map<string, number>();
async function cleanPending(dir: string) {
    if (Date.now() - (swept.get(dir) ?? 0) < 3600000) return;
    swept.set(dir, Date.now());
    for (const name of await readdir(dir)) {
        if (!/^[0-9a-f]{48}\.webp$/.test(name)) continue;
        const file = path.join(dir, name);
        const info = await stat(file).catch(() => null);
        if (info && Date.now() - info.mtimeMs > 86400000) await unlink(file).catch(() => {});
    }
}

export async function encodeImage(data: Buffer, profile: boolean) {
    if (!data.length || data.length > maxBytes) throw new ImageError("이미지는 장당 5MB까지 첨부할 수 있어요.", 413);
    const signature = data.toString("hex", 0, 12);
    if (!(signature.startsWith("ffd8ff") || signature.startsWith("89504e470d0a1a0a") ||
        (signature.startsWith("52494646") && signature.endsWith("57454250")))) {
        throw new ImageError("JPG, PNG, WebP 이미지만 사용할 수 있어요.");
    }
    try {
        const input = sharp(data, { limitInputPixels: 25000000, failOn: "warning" });
        const meta = await input.metadata();
        if ((meta.pages ?? 1) > 1 || !["jpeg", "png", "webp"].includes(meta.format)) throw new Error();
        const rotated = input.rotate();
        const scaled = profile ? rotated.resize(256, 256, { fit: "cover" })
            : rotated.resize(1920, 2560, { fit: "inside", withoutEnlargement: true });
        return await scaled.webp({ quality: 85, effort: 3 }).toBuffer();
    } catch {
        throw new ImageError("이미지를 읽을 수 없어요. 2,500만 화소 이하의 정지 이미지를 선택해주세요.");
    }
}

let processing = 0;
const attempts = new Map<string, { count: number; until: number }>();
export async function storeUpload(req: Request, kind: ImageKind, actor: string) {
    const size = Number(req.headers.get("content-length"));
    if (!Number.isInteger(size) || size < 1 || size > maxBytes || !req.body) {
        throw new ImageError("이미지는 장당 5MB까지 첨부할 수 있어요.", 413);
    }
    const now = Date.now();
    for (const [id, record] of attempts) if (record.until <= now) attempts.delete(id);
    const record = attempts.get(actor) ?? { count: 0, until: now + 600000 };
    if (processing >= 2 || record.count >= (kind === "notice" ? 100 : 30)) {
        throw new ImageError("업로드 요청이 많아요. 잠시 후 다시 시도해주세요.", 429);
    }
    attempts.set(actor, { ...record, count: record.count + 1 });
    processing++;
    try {
        const key = newKey();
        const file = filename(kind, key, kind !== "profile");
        const dir = path.dirname(file);
        await mkdir(dir, { recursive: true, mode: 0o700 });
        if (kind !== "profile") await cleanPending(dir);
        const disk = await statfs(dir);
        if (disk.bavail * disk.bsize < 5 * 1024 ** 3) throw new ImageError("서버 저장 공간이 부족해요.", 507);
        const data = Buffer.alloc(size);
        const reader = req.body.getReader();
        let length = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (length + value.length > size) {
                await reader.cancel();
                throw new ImageError("파일 크기가 올바르지 않아요.", 413);
            }
            data.set(value, length);
            length += value.length;
        }
        if (length !== size) throw new ImageError("이미지 전송이 중단됐어요.");
        const webp = await encodeImage(data, kind === "profile");
        await writeFile(file, webp, { flag: "wx", mode: 0o600 });
        return key;
    } finally {
        processing--;
    }
}

// A temporary token can only be claimed once. Published keys cannot attach another post's files.
export async function saveAttachments<T>(kind: Board, manifest: unknown, previous: string[], save: (images: string[]) => Promise<T>) {
    if (manifest === undefined) return save(previous);
    if (!Array.isArray(manifest) || manifest.length > limits[kind]) {
        throw new ImageError("첨부 가능한 이미지 수를 초과했어요.");
    }
    const added: string[] = [];
    const images: string[] = [];
    try {
        for (const item of manifest) {
            if (valid(item?.key) && previous.includes(item.key) && !images.includes(item.key)) {
                images.push(item.key);
            } else if (valid(item?.upload)) {
                const key = newKey();
                try {
                    await rename(filename(kind, item.upload, true), filename(kind, key));
                } catch {
                    throw new ImageError("첨부 이미지를 다시 등록해주세요.");
                }
                added.push(key);
                images.push(key);
            } else throw new ImageError("잘못된 첨부 이미지입니다.");
        }
        const result = await save(images);
        await deleteImages(kind, previous.filter(key => !images.includes(key)));
        return result;
    } catch (error) {
        await deleteImages(kind, added);
        throw error;
    }
}
