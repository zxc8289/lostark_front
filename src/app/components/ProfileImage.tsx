"use client";

import { Camera, Loader2, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { imageTypes } from "@/app/lib/uploads";
import { uploadImage } from "@/app/lib/upload-client";

export default function ProfileImage({ src, name }: { src?: string | null; name?: string | null }) {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const { update } = useSession();

    async function change(file: File | null) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            await uploadImage("profile", file);
            if (!await update({ refreshImage: true })) setError("저장했어요. 새로고침해주세요.");
        } catch (e) {
            setError(e instanceof Error ? e.message : "프로필을 변경하지 못했어요.");
        } finally { setBusy(false); }
    }

    return <>
        <input type="file" hidden ref={input} accept={imageTypes.join(",")} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void change(file);
        }}/>
        <button type="button" className="relative w-10 h-10 shrink-0 rounded-full" disabled={busy}
            title="프로필 이미지 변경" aria-label="프로필 이미지 변경" onClick={() => input.current?.click()}>
            {src ? <Image src={src} unoptimized alt="" width={40} height={40} className="rounded-full border border-[var(--overlay-ink)]/10 object-cover w-10 h-10"/>
                : <span className="flex h-full rounded-full bg-gray-600 items-center justify-center text-white font-bold">{name?.charAt(0)}</span>}
            <span className="absolute -bottom-0.5 -right-1 p-1 rounded-full bg-[#5B69FF] text-white">
                {busy ? <Loader2 className="animate-spin" size={11}/> : <Camera size={11}/>}
            </span>
        </button>
        {src?.startsWith("/api/images/profile/") && <button type="button"
            className="order-last p-1 text-gray-400 hover:text-[#5B69FF]" disabled={busy}
            title="디스코드 이미지로 복원" aria-label="디스코드 이미지로 복원" onClick={() => change(null)}>
            <RotateCcw size={15}/>
        </button>}
        {error && <span role="alert" className="basis-full order-last text-[11px] text-red-400">{error}</span>}
    </>;
}
