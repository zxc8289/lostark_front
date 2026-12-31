import { baseKeymap, splitBlockKeepMarks, toggleMark } from "prosemirror-commands";
import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { closeHistory, history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Fragment, Slice, type Node as DocNode } from "prosemirror-model";
import { EditorState, NodeSelection, Plugin, Selection, type Command } from "prosemirror-state";
import { EditorView, type NodeView } from "prosemirror-view";
import { postSchema as schema, clipboardText, exportDocument, imagePlacement, pastedText, plainText, readDocument } from "@/app/lib/post-document";
import { dropImage, horizontalOffset } from "./image-move";
import { checkImage } from "@/app/lib/upload-client";
import { limits } from "@/app/lib/uploads";
import { loadPhoto, type Attachment, type PostDraft, type Source } from "./Images";

export function selectedImage(state: EditorState) {
    const selection = state.selection;
    return selection instanceof NodeSelection && selection.node.type === schema.nodes.image ? selection.node : null;
}

export function imageAttrs(attrs: { width?: number; align?: string; offset?: number | null }): Command {
    return (state, dispatch) => {
        const node = selectedImage(state);
        if (!node) return false;
        const pos = state.selection.from;
        const tr = state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
        dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, pos)));
        return true;
    };
}

export function moveImage(direction: -1 | 1): Command {
    return (state, dispatch) => {
        const node = selectedImage(state);
        const { from, to, $from, $to } = state.selection;
        const neighbor = direction < 0 ? $from.nodeBefore : $to.nodeAfter;
        if (!node || !neighbor) return false;
        const pos = from + direction * neighbor.nodeSize;
        const tr = state.tr.delete(from, to).insert(pos, node);
        dispatch?.(closeHistory(tr).setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView());
        return true;
    };
}

export function alignBlock(align: string): Command {
    return (state, dispatch) => {
        if (selectedImage(state)) return imageAttrs({ align, offset: null })(state, dispatch);
        const { from, to } = state.selection;
        const tr = state.tr;
        state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type === schema.nodes.paragraph) tr.setNodeMarkup(pos, undefined, { align });
        });
        if (state.storedMarks) tr.setStoredMarks(state.storedMarks);
        dispatch?.(tr);
        return true;
    };
}

export function format(name?: "font" | "size" | "color", value?: string | number): Command {
    return (state, dispatch) => {
        const { from, to, empty } = state.selection;
        const tr = state.tr;
        const type = name && schema.marks[name];
        const mark = type && value ? type.create({ value }) : null;
        if (empty) {
            if (!type) tr.setStoredMarks([]);
            else if (mark) tr.addStoredMark(mark);
            else tr.removeStoredMark(type);
        } else {
            tr.removeMark(from, to, type || null);
            if (mark) tr.addMark(from, to, mark);
        }
        dispatch?.(tr);
        return true;
    };
}

function imageView(node: DocNode, source: Source, assets: Attachment[]): NodeView {
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.alt = "첨부 이미지";
    img.draggable = false;
    figure.appendChild(img);
    function size(current: DocNode) {
        figure.dataset.align = current.attrs.align;
        Object.assign(figure.style, imagePlacement(current.attrs));
    }
    size(node);
    const destroy = loadPhoto(source, assets[node.attrs.index], url => { img.src = url; }, () => { img.alt = "이미지 로드 실패"; });
    return {
        dom: figure, destroy,
        update(next) {
            if (next.type !== node.type || next.attrs.index !== node.attrs.index) return false;
            size(next);
            return true;
        },
    };
}

