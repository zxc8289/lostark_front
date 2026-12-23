export { raidDifficultyLabel as getRaidDifficultyLabel } from "@/server/data/raids";

export function difficultyTone(key: string): "하드" | "나메" | "싱글" | "노말" {
    if (key.endsWith("하드")) return "하드";
    if (key.endsWith("마스터") || key === "나메") return "나메";
    return key === "싱글" ? "싱글" : "노말";
}
