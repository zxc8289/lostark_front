export const maxBytes = 5 * 1024 * 1024;
export const imageTypes = ["image/jpeg", "image/png", "image/webp"];
export const limits = { notice: 20, support: 5, reply: 5 };
export type Board = keyof typeof limits;
export type ImageKind = Board | "profile";

export function imageUrl(kind: ImageKind, id: string, key: string) {
    return "/api/images/" + kind + "/" + encodeURIComponent(id) + "?v=" + key;
}

export function imageMarker(index: number) {
    return "[이미지 " + (index + 1) + "]";
}

export const markerPattern = /\[이미지 ([1-9]\d?)\]/g;
