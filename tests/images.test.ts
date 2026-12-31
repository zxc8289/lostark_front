import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import type { Db } from "mongodb";
import { authorImages } from "../src/server/author-images";
import { deleteImages, encodeImage, ImageError, readImage, saveAttachments, storeUpload } from "../src/server/image-store";
import { hashGuestKey, ownsSupportPost } from "../src/server/support-owner";
import { maxBytes } from "../src/app/lib/uploads";
import { replyFields, saveReplyContent } from "../src/server/reply-content";

test("일반 댓글과 익명 댓글을 호환하고 잘못된 첨부 및 초과 분량을 거부한다", async () => {
    const save = async (data: { content: string }) => data.content;
    assert.equal(await saveReplyContent({ content: " 기존 댓글 " }, [], save), "기존 댓글");
    assert.equal(replyFields({ author: "비공개 회원" }).isAnonymous, true);
    assert.equal(replyFields({ author: "익명", isAnonymous: false }).isAnonymous, false);
    await assert.rejects(saveReplyContent({ content: "" }, [], save), ImageError);
    await assert.rejects(saveReplyContent({ content: "a".repeat(5001) }, [], save), ImageError);
    await assert.rejects(saveReplyContent({ images: Array(6).fill({}) }, [], save), ImageError);
    const richContent = { type: "doc", content: [{ type: "image", attrs: { index: 0 } }] };
    await assert.rejects(saveReplyContent({ richContent }, [], save), ImageError);
});

const png = () => sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#112233" } })
    .withMetadata().png().toBuffer();

test("기존 게시물에서도 변경한 프로필을 쓰고 익명 댓글에는 노출하지 않는다", async () => {
    const db = { collection: () => ({ find: () => ({ toArray: async () => [{ id: "1", image: "new" }] }) }) } as unknown as Db;
    const post = { authorImage: "old", authorId: "1" };
    const avatar = await authorImages(db, [post]);
    assert.equal(avatar(post), "new");
    assert.equal(avatar({ ...post, isAnonymous: true }), null);
    assert.equal(avatar({ ...post, authorImage: null }), null);
    assert.equal(avatar({ ...post, isDeleted: true }), null);
});

test("프로필은 정사각형, 첨부는 원본 비율의 WebP로 변환하고 EXIF를 제거한다", async () => {
    const input = await png();
    for (const profile of [true, false]) {
        const output = await sharp(await encodeImage(input, profile)).metadata();
        assert.equal(output.format, "webp");
        assert.equal(output.width, profile ? 256 : 1920);
        assert.equal(output.height, profile ? 256 : 960);
        assert.equal(output.exif, undefined);
    }
    await assert.rejects(encodeImage(Buffer.from("<svg/>"), false), ImageError);
    await assert.rejects(encodeImage(input.subarray(0, 40), false), ImageError);
    await assert.rejects(encodeImage(Buffer.alloc(maxBytes + 1), false), ImageError);
});

test("비회원 첨부는 해당 문의의 키만 허용하고, 회원 문의는 본인 ID를 검사한다", () => {
    const request = (key: string) => new Request("http://localhost", { headers: { "x-guest-key": key } });
    const post = { isGuest: true, guestKeyHash: hashGuestKey("owner") };
    assert.ok(ownsSupportPost(request("owner"), post));
    assert.ok(!ownsSupportPost(request("other"), post));
    assert.ok(!ownsSupportPost(request(""), post));
    assert.ok(ownsSupportPost(request(""), { authorId: "1" }, "1"));
    assert.ok(!ownsSupportPost(request("owner"), { authorId: "1" }, "2"));
});

test("임시 업로드는 한 번만 연결하며 수정 실패 시 기존 파일은 보존한다", async t => {
    const dir = await mkdtemp(join(tmpdir(), "loacheck-images-"));
    const original = process.env.LOACHECK_UPLOAD_DIR;
    process.env.LOACHECK_UPLOAD_DIR = dir;
    t.after(async () => {
        if (original === undefined) delete process.env.LOACHECK_UPLOAD_DIR;
        else process.env.LOACHECK_UPLOAD_DIR = original;
        await rm(dir, { recursive: true, force: true });
    });
    const input = await png();
    function upload() {
        return storeUpload(new Request("http://localhost", { method: "POST", body: new Uint8Array(input),
            headers: { "content-length": String(input.length) } }), "support", "tester");
    }
    const token = await upload();
    const replyUpload = await storeUpload(new Request("http://localhost", { method: "POST", body: new Uint8Array(input),
        headers: { "content-length": String(input.length) } }), "reply", "tester");
    const richContent = { type: "doc", content: [{ type: "image", attrs: { index: 0, offset: 26 } }] };
    const reply = await saveReplyContent({ richContent, images: [{ upload: replyUpload }] }, [], async data => data);
    assert.equal(reply.content, "이미지");
    const key = reply.images[0];
    assert.ok((await readImage("reply", key)).length);
    await assert.rejects(saveReplyContent({ richContent, images: [{ key }] }, [], async data => data), ImageError);
    await saveReplyContent({ richContent, images: [{ key }] }, reply.images, async data => data);
    await saveReplyContent({ content: "사진 삭제", images: [] }, reply.images, async data => data);
    await assert.rejects(readImage("reply", key), { code: "ENOENT" });
    const save = async (keys: string[]) => keys;
    await assert.rejects(saveAttachments("notice", [{ upload: token }], [], save), ImageError);
    const images = await saveAttachments("support", [{ upload: token }], [], save);
    assert.notEqual(images[0], token);
    await assert.rejects(saveAttachments("support", [{ upload: token }], [], save), ImageError);
    await assert.rejects(saveAttachments("support", [{ key: images[0] }], [], save), ImageError);
    await assert.rejects(saveAttachments("support", Array(6).fill({ upload: token }), [], save), ImageError);
    await assert.rejects(readImage("support", "../outside"), ImageError);
    assert.deepEqual(await saveAttachments("support", undefined, images, save), images);
    assert.deepEqual(await saveAttachments("support", [{ key: images[0] }], images, save), images);
    await assert.rejects(saveAttachments("support", [{ upload: await upload() }], images,
        async () => { throw new Error("write failed"); }), /write failed/);
    assert.deepEqual((await readdir(join(dir, "support"))).filter(file => file.endsWith(".webp")), [images[0] + ".webp"]);
    const replacement = await saveAttachments("support", [{ upload: await upload() }], images, save);
    await assert.rejects(readImage("support", images[0]), { code: "ENOENT" });
    await deleteImages("support", replacement);
    await assert.rejects(readImage("support", replacement[0]), { code: "ENOENT" });
});
