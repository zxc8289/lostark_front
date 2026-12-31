"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Eye, ImagePlus,
    Italic, PencilLine, Redo2, RemoveFormatting, Strikethrough, Trash2, Underline, Undo2 } from "lucide-react";
import { deleteSelection, toggleMark } from "prosemirror-commands";
import { redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import type { Command, EditorState } from "prosemirror-state";
import { aligns, colorStyle, fonts, palette, postSchema, sizes } from "@/app/lib/post-document";
import { imageTypes, limits } from "@/app/lib/uploads";
import ScheduleSelect from "@/app/components/tasks/ScheduleSelect";
import { alignBlock, createPostEditor, format, imageAttrs, moveImage, selectedImage } from "./editor";
import { PostBody, type PostDraft, type Source } from "./Images";
import "prosemirror-view/style/prosemirror.css";
import "prosemirror-gapcursor/style/gapcursor.css";

type Props = Source & {
    draft: PostDraft;
    title: string;
    onChange: (draft: PostDraft) => void;
    disabled: boolean;
    anonymous?: boolean;
};

const markTools = [
    ["bold", "굵게", Bold], ["italic", "기울임", Italic], ["underline", "밑줄", Underline], ["strike", "취소선", Strikethrough],
] as const;
const alignTools = [AlignLeft, AlignCenter, AlignRight];
const colors = ["빨강", "주황", "노랑", "초록", "청록", "파랑", "보라", "분홍"];

function Tool({ name, active, click, disabled, children }: {
    name: string; active?: boolean; click: () => void; disabled?: boolean; children: ReactNode;
}) {
    return <button type="button" className="post-tool" onMouseDown={e => e.preventDefault()} onClick={click}
        title={name} aria-label={name} aria-pressed={active} disabled={disabled}>{children}</button>;
}

export default function PostEditor(props: Props) {
    const { board, id, draft, disabled, anonymous, title, guestKey } = props;
    const [state, refresh] = useState<EditorState>();
    const [error, setError] = useState("");
    const [preview, setPreview] = useState(false);
    const [picker, setPicker] = useState(false);
    const host = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const editor = useRef<ReturnType<typeof createPostEditor> | null>(null);
    const initial = useRef(draft);
    const change = useRef(props.onChange);
    useEffect(() => { change.current = props.onChange; }, [props.onChange]);
    useEffect(() => {
        const instance = createPostEditor(host.current!, { board, id, guestKey }, initial.current,
            next => change.current(next), refresh, setError);
        editor.current = instance;
        return () => { editor.current = null; instance.view.destroy(); };
    }, [board, id, guestKey]);
    useEffect(() => {
        editor.current?.view.setProps({ editable: () => !disabled && !preview });
    }, [disabled, preview]);

    function run(command: Command, focus = true) {
        const view = editor.current?.view;
        if (!view?.editable) return;
        command(view.state, view.dispatch, view);
        if (focus) {
            view.focus();
            setPicker(false);
        }
    }

    const image = state && selectedImage(state);
    const selection = state?.selection;
    const marks = state?.storedMarks ?? (selection && !selection.empty && selection.$from.nodeAfter?.isText
        ? selection.$from.nodeAfter.marks : selection?.$from.marks()) ?? [];
    const value = (name: string) => marks.find(m => m.type.name === name)?.attrs.value;
    const position = image ? image.attrs.offset ?? aligns.indexOf(image.attrs.align) * 50 : 0;
    const align = image ? aligns[position / 50] : state?.selection.$from.parent.attrs.align;
    const count = draft.images.length;
    return <div className="space-y-2">
        <div className={board === "reply" ? "post-composer post-reply" : "post-composer"}>
            <fieldset disabled={disabled} className="post-tools" aria-label={board === "reply" ? "댓글 편집 도구" : "본문 편집 도구"}>
                {!preview && state && <>
                    <div className="post-controls">
                        <Tool name="실행 취소" disabled={!undoDepth(state)} click={() => run(undo)}><Undo2 size={15}/></Tool>
                        <Tool name="다시 실행" disabled={!redoDepth(state)} click={() => run(redo)}><Redo2 size={15}/></Tool>
                    </div>
                    {image ? <div className="post-controls flex-wrap">
                        <Tool name="이미지 위로 이동" disabled={!state.selection.$from.nodeBefore} click={() => run(moveImage(-1))}><ArrowUp size={16}/></Tool>
                        <Tool name="이미지 아래로 이동" disabled={!state.selection.$to.nodeAfter} click={() => run(moveImage(1))}><ArrowDown size={16}/></Tool>
                        <Tool name="원본 크기" active={!image.attrs.width} click={() => run(imageAttrs({ width: 0 }))}>원본</Tool>
                        <span>너비</span>
                        <input type="range" aria-label="이미지 너비" min="10" max="100" step="1"
                            className="w-24 accent-[#5B69FF]" value={image.attrs.width || 100}
                            onChange={e => run(imageAttrs({ width: Number(e.target.value) }), false)}/>
                        <span className="w-10 text-center tabular-nums">{image.attrs.width ? image.attrs.width + "%" : "자동"}</span>
                        <label className="flex items-center gap-1 px-1" title="이미지 양옆에 여백이 있으면 좌우로 이동할 수 있어요.">
                            위치
                            <input type="range" aria-label="이미지 가로 위치" min="0" max="100" className="w-20 accent-[#5B69FF]"
                                disabled={image.attrs.width === 100}
                                value={position}
                                onChange={e => run(imageAttrs({ offset: Number(e.target.value) }), false)}/>
                        </label>
                        <Tool name="이미지 삭제" click={() => run(deleteSelection)}><Trash2 size={15} className="text-red-400"/></Tool>
                    </div> : <>
                        <div className="post-controls">
                            <ScheduleSelect compact label="글꼴" value={value("font") || "sans"}
                                values={Object.keys(fonts)} format={v => fonts[v as keyof typeof fonts][0]}
                                onChange={v => run(format("font", v === "sans" ? undefined : v))}/>
                            <ScheduleSelect compact label="글자 크기" value={String(value("size") || 16)}
                                values={sizes.map(String)} format={v => v + "px"}
                                onChange={v => run(format("size", v === "16" ? undefined : Number(v)))}/>
                        </div>
                        <div className="post-controls">
                            {markTools.map(([name, label, Icon]) => <Tool key={name} name={label}
                                active={state.selection.empty ? marks.some(m => m.type.name === name)
                                    : state.doc.rangeHasMark(state.selection.from, state.selection.to, postSchema.marks[name])}
                                click={() => run(toggleMark(postSchema.marks[name]))}><Icon size={16}/></Tool>)}
                            <div className="relative">
                                <Tool name="글자 색상" active={picker} click={() => setPicker(!picker)}>
                                    <span className="font-bold leading-4 text-sm border-b-[3px]" style={{ borderColor: value("color") ? colorStyle(value("color")) : "currentColor" }}>A</span>
                                </Tool>
                                {picker && <>
                                    <button type="button" aria-label="색상 닫기" className="fixed inset-0 z-30" onClick={() => setPicker(false)}/>
                                    <div className="post-palette" onKeyDown={e => { if (e.key === "Escape") setPicker(false); }}>
                                        {palette.map((c, i) => <button type="button" key={c} aria-label={colors[i]} title={colors[i]}
                                            className="size-6 rounded-full hover:scale-110" style={{ backgroundColor: colorStyle(c) }}
                                            onMouseDown={e => e.preventDefault()} onClick={() => run(format("color", c))}/>)}
                                        <label className="col-span-2 flex items-center gap-1 cursor-pointer">
                                            <input type="color" aria-label="직접 색상 선택" className="size-6 cursor-pointer" value={value("color")?.startsWith("#") ? value("color") : "#5b69ff"}
                                                onChange={e => run(format("color", e.target.value), false)}/>직접
                                        </label>
                                        <button type="button" className="col-span-2 post-tool" onClick={() => run(format("color"))}>기본색</button>
                                    </div>
                                </>}
                            </div>
                            <Tool name="글자 서식 지우기" click={() => run(format())}><RemoveFormatting size={16}/></Tool>
                        </div>
                    </>}
                    <div className="post-controls">
                        {aligns.map((a, i) => {
                            const Icon = alignTools[i];
                            return <Tool key={a} name={["왼쪽 정렬", "가운데 정렬", "오른쪽 정렬"][i]}
                                active={align === a} click={() => run(alignBlock(a))}><Icon size={16}/></Tool>;
                        })}
                    </div>
                    <Tool name="이미지 삽입" disabled={count >= limits[board]} click={() => input.current?.click()}>
                        <ImagePlus size={16}/>이미지 <span className="text-gray-400">{count}/{limits[board]}</span>
                    </Tool>
                </>}
                <input hidden ref={input} type="file" accept={imageTypes.join(",")} multiple onChange={e => {
                    if (e.target.files) editor.current?.addFiles(e.target.files);
                    e.target.value = "";
                }}/>
                <div className="ml-auto">
                    <Tool name={preview ? "편집으로 돌아가기" : "미리보기"} active={preview}
                        click={() => { setPreview(!preview); setPicker(false); }}>
                        {preview ? <><PencilLine size={15}/>편집</> : <><Eye size={15}/>미리보기</>}
                    </Tool>
                </div>
            </fieldset>
            <div ref={host} hidden={preview} className="post-input"
                data-placeholder={board === "reply" ? "댓글을 입력해주세요..." : board === "notice" ? "공지 내용을 입력해주세요..." : "문의 내용을 입력해주세요..."}/>
            {preview && <div className="post-preview">
                {title && <h2 className="text-2xl sm:text-4xl font-bold text-white pb-6 border-b border-[var(--overlay-ink)]/10 break-keep wrap-anywhere">{title}</h2>}
                <PostBody {...draft} board={board} id={id} guestKey={guestKey}/>
            </div>}
        </div>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-400">
            {board !== "notice" && count > 0 && <span>{anonymous ? "글은 공개되며 사진은 작성자와 관리자만 볼 수 있어요." : "첨부 이미지가 공개돼요."}</span>}
            <span className="ml-auto">이미지 장당 5MB · Ctrl+V{board !== "notice" && "　" + draft.content.length.toLocaleString() + " / 5,000"}</span>
        </div>
    </div>;
}
