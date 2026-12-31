import { closeHistory } from "prosemirror-history";
import { NodeSelection, type EditorState } from "prosemirror-state";

export function horizontalOffset(left: number, space: number) {
    return space > 0 ? Math.round(Math.max(0, Math.min(1, left / space)) * 100) : null;
}

// Both positions refer to the document before the drop. A drop inside text splits the paragraph.
export function dropImage(state: EditorState, from: number, target: number, offset: number | null) {
    const node = state.doc.nodeAt(from);
    if (!node || node.type !== state.schema.nodes.image) return;
    const attrs = offset === null ? node.attrs : { ...node.attrs, offset };
    const moved = node.type.create(attrs);
    const tr = state.tr;
    if (target === from || target === from + node.nodeSize) {
        tr.setNodeMarkup(from, undefined, attrs);
        tr.setSelection(NodeSelection.create(tr.doc, from));
    } else {
        tr.delete(from, from + node.nodeSize);
        const pos = tr.mapping.map(target);
        tr.replaceRangeWith(pos, pos, moved);
        let inserted = -1;
        tr.doc.forEach((child, at) => { if (child === moved) inserted = at; });
        if (inserted < 0) return;
        tr.setSelection(NodeSelection.create(tr.doc, inserted));
    }
    return closeHistory(tr).setMeta("uiEvent", "drop").scrollIntoView();
}
