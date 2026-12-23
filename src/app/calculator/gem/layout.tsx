import type { Metadata } from "next";
import ToolMethodNote from "@/app/components/ToolMethodNote";

export const metadata: Metadata = {
    title: { absolute: "로아 보석 합성 계산기·광휘와 성휘 가격 비교 | 로아체크" },
    description:
        "광휘와 성휘 보석의 거래소 가격을 한 단계 합성 비용과 비교하세요. 성휘 12레벨 합성에는 성휘 11레벨 두 개가 필요합니다.",
    openGraph: {
        title: "로아 보석 합성 계산기·광휘와 성휘 가격 비교 | 로아체크",
        description:
            "광휘와 성휘 보석의 거래소 가격을 한 단계 합성 비용과 비교하세요. 성휘 12레벨 합성에는 성휘 11레벨 두 개가 필요합니다.",
        url: "https://loacheck.com/calculator/gem",
    },
};

export default function GemCalculatorLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return <>{children}<ToolMethodNote tool="gem" calculatorLayout /></>;
}
