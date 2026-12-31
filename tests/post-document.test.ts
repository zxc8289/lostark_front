import test from "node:test";
import assert from "node:assert/strict";
import { EditorState, TextSelection } from "prosemirror-state";
import { history, undo } from "prosemirror-history";
import { dropImage, horizontalOffset } from "../src/app/support/image-move";
import { clipboardText, exportDocument, imagePlacement, pastedText, plainText, postSchema, readDocument, validatePost } from "../src/app/lib/post-document";

const image = (index: number, width = 0) => ({ type: "image", attrs: { index, width, align: "right" } });
const text = (value: string, marks: object[] = []) => ({ type: "text", text: value, marks });
const paragraph = (...content: object[]) => ({ type: "paragraph", attrs: { align: "center" }, content });
const documentOf = (...content: object[]) => ({ type: "doc" as const, content });

test("이미지 드래그는 잡은 지점과 남는 너비를 기준으로 위치를 저장하고 범위를 벗어나지 않는다", () => {
    assert.equal(horizontalOffset(120, 400), 30);
    assert.equal(horizontalOffset(-10, 400), 0);
    assert.equal(horizontalOffset(405, 400), 100);
    assert.equal(horizontalOffset(0, 0), null);
    const doc = postSchema.nodeFromJSON(documentOf(image(0, 40), paragraph(text("내용"))));
    const state = EditorState.create({ doc, plugins: [history()] });
    const next = state.apply(dropImage(state, 0, 0, 37)!);
    const draft = exportDocument(next.doc, ["photo"]);
    for (const board of ["notice", "support", "reply"] as const) {
        const saved = validatePost(board, draft.richContent, 1);
        const reopened = readDocument(board, saved.content, 1, saved.richContent);
        assert.ok(reopened.eq(next.doc));
        const style = imagePlacement(reopened.firstChild!.attrs);
        assert.equal(style.left, "37%");
        assert.equal(style.transform, "translateX(-37%)");
        assert.equal(style.width, "40%");
    }
    assert.ok(undo(next, tr => assert.ok(tr.doc.eq(doc))));
    for (const offset of [-1, 101, 0.5, "50%", false]) {
        const bad = { type: "image", attrs: { index: 0, offset } };
        assert.throws(() => validatePost("reply", documentOf(bad), 1));
    }
});

test("댓글 사진을 문장 중간과 다른 사진 위로 옮겨도 서식과 첨부 순서가 유지된다", () => {
    const doc = postSchema.nodeFromJSON(documentOf(image(0), paragraph(text("가나다라", [{ type: "bold" }])), image(1)));
    const state = EditorState.create({ doc });
    const split = state.apply(dropImage(state, 0, 4, 67)!);
    assert.equal(split.doc.toString(), 'doc(paragraph(bold("가나")), image, paragraph(bold("다라")), image)');
    const last = split.doc.content.size - 1;
    const next = split.apply(dropImage(split, last, 0, 15)!);
    const draft = exportDocument(next.doc, ["first", "second"]);
    assert.deepEqual(draft.images, ["second", "first"]);
    assert.equal(validatePost("reply", draft.richContent, 2).content, "가나\n다라");
    assert.equal(next.selection.from, 0);
});

test("문장 중간에 붙여넣은 연속 빈 줄은 저장과 재편집 후에도 유지된다", () => {
    for (const board of ["notice", "support"] as const) {
        const doc = readDocument(board, "앞뒤", 0);
        const state = EditorState.create({ doc, selection: TextSelection.create(doc, 2) });
        const slice = pastedText("\r\n\r\n공지\r\n\r\n\r\n- 항목\n\n", state.selection.$from);
        const next = state.tr.replaceSelection(slice).doc;
        const saved = validatePost(board, next.toJSON(), 0);
        const reopened = readDocument(board, saved.content, 0, saved.richContent);
        assert.equal(plainText(reopened), "앞\n\n공지\n\n\n- 항목\n\n뒤");
        assert.equal(clipboardText(reopened.slice(0)), plainText(reopened));
    }
});

