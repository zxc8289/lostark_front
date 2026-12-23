export { raidDifficultyLabel as getRaidDifficultyLabel } from "@/server/data/raids";

export function difficultyTone(key: string): "하드" | "마스터" | "나메" | "싱글" | "노말" {
    if (key.endsWith("하드")) return "하드";
    if (key.endsWith("마스터")) return "마스터";
    if (key === "나메") return "나메";
    return key === "싱글" ? "싱글" : "노말";
}

const masterCheck = "bg-[#F5B83D] text-[#291B05] border-[#F5B83D]";
export const masterStyle = {
    check: masterCheck,
    active: masterCheck,
    badge: "bg-[#F5B83D]/15 text-[var(--raid-master-text)]",
    idle: "bg-[#F5B83D]/10 text-[var(--raid-master-text)] border-[#F5B83D]/70",
    hover: "hover:bg-[#F5B83D] hover:text-[#291B05]",
    shadow: "shadow-[0_0_15px_rgba(245,184,61,0.3)]",
} as const;

export const gateStyles = {
    하드: {
        check: "bg-[#FF5252] text-white border-[#FF5252]",
        idle: "bg-[#FF5252]/8 text-[#FFB3B3]/80 border-[#FF5252]/40",
        hover: "hover:bg-[#FF5252] hover:text-white",
    },
    노말: {
        check: "bg-[#5B69FF] text-white border-[#5B69FF]",
        idle: "bg-[#5B69FF]/8 text-[#C0C6FF]/85 border-[#5B69FF]/40",
        hover: "hover:bg-[#5B69FF] hover:text-white",
    },
    마스터: masterStyle,
    나메: {
        check: "bg-[#6D28D9] text-white border-[#6D28D9]",
        idle: "bg-[#6D28D9]/8 text-[#D6BCFA]/85 border-[#6D28D9]/75",
        hover: "hover:bg-[#6D28D9] hover:text-white",
    },
    싱글: {
        check: "bg-[#F1F5F9] text-[#111217] border-[#F1F5F9]",
        idle: "bg-[var(--overlay-ink)]/5 text-white/70 border-[var(--overlay-ink)]/20",
        hover: "hover:bg-[#F1F5F9] hover:text-[#111217]",
    },
} as const;

export const difficultyStyles = {
    싱글: {
        badge: "bg-[#F1F5F9]/10 text-[#F1F5F9] border-transparent",
        check: "bg-[#F1F5F9] text-[#111217] font-bold border-[#F1F5F9]",
        hover: "hover:bg-[#F1F5F9] hover:text-[#111217]",
    },
    노말: {
        badge: "bg-[#5B69FF]/10 text-[#5B69FF]",
        check: "bg-[#5B69FF] text-white border-[#5B69FF]",
        hover: "hover:bg-[#5B69FF] hover:text-white",
    },
    하드: {
        badge: "bg-[#FF5252]/10 text-[#FF5252]",
        check: "bg-[#ff5a5a] text-white border-[#ff5a5a]",
        hover: "hover:bg-[#FF5252] hover:text-white",
    },
    마스터: masterStyle,
    나메: {
        badge: "bg-[#6D28D9]/10 text-[#D6BCFA]",
        check: "bg-[#6D28D9] text-white border-[#6D28D9]",
        hover: "hover:bg-[#6D28D9] hover:text-white",
    },
} as const;
