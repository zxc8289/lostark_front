import { Fragment, Schema, Slice, type Node as DocNode, type MarkSpec, type ResolvedPos } from "prosemirror-model";
import { imageMarker, limits, markerPattern, type Board } from "./uploads";

export const fonts = {
    sans: ["기본 글꼴", "var(--font-pretendard)"],
    gothic: ["고딕", '"Malgun Gothic", "Apple SD Gothic Neo", sans-serif'],
    serif: ["명조", 'Batang, "AppleMyungjo", "Noto Serif KR", serif'],
    mono: ["고정폭", 'Consolas, "D2Coding", monospace'],
} as const;
export const sizes = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40];
export const aligns = ["left", "center", "right"] as const;
export const palette = ["red", "orange", "gold", "green", "teal", "blue", "purple", "pink"];
export const colorStyle = (value: string) => palette.includes(value) ? "var(--post-" + value + ")" : value;
export const fontStyle = (value: keyof typeof fonts) => fonts[value][1];

// Offset is a percentage of the space left after the image, including at its natural width.
export function imagePlacement({ width, offset }: DocNode["attrs"]) {
    return {
        width: width ? width + "%" : "fit-content",
        marginInline: offset == null ? "" : "0",
        left: offset == null ? "" : offset + "%",
        transform: offset == null ? "" : "translateX(-" + offset + "%)",
    };
}

function validate(test: (value: string | number) => boolean) {
    return (value: string | number) => { if (!test(value)) throw new Error("잘못된 서식입니다."); };
}
const align = { default: "left", validate: validate(v => aligns.some(a => a === v)) };
function styleMark(property: string, check: (value: string | number) => boolean, style: (value: string) => string): MarkSpec {
    return {
        attrs: { value: { validate: validate(check) } },
        toDOM: mark => ["span", { style: property + ": " + style(mark.attrs.value) }, 0],
    };
}

// Only text, paragraphs and references to attachments can be stored. No HTML or image URLs.
export const postSchema = new Schema({
    nodes: {
        doc: { content: "block+" },
        paragraph: {
            group: "block", content: "inline*", attrs: { align },
            parseDOM: [{ tag: "p" }],
            toDOM: node => ["p", { style: "text-align: " + node.attrs.align }, 0],
        },
        text: { group: "inline" },
        hardBreak: { group: "inline", inline: true, selectable: false,
            parseDOM: [{ tag: "br" }], toDOM: () => ["br"] },
        image: {
            group: "block", draggable: true, atom: true,
            attrs: {
                index: { validate: validate(v => typeof v === "number" && Number.isSafeInteger(v) && v >= 0) },
                offset: { default: null, validate: validate(v => v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100)) },
                width: { default: 0, validate: validate(v => typeof v === "number" && Number.isInteger(v) && (v === 0 || (v >= 10 && v <= 100))) },
                align,
            },
            toDOM: () => ["figure", "이미지"],
        },
    },
    marks: {
        bold: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: () => ["strong", 0] },
        italic: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: () => ["em", 0] },
        underline: { parseDOM: [{ tag: "u" }], toDOM: () => ["u", 0] },
        strike: { parseDOM: [{ tag: "s" }], toDOM: () => ["s", 0] },
        font: styleMark("font-family", v => typeof v === "string" && Object.hasOwn(fonts, v), v => fontStyle(v as keyof typeof fonts)),
        size: styleMark("font-size", v => typeof v === "number" && sizes.includes(v), v => v + "px"),
        color: styleMark("color", v => typeof v === "string" && (palette.includes(v) || /^#[\da-f]{6}$/i.test(v)), colorStyle),
    },
});

export type PostDocument = { type: "doc"; content: object[] };

export function clipboardText(slice: Slice) {
    return slice.content.textBetween(0, slice.content.size, "\n", "\n");
}

