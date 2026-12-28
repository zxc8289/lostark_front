import { validatePost } from "@/app/lib/post-document";
import type { Board } from "@/app/lib/uploads";
import { ImageError } from "./image-store";

export function formattedPost(board: Board, richContent: unknown, images: string[]) {
    if (richContent == null) return { richContent: null };
    try {
        return validatePost(board, richContent, images.length);
    } catch {
        throw new ImageError("본문의 길이와 이미지, 글자 서식을 확인해주세요.");
    }
}
