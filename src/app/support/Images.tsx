"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Node as DocNode } from "prosemirror-model";
import { uploadImage } from "@/app/lib/upload-client";
import { imageUrl, type Board } from "@/app/lib/uploads";
import { colorStyle, fontStyle, imagePlacement, readDocument, type PostDocument } from "@/app/lib/post-document";
import "./post.css";

export type Attachment = string | File;
export type Source = { board: Board; id?: string; guestKey?: string };
export type PostDraft = { content: string; images: Attachment[]; richContent?: PostDocument | null };

export async function prepareImages(board: Board, images: Attachment[]) {
    const result = [];
    for (const image of images) {
        result.push(typeof image === "string" ? { key: image } : { upload: await uploadImage(board, image) });
    }
    return result;
}

// Used by both the editable image nodes and the article. Guest keys never enter the URL.
export function loadPhoto(source: Source, image: Attachment, show: (url: string) => void, fail: () => void) {
    let objectUrl = "";
    const controller = new AbortController();
    function showBlob(file: Blob) {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(file);
        show(objectUrl);
    }
    if (typeof image !== "string") showBlob(image);
    else if (source.id) {
        const url = imageUrl(source.board, source.id, image);
        if (!source.guestKey) show(url);
        else fetch(url, { headers: { [source.board === "reply" ? "x-reply-key" : "x-guest-key"]: source.guestKey }, signal: controller.signal, cache: "no-store" })
            .then(res => { if (!res.ok) throw new Error(); return res.blob(); })
            .then(showBlob).catch(() => { if (!controller.signal.aborted) fail(); });
    }
    return () => {
        controller.abort();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
}

function Photo({ source, image, node }: { source: Source; image: Attachment; node: DocNode }) {
    const { board, id, guestKey } = source;
    const direct = typeof image === "string" && id && !guestKey ? imageUrl(board, id, image) : "";
    const [blob, setBlob] = useState("");
    const url = direct || blob;
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        setFailed(false);
        setBlob("");
        if (!direct) return loadPhoto({ board, id, guestKey }, image, setBlob, () => setFailed(true));
    }, [image, board, id, guestKey, direct]);
    if (failed) return <span className="text-xs text-gray-400">이미지 로드 실패</span>;
    if (!url) return null;
    return <figure data-align={node.attrs.align} style={imagePlacement(node.attrs)}>
        <a href={url} target="_blank" rel="noopener noreferrer" className="block cursor-zoom-in">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={"첨부 이미지 " + (node.attrs.index + 1)} loading="lazy" decoding="async" onError={() => setFailed(true)}/>
        </a>
    </figure>;
}

function renderText(node: DocNode, index: number) {
    if (!node.isText) return <br key={index}/>;
    let value: ReactNode = node.text;
    for (const mark of [...node.marks].reverse()) {
        const attr = mark.attrs.value;
        switch (mark.type.name) {
            case "bold": value = <strong>{value}</strong>; break;
            case "italic": value = <em>{value}</em>; break;
            case "underline": value = <u>{value}</u>; break;
            case "strike": value = <s>{value}</s>; break;
            case "color": value = <span style={{ color: colorStyle(attr) }}>{value}</span>; break;
            case "font": value = <span style={{ fontFamily: fontStyle(attr) }}>{value}</span>; break;
            case "size": value = <span style={{ fontSize: attr }}>{value}</span>; break;
        }
    }
    return <span key={index}>{value}</span>;
}

export function PostBody({ content, images = [], richContent, ...source }: Source & Partial<PostDraft> & { content: string }) {
    const doc = readDocument(source.board, content, images.length, richContent);
    return <div className={source.board === "reply" ? "post-body reply-body" : "post-body text-gray-300 pt-8"}>
        {doc.content.content.map((block, i) => {
            if (block.type.name === "image") {
                const image = images[block.attrs.index];
                return image ? <Photo key={i} image={image} node={block} source={source}/> : null;
            }
            return <p key={i} style={{ textAlign: block.attrs.align }}>
                {block.content.content.map(renderText)}
                {(!block.childCount || block.lastChild?.type.name === "hardBreak") && <br/>}
            </p>;
        })}
    </div>;
}