export function createPostEditor(host: HTMLElement, source: Source, initial: PostDraft,
    changed: (draft: PostDraft) => void, refresh: (state: EditorState) => void, error: (value: string) => void) {
    const { board } = source;
    const assets = [...initial.images];
    const limit = limits[board];
    const doc = readDocument(board, initial.content, assets.length, initial.richContent);
    const paragraph = () => schema.nodes.paragraph.create();
    const bounded = new Plugin({
        filterTransaction(tr) {
            if (!tr.docChanged) return true;
            let count = 0;
            tr.doc.forEach(node => { if (node.type === schema.nodes.image) count++; });
            if (count > limit) {
                error("이미지는 최대 " + limit + "장까지 첨부할 수 있어요.");
                return false;
            }
            if (board !== "notice" && plainText(tr.doc).length > 5000) {
                error("5,000자까지 작성할 수 있어요.");
                return false;
            }
            return true;
        },
        appendTransaction(transactions, _, state) {
            if (transactions.some(tr => tr.docChanged) && state.doc.lastChild?.type === schema.nodes.image) {
                return state.tr.insert(state.doc.content.size, paragraph());
            }
            return null;
        },
    });
    const start = doc.lastChild?.type === schema.nodes.image ? doc.copy(doc.content.append(Fragment.from(paragraph()))) : doc;
    const state = EditorState.create({ doc: start, plugins: [
        bounded, history(), dropCursor({ color: "#737fff", width: 3 }), gapCursor(),
        keymap({
            "Mod-z": undo, "Mod-y": redo, "Shift-Mod-z": redo,
            "Mod-b": toggleMark(schema.marks.bold), "Mod-i": toggleMark(schema.marks.italic),
            "Mod-u": toggleMark(schema.marks.underline), "Shift-Mod-s": toggleMark(schema.marks.strike),
            "Alt-ArrowUp": moveImage(-1), "Alt-ArrowDown": moveImage(1),
            "Shift-Enter": (state, dispatch) => {
                if (!state.selection.$from.parent.inlineContent) return false;
                dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hardBreak.create()).scrollIntoView());
                return true;
            },
            Enter: (state, dispatch) => {
                if (!selectedImage(state)) return splitBlockKeepMarks(state, dispatch);
                const pos = state.selection.to;
                const tr = state.tr.insert(pos, paragraph());
                dispatch?.(tr.setSelection(Selection.near(tr.doc.resolve(pos + 1))).scrollIntoView());
                return true;
            },
        }), keymap(baseKeymap),
    ] });
    let drag: { figure: HTMLElement; grabX: number } | undefined;
    const view: EditorView = new EditorView(host, {
        state,
        attributes: { class: "post-body text-gray-300", "role": "textbox", "aria-multiline": "true",
            "aria-label": board === "reply" ? "댓글 내용" : board === "notice" ? "공지 내용" : "문의 내용" },
        nodeViews: { image: node => imageView(node, source, assets) },
        dispatchTransaction(tr) {
            if (tr.docChanged && selectedImage(view.state) && !(tr.selection instanceof NodeSelection)) {
                closeHistory(tr);
            }
            const next = view.state.apply(tr);
            if (next === view.state) return;
            view.updateState(next);
            refresh(next);
            if (tr.docChanged) {
                error("");
                changed(exportDocument(next.doc, assets));
            }
        },
        clipboardTextSerializer: clipboardText,
        clipboardTextParser: (text, context) => pastedText(text, context),
        handlePaste: (view, event, slice, plain) => {
            const data = event.clipboardData;
            if (data?.files.length) {
                addFiles(data.files);
                return true;
            }
            if (plain || !data?.getData("text/html")) return false;
            const text = data.getData("text/plain");
            if (!/[\r\n]/.test(text)) return false;
            const restored = pastedText(text, view.state.selection.$from, slice);
            if (restored === slice) return false;
            view.dispatch(view.state.tr.replaceSelection(restored).scrollIntoView()
                .setMeta("paste", true).setMeta("uiEvent", "paste"));
            return true;
        },
        handleDOMEvents: {
            dragstart(_, event) {
                const figure = event.target instanceof Element ? event.target.closest("figure") : null;
                drag = figure ? { figure, grabX: event.clientX - figure.getBoundingClientRect().left } : undefined;
                return false; // Keep the browser drag preview and ProseMirror drop cursor.
            },
            dragend() { drag = undefined; return false; },
        },
        handleDrop: (view, event) => {
            if (drag && view.dragging && drag.figure.parentElement === view.dom) {
                const { figure, grabX } = drag;
                drag = undefined;
                const box = figure.getBoundingClientRect();
                const root = view.dom.getBoundingClientRect();
                const style = getComputedStyle(view.dom);
                const padding = parseFloat(style.paddingLeft);
                const space = view.dom.clientWidth - padding - parseFloat(style.paddingRight) - box.width;
                const offset = horizontalOffset(event.clientX - root.left - padding - grabX, space);
                const from = view.posAtDOM(view.dom, Array.prototype.indexOf.call(view.dom.childNodes, figure));
                const target = event.clientY >= box.top && event.clientY <= box.bottom
                    ? from : view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
                if (target !== undefined) {
                    const tr = dropImage(view.state, from, target, offset);
                    if (tr) view.dispatch(tr);
                    view.focus();
                }
                return true;
            }
            const files = event.dataTransfer?.files;
            if (!files?.length) return false;
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            addFiles(files, pos);
            return true;
        },
    });

    function addFiles(files: FileList, pos?: number) {
        if (!view.editable || !files.length) return;
        const selected = Array.from(files);
        try { selected.forEach(checkImage); }
        catch (e) { error((e as Error).message); return; }
        if (selected.length + exportDocument(view.state.doc, assets).images.length > limit) {
            error("이미지는 최대 " + limit + "장까지 첨부할 수 있어요.");
            return;
        }
        const tr = view.state.tr;
        const nodes = selected.map(file => schema.nodes.image.create({ index: assets.push(file) - 1, width: 0, align: "center" }));
        const insertAt = pos ?? (selectedImage(view.state) ? view.state.selection.to : undefined);
        if (insertAt !== undefined) tr.insert(insertAt, nodes);
        else tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0));
        tr.doc.forEach((node, at) => {
            if (node.type === schema.nodes.image && node.attrs.index === assets.length - 1)
                tr.setSelection(NodeSelection.create(tr.doc, at));
        });
        view.dispatch(closeHistory(tr).scrollIntoView());
        view.focus();
    }
    refresh(view.state);
    return { view, addFiles };
}