test("서식이 있는 글에서 빠진 빈 줄은 복원하고 굵은 제목과 기존 줄바꿈은 유지한다", () => {
    const doc = postSchema.nodeFromJSON(documentOf(paragraph(text("제목", [{ type: "bold" }])), paragraph(text("본문"))));
    const slice = pastedText("제목\n\n본문", doc.resolve(1), doc.slice(0));
    assert.equal(clipboardText(slice), "제목\n\n본문");
    assert.equal(slice.content.firstChild?.firstChild?.marks[0].type.name, "bold");
    const wrapped = postSchema.nodeFromJSON(documentOf(paragraph(text("첫째"), { type: "hardBreak" }, text("둘째")))).slice(0);
    assert.equal(pastedText("첫째\n둘째", doc.resolve(1), wrapped), wrapped);
});

test("기존 공지의 사진 순서를 보존하고 본문에 빠진 사진만 마지막에 붙인다", () => {
    const original = readDocument("notice", "첫 줄[이미지 2]다음 줄[이미지 1][이미지 2]", 3);
    const output = exportDocument(original, ["a", "b", "c"]);
    assert.deepEqual(output.images, ["b", "a", "c"]);
    assert.equal(output.content, "첫 줄\n다음 줄");
    assert.deepEqual(output.richContent.content.map(n => (n as {type: string}).type),
        ["paragraph", "image", "paragraph", "image", "image"]);
    assert.doesNotThrow(() => validatePost("notice", output.richContent, 3));
});

test("기존 문의의 이미지 문구와 줄바꿈은 그대로 남는다", () => {
    const doc = readDocument("support", "[이미지 1]\r\n\r\n끝", 1);
    assert.equal(plainText(doc), "[이미지 1]\n\n끝");
    assert.equal(doc.lastChild?.type.name, "image");
});

test("편집 후 사진 번호, 정렬, 너비와 글자 서식이 저장 및 재편집 시 유지된다", () => {
    const marks = [{ type: "bold" }, { type: "font", attrs: { value: "serif" } },
        { type: "size", attrs: { value: 24 } }, { type: "color", attrs: { value: "#123456" } }];
    const body = paragraph(text("앞", marks), { type: "hardBreak" }, text("뒤"));
    const edited = postSchema.nodeFromJSON(documentOf(image(2, 45), body, image(0)));
    const draft = exportDocument(edited, ["a", "deleted", "b"]);
    assert.deepEqual(draft.images, ["b", "a"]);
    const saved = validatePost("support", draft.richContent, 2);
    assert.equal(saved.content, "앞\n뒤");
    const reopened = readDocument("support", saved.content, 2, saved.richContent);
    assert.ok(reopened.eq(postSchema.nodeFromJSON(documentOf(image(0, 45), body, image(1)))));
    assert.equal(validatePost("notice", documentOf(image(0)), 1).content, "이미지");
});

test("외부 요소와 허용하지 않은 스타일, 잘못된 첨부 번호 및 수량을 거부한다", () => {
    for (const [type, value] of [["color", "red;background:url(external)"], ["font", "constructor"], ["size", 100]]) {
        assert.throws(() => validatePost("notice", documentOf(paragraph(text("test", [{ type, attrs: { value } }]))), 0));
    }
    assert.throws(() => validatePost("notice", documentOf({ type: "iframe" }), 0));
    assert.throws(() => validatePost("notice", documentOf(image(0, 101)), 1));
    assert.throws(() => validatePost("notice", documentOf(image(1)), 1));
    assert.throws(() => validatePost("notice", documentOf(image(0)), 2));
    assert.throws(() => validatePost("support", documentOf(...Array(6).fill(image(0))), 1));
    assert.throws(() => validatePost("support", documentOf(paragraph(text(" "))), 0));
    assert.throws(() => validatePost("support", documentOf(paragraph(text("가".repeat(5001)))), 0));
});
