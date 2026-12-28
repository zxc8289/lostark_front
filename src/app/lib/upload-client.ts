import { imageTypes, maxBytes, type ImageKind } from "./uploads";

export function checkImage(file: File) {
    if (!imageTypes.includes(file.type)) throw new Error("JPG, PNG, WebP 이미지만 사용할 수 있어요.");
    if (!file.size || file.size > maxBytes) throw new Error("이미지는 장당 5MB까지 첨부할 수 있어요.");
}

// Keep each request below the default nginx body limit. The server always validates and re-encodes it.
async function prepare(file: File, profile: boolean) {
    checkImage(file);
    const limit = 950 * 1024;
    if (file.size <= limit) return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) throw new Error("이미지를 읽을 수 없어요.");
    try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("이미지를 변환할 수 없어요.");
        const width = profile ? Math.min(bitmap.width, bitmap.height) : bitmap.width;
        const height = profile ? width : bitmap.height;
        const scale = Math.min(1, (profile ? 512 : 1920) / width, 2560 / height);
        for (const quality of [0.93, 0.82, 0.7, 0.6]) {
            const ratio = quality < 0.7 ? scale * 0.65 : scale;
            canvas.width = Math.max(1, Math.round(width * ratio));
            canvas.height = Math.max(1, Math.round(height * ratio));
            ctx.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2,
                width, height, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
            if (blob && blob.size <= limit) return blob;
        }
        throw new Error("이미지 크기를 조금 줄여서 다시 첨부해주세요.");
    } finally { bitmap.close(); }
}

export async function uploadImage(kind: ImageKind, file: File | null) {
    const response = await fetch("/api/images", {
        method: file ? "POST" : "DELETE",
        headers: { "x-image-kind": kind, "Content-Type": "application/octet-stream" },
        body: file ? await prepare(file, kind === "profile") : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.error || "이미지 업로드에 실패했어요.");
    return data.upload as string | undefined;
}
