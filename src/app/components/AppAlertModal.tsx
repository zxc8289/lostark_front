"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

type AlertItem = {
  id: number;
  message: string;
};

export default function AppAlertModal() {
  const [queue, setQueue] = useState<AlertItem[]>([]);
  const nextIdRef = useRef(1);

  const closeCurrent = useCallback(() => {
    setQueue((current) => current.slice(1));
  }, []);

  useEffect(() => {
    const nativeAlert = window.alert;

    window.alert = (message?: unknown) => {
      const text =
        message === undefined || message === null ? "" : String(message);

      setQueue((current) => [
        ...current,
        {
          id: nextIdRef.current++,
          message: text,
        },
      ]);
    };

    return () => {
      window.alert = nativeAlert;
    };
  }, []);

  useEffect(() => {
    if (queue.length === 0) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") {
        closeCurrent();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeCurrent, queue.length]);

  const current = queue[0];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 backdrop-blur-sm px-4 animate-in fade-in duration-200"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-alert-title"
      aria-describedby="app-alert-message"
    >
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="알림 닫기"
        onClick={closeCurrent}
      />
      <AlertPanel message={current.message} onConfirm={closeCurrent} />
    </div>
  );
}

type Question = {
  message: string;
  resolve: (answer: boolean | undefined) => void;
};

// A pending confirmation must not apply an old snapshot after a realtime update.
export function useAppConfirm(scope: unknown) {
  const [question, setQuestion] = useState<Question | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setQuestion(null);
  }, [scope]);

  useEffect(() => {
    const element = dialog.current;
    if (!question || !element) return;
    element.showModal();
    element.querySelector<HTMLButtonElement>("[data-confirm]")?.focus();
    return () => {
      element.close();
      question.resolve(undefined);
    };
  }, [question]);

  const ask = (message: string) =>
    new Promise<boolean | undefined>((resolve) => setQuestion({ message, resolve }));

  const answer = (value: boolean) => {
    question?.resolve(value);
    setQuestion(null);
  };

  const confirmation = question && (
    <dialog
      ref={dialog}
      className="m-auto w-full max-w-none max-h-none bg-transparent p-4 backdrop:bg-black/80 backdrop:backdrop-blur-sm"
      role="alertdialog"
      aria-labelledby="app-confirm-title"
      aria-describedby="app-confirm-message"
      onCancel={() => answer(false)}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) answer(false);
      }}
    >
      <AlertPanel message={question.message} onConfirm={() => answer(true)} onCancel={() => answer(false)} />
    </dialog>
  );

  return { ask, confirmation };
}

function AlertPanel({ message, onConfirm, onCancel }: {
  message: string;
  onConfirm: () => void;
  onCancel?: () => void;
}) {
  const id = onCancel ? "app-confirm" : "app-alert";
  return (
    <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-2xl bg-[var(--surface-1e2028)] border border-[var(--overlay-ink)]/10 shadow-2xl animate-in zoom-in-95 duration-200">
      <div className="flex items-center justify-between border-b border-[var(--overlay-ink)]/5 bg-[var(--surface-252832)] px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-yellow-500/10 text-yellow-400">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <h2 id={id + "-title"} className="text-base font-bold text-white">
            알림
          </h2>
        </div>

        <button
          type="button"
          onClick={onCancel ?? onConfirm}
          className="rounded-full p-1 text-gray-400 hover:bg-[var(--overlay-ink)]/5 hover:text-white transition-colors"
          aria-label="닫기"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 py-6">
        <p
          id={id + "-message"}
          className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-keep text-center text-sm leading-6 text-gray-200"
        >
          {message}
        </p>

        <div className="mt-6 flex gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl bg-[var(--overlay-ink)]/5 px-4 py-3 text-sm font-bold text-gray-300 transition-colors hover:bg-[var(--overlay-ink)]/10"
            >
              취소
            </button>
          )}
          <button
            type="button"
            data-confirm
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-[#5B69FF] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4a57e0]"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
