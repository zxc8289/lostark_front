import type { Db, Document } from "mongodb";

// Resolve the current avatar in one query. Anonymous replies have no saved authorImage.
export async function authorImages(db: Db, rows: Document[]) {
    const visible = (row: Document) => row.authorImage && row.authorId && !row.isAnonymous && !row.isStaff && !row.isDeleted;
    const ids = [...new Set(rows.filter(visible).map(row => String(row.authorId)))];
    const users = ids.length ? await db.collection("users")
        .find({ id: { $in: ids } }, { projection: { id: 1, image: 1 } }).toArray() : [];
    const images = new Map(users.map(user => [user.id, user.image]));
    return (row: Document) => {
        if (row.isAnonymous || row.isStaff || row.isDeleted || !row.authorImage) return null;
        if (!row.authorId) return row.authorImage;
        return images.get(String(row.authorId)) ?? null;
    };
}