// Preserve each line, including empty ones. Some apps copy paragraph spacing only
// in text/plain, so reuse the formatted paragraphs when their text matches.
export function pastedText(text: string, context: ResolvedPos, html?: Slice) {
    const lines = text.split(/\r\n?|\n/);
    if (html && lines.length <= clipboardText(html).split("\n").length) return html;

    const formatted = html?.content.content.filter(node => node.isTextblock && node.textContent.trim()) ?? [];
    const nonEmpty = lines.filter(line => line.trim());
    const matches = formatted.length === nonEmpty.length &&
        formatted.every((node, i) => node.textContent === nonEmpty[i]);
    const marks = context.marks();
    const attrs = context.parent.isTextblock ? context.parent.attrs : null;
    let index = 0;
    const blocks = lines.map(line => {
        if (matches && line.trim()) return formatted[index++];
        return postSchema.nodes.paragraph.create(attrs, line ? postSchema.text(line, marks) : null);
    });
    return Slice.maxOpen(Fragment.from(blocks));
}

export function plainText(doc: DocNode) {
    const lines: string[] = [];
    doc.forEach(node => {
        if (node.type === postSchema.nodes.paragraph) lines.push(node.textBetween(0, node.content.size, "", "\n"));
    });
    return lines.join("\n");
}

export function readDocument(board: Board, text: string, imageCount: number, rich?: PostDocument | null) {
    if (rich) {
        const doc = postSchema.nodeFromJSON(rich);
        doc.check();
        return doc;
    }
    const blocks: DocNode[] = [];
    const used = new Set<number>();
    function appendText(part: string) {
        if (!part) return;
        for (const line of part.split(/\r?\n/)) {
            blocks.push(postSchema.nodes.paragraph.create(null, line ? postSchema.text(line) : null));
        }
    }
    function appendImage(index: number) {
        if (used.has(index)) return;
        used.add(index);
        blocks.push(postSchema.nodes.image.create({ index }));
    }
    if (board === "notice" && imageCount) {
        text.split(markerPattern).forEach((part, i) => {
            if (i % 2 === 0) appendText(part);
            else if (Number(part) <= imageCount) appendImage(Number(part) - 1);
            else appendText(imageMarker(Number(part) - 1));
        });
    } else appendText(text);
    for (let i = 0; i < imageCount; i++) appendImage(i);
    if (!blocks.length) blocks.push(postSchema.nodes.paragraph.create());
    return postSchema.nodes.doc.create(null, blocks);
}

// Keep the editor's IDs stable across undo, but send only files still present, in reading order.
export function exportDocument<T>(doc: DocNode, assets: T[]) {
    const images: T[] = [];
    const content: object[] = [];
    doc.forEach(node => {
        if (node.type === postSchema.nodes.image) {
            const asset = assets[node.attrs.index];
            if (asset === undefined) throw new Error("첨부 이미지가 없어요.");
            if (!images.includes(asset)) images.push(asset);
            content.push({ type: "image", attrs: { ...node.attrs, index: images.indexOf(asset) } });
        } else content.push(node.toJSON());
    });
    const richContent: PostDocument = { type: "doc", content };
    return { content: plainText(doc), images, richContent };
}

export function validatePost(board: Board, rich: unknown, imageCount: number) {
    if (JSON.stringify(rich).length > 450000) throw new Error("본문이 너무 깁니다.");
    const doc = postSchema.nodeFromJSON(rich);
    doc.check();
    if (doc.type !== postSchema.topNodeType || doc.marks.length) throw new Error("잘못된 문서입니다.");
    const indices = new Set<number>();
    let count = 0;
    doc.forEach(node => {
        if (node.type !== postSchema.nodes.image) return;
        const index = node.attrs.index;
        if (index >= imageCount || ++count > limits[board]) throw new Error("첨부 이미지가 올바르지 않습니다.");
        indices.add(index);
    });
    if (indices.size !== imageCount) throw new Error("첨부 이미지가 본문과 일치하지 않습니다.");
    const text = plainText(doc);
    if (board !== "notice" && text.length > 5000) throw new Error("5,000자까지 작성할 수 있어요.");
    if (!text.trim() && !count) throw new Error("내용을 입력해주세요.");
    return { richContent: doc.toJSON() as PostDocument, content: text.trim() || "이미지" };
}
