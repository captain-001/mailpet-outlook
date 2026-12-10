import { useEffect, useRef } from "react";
import type { Evidence } from "../../api/_lib/shared/contract.ts";

export function CheckBadge({ check }: { check: "located" | "unverified" | "missing" }) {
  const label = check === "located" ? "已定位" : check === "unverified" ? "待核对" : "缺失";
  return (
    <span className={`check check-${check}`} title={label}>
      <span aria-hidden="true">{check === "located" ? "✓" : check === "unverified" ? "!" : "–"}</span>
      {label}
    </span>
  );
}

export interface EvidenceTarget {
  paragraphId: string;
  quote: string;
  start: number;
  end: number;
}

/**
 * Shows the original sentence with the quote underlined. When the quote cannot
 * be located uniquely we never fake a highlight: the dialog says so and shows
 * only the quote text the model claimed.
 */
export function EvidenceDialog({
  paragraphs,
  evidence,
  fallbackQuote,
  title,
  onClose,
}: {
  paragraphs: Array<{ id: string; text: string }>;
  evidence: EvidenceTarget | Evidence | null;
  fallbackQuote?: string | null;
  title?: string;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const paragraph = evidence ? paragraphs.find((item) => item.id === evidence.paragraphId) : null;
  const quote = evidence?.quote ?? fallbackQuote ?? "";

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title ?? "原文依据"} onClick={onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <header className="dialog-head">
          <h3>{title ?? "原文依据"}</h3>
          <button type="button" className="icon-button" ref={closeRef} onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        {paragraph && evidence ? (
          <>
            <p className="dialog-hint">高亮处就是这句判断的来源。</p>
            <blockquote className="quote-block">
              {paragraph.text.slice(0, evidence.start)}
              <mark>{paragraph.text.slice(evidence.start, evidence.end)}</mark>
              {paragraph.text.slice(evidence.end)}
            </blockquote>
            <p className="dialog-meta">
              段落 {evidence.paragraphId} · {paragraph.text.length} 字
            </p>
          </>
        ) : (
          <>
            <p className="dialog-hint warn">
              这句引文在原文里找不到唯一位置，所以不高亮。请自己核对下面的说法是否成立。
            </p>
            <blockquote className="quote-block plain">{quote || "（没有提供引文）"}</blockquote>
          </>
        )}

        <button type="button" className="btn btn-ghost" onClick={onClose}>
          返回
        </button>
      </div>
    </div>
  );
}
