import "./pet.css";

export type PetState = "idle" | "thinking" | "pending" | "due" | "success" | "dnd";

const STATE_LABEL: Record<PetState, string> = {
  idle: "待机",
  thinking: "正在分析",
  pending: "有待确认事项",
  due: "有任务临近截止",
  success: "刚刚完成一件事",
  dnd: "免打扰",
};

export interface PetProps {
  state: PetState;
  /** Badge number: pending items or due-today tasks. */
  count?: number;
  /** Reduce motion (accessibility setting). */
  calm?: boolean;
  onClick?: () => void;
}

/**
 * The pet itself. Drawn as inline SVG rather than an image so it can blink,
 * breathe and change expression without shipping four sets of PNGs, and so it
 * stays crisp in a 320 px task pane.
 */
export function Pet({ state, count = 0, calm = false, onClick }: PetProps) {
  const showBadge = (state === "pending" || state === "due") && count > 0;
  const ariaLabel = `MailPet 桌宠：${STATE_LABEL[state]}${showBadge ? `，${count} 件` : ""}`;

  const body = (
    <div className={`pet-shell ${calm ? "is-calm" : ""} pet-state-${state}`}>
      <svg
        className="pet"
        viewBox="0 0 180 160"
        role="img"
        aria-label={ariaLabel}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="pet-fur" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="#FFF8EC" />
            <stop offset="100%" stopColor="#F7E3C6" />
          </linearGradient>
          <linearGradient id="pet-belly" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFF0DC" stopOpacity="0.7" />
          </linearGradient>
          <radialGradient id="pet-cheek">
            <stop offset="0%" stopColor="#FF9F9F" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FF9F9F" stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse className="pet-shadow" cx="90" cy="148" rx="46" ry="7" fill="#2B2624" opacity="0.10" />

        {/* tail */}
        <g className="pet-tail">
          <path
            d="M126 122c26 4 34-18 26-34-6-12-20-14-26-6"
            fill="none"
            stroke="#2B2624"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <path
            d="M126 122c26 4 34-18 26-34-6-12-20-14-26-6"
            fill="none"
            stroke="url(#pet-fur)"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
        </g>

        <g className="pet-body">
          <ellipse cx="90" cy="112" rx="43" ry="30" fill="url(#pet-fur)" stroke="#2B2624" strokeWidth="3" />
          <ellipse cx="90" cy="117" rx="24" ry="19" fill="url(#pet-belly)" />
          <ellipse cx="70" cy="138" rx="13" ry="8" fill="#FFF8EC" stroke="#2B2624" strokeWidth="3" />
          <ellipse cx="110" cy="138" rx="13" ry="8" fill="#FFF8EC" stroke="#2B2624" strokeWidth="3" />
          <path d="M65 138h4M73 138h4M103 138h4M111 138h4" stroke="#2B2624" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>

        <g className="pet-head">
          {/* ears */}
          <g className="pet-ear pet-ear-left">
            <path d="M62 48 52 16 82 33Z" fill="url(#pet-fur)" stroke="#2B2624" strokeWidth="3" strokeLinejoin="round" />
            <path d="M64 44 58 25 75 35Z" fill="#FFB9B9" />
          </g>
          <g className="pet-ear pet-ear-right">
            <path d="M118 48 128 16 98 33Z" fill="url(#pet-fur)" stroke="#2B2624" strokeWidth="3" strokeLinejoin="round" />
            <path d="M116 44 122 25 105 35Z" fill="#FFB9B9" />
          </g>

          <ellipse cx="90" cy="72" rx="39" ry="33" fill="url(#pet-fur)" stroke="#2B2624" strokeWidth="3" />

          <ellipse cx="66" cy="86" rx="9" ry="6" fill="url(#pet-cheek)" />
          <ellipse cx="114" cy="86" rx="9" ry="6" fill="url(#pet-cheek)" />

          {state === "idle" || state === "pending" || state === "due" ? (
            <g className="pet-eyes">
              <ellipse cx="76" cy="72" rx="6.4" ry="7.2" fill="#2B2624" />
              <ellipse cx="104" cy="72" rx="6.4" ry="7.2" fill="#2B2624" />
              <circle cx="73.8" cy="69.4" r="2" fill="#FFFFFF" />
              <circle cx="101.8" cy="69.4" r="2" fill="#FFFFFF" />
            </g>
          ) : null}

          {state === "thinking" ? (
            <g className="pet-eyes-thinking">
              <path d="M70 73c2-4 8-4 10 0" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
              <path d="M100 73c2-4 8-4 10 0" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
            </g>
          ) : null}

          {state === "success" ? (
            <g className="pet-eyes-happy">
              <path d="M69 75c2-5 10-5 12 0" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
              <path d="M99 75c2-5 10-5 12 0" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
            </g>
          ) : null}

          {state === "dnd" ? (
            <g className="pet-eyes-sleep">
              <path d="M69 73h13" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
              <path d="M98 73h13" fill="none" stroke="#2B2624" strokeWidth="3" strokeLinecap="round" />
            </g>
          ) : null}

          <path d="M86 82h8l-4 5Z" fill="#F58A94" stroke="#2B2624" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M90 87c0 4-3.5 5.5-6 5.5M90 87c0 4 3.5 5.5 6 5.5" fill="none" stroke="#2B2624" strokeWidth="2.4" strokeLinecap="round" />

          <g stroke="#2B2624" strokeWidth="1.8" strokeLinecap="round" opacity="0.55">
            <path d="M52 78 34 74" />
            <path d="M52 84H33" />
            <path d="M52 90 34 94" />
            <path d="M128 78 146 74" />
            <path d="M128 84h19" />
            <path d="M128 90 146 94" />
          </g>
        </g>

        {/* letter being delivered */}
        <g className="pet-letter">
          <g transform="rotate(-14 140 44)">
            <rect x="124" y="34" width="32" height="22" rx="4" fill="#FFFDF8" stroke="#2B2624" strokeWidth="2.6" />
            <path d="M125 37l15 11 15-11" fill="none" stroke="#2B2624" strokeWidth="2.2" strokeLinejoin="round" />
          </g>
        </g>

        {showBadge ? (
          <g className="pet-badge">
            <circle cx="150" cy="28" r="13" fill={state === "due" ? "#E2574C" : "#E9A23B"} stroke="#FFFFFF" strokeWidth="3" />
            <text x="150" y="33" textAnchor="middle" fontSize="14" fontWeight="700" fill="#FFFFFF">
              {count > 9 ? "9+" : count}
            </text>
          </g>
        ) : null}

        {state === "thinking" ? (
          <g className="pet-dots">
            <circle cx="70" cy="24" r="4" fill="#E9A23B" />
            <circle cx="84" cy="18" r="4" fill="#E9A23B" />
            <circle cx="98" cy="24" r="4" fill="#E9A23B" />
          </g>
        ) : null}

        {state === "success" ? (
          <g className="pet-sparkles" fill="#E9A23B">
            <path d="M34 40l3.5 8 8 3.5-8 3.5L34 63l-3.5-8-8-3.5 8-3.5Z" />
            <path d="M146 102l2.8 6.4 6.4 2.8-6.4 2.8-2.8 6.4-2.8-6.4-6.4-2.8 6.4-2.8Z" opacity="0.8" />
          </g>
        ) : null}

        {state === "dnd" ? (
          <g className="pet-zzz" fill="#8C827B" fontWeight="700">
            <text x="132" y="24" fontSize="13">
              z
            </text>
            <text x="143" y="14" fontSize="10">
              z
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );

  if (!onClick) return body;
  return (
    <button type="button" className="pet-button" onClick={onClick} aria-label={`${ariaLabel}，打开面板`}>
      {body}
    </button>
  );
}
