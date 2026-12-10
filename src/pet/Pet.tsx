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
  /** Pet name, used for the accessible label. */
  name?: string;
  onClick?: () => void;
}

/**
 * Mi — the desk pet.
 *
 * Inline SVG rather than a sprite sheet: she can blink, breathe and change
 * expression without shipping four sets of PNGs, and stays crisp in a 320 px
 * task pane. Proportions are deliberately top-heavy (big head, small body) so
 * the face still reads when the pane is narrow.
 */
export function Pet({ state, count = 0, calm = false, name = "Mi", onClick }: PetProps) {
  const showBadge = (state === "pending" || state === "due") && count > 0;
  const ariaLabel = `${name} 桌宠：${STATE_LABEL[state]}${showBadge ? `，${count} 件` : ""}`;

  const body = (
    <div className={`pet-shell ${calm ? "is-calm" : ""} pet-state-${state}`}>
      <svg className="pet" viewBox="0 0 180 160" role="img" aria-label={ariaLabel} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="pet-fur" x1="0.25" y1="0" x2="0.55" y2="1">
            <stop offset="0%" stopColor="#FFFDF7" />
            <stop offset="55%" stopColor="#FBEFD9" />
            <stop offset="100%" stopColor="#F2DDBC" />
          </linearGradient>
          <linearGradient id="pet-belly" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
            <stop offset="100%" stopColor="#FFF3E1" stopOpacity="0.7" />
          </linearGradient>
          <radialGradient id="pet-cheek">
            <stop offset="0%" stopColor="#FF9E9E" stopOpacity="0.55" />
            <stop offset="70%" stopColor="#FFB4B4" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FFB4B4" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="pet-eye" cx="0.34" cy="0.28" r="0.72">
            <stop offset="0%" stopColor="#4C3C33" />
            <stop offset="55%" stopColor="#2A221F" />
            <stop offset="100%" stopColor="#191412" />
          </radialGradient>
        </defs>

        <ellipse cx="90" cy="149" rx="42" ry="6" fill="#2B2624" opacity="0.10" />

        {/* tail: one simple hook, not a second circle */}
        <g className="pet-tail">
          <path
            d="M120 127c23 6 33-9 29-22-3-10-12-15-20-11"
            fill="none"
            stroke="#3B302B"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M120 127c23 6 33-9 29-22-3-10-12-15-20-11"
            fill="none"
            stroke="url(#pet-fur)"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </g>

        <g className="pet-body">
          <ellipse cx="90" cy="121" rx="32" ry="23" fill="url(#pet-fur)" stroke="#3B302B" strokeWidth="2.8" />
          <ellipse cx="90" cy="126" rx="18" ry="13" fill="url(#pet-belly)" />
          <ellipse cx="75" cy="139" rx="11" ry="7" fill="#FFFCF4" stroke="#3B302B" strokeWidth="2.6" />
          <ellipse cx="105" cy="139" rx="11" ry="7" fill="#FFFCF4" stroke="#3B302B" strokeWidth="2.6" />
          <path d="M72 139h5M78 139h5M100 139h5M106 139h5" stroke="#3B302B" strokeWidth="1.6" strokeLinecap="round" opacity="0.35" />
        </g>

        <g className="pet-head">
          {/* ears: tall and upright, so the silhouette reads at 16 px */}
          <g className="pet-ear pet-ear-left">
            <path
              d="M57 47C50 33 45 16 48 9c1-3 5-4 8-2 11 7 21 14 30 21Z"
              fill="url(#pet-fur)"
              stroke="#3B302B"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d="M60 41c-4-9-6-19-4-23 1-2 3-2 5-1 7 5 14 10 20 15Z" fill="#FFB3B7" />
          </g>
          <g className="pet-ear pet-ear-right">
            <path
              d="M123 47c7-14 12-31 9-38-1-3-5-4-8-2-11 7-21 14-30 21Z"
              fill="url(#pet-fur)"
              stroke="#3B302B"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d="M120 41c4-9 6-19 4-23-1-2-3-2-5-1-7 5-14 10-20 15Z" fill="#FFB3B7" />
          </g>

          <ellipse cx="90" cy="73" rx="43" ry="37" fill="url(#pet-fur)" stroke="#3B302B" strokeWidth="2.8" />
          <path
            d="M84 42c2-7 7-9 10-4 2 3 1 6 0 8"
            fill="none"
            stroke="#3B302B"
            strokeWidth="2.3"
            strokeLinecap="round"
            opacity="0.45"
          />

          <ellipse cx="61" cy="90" rx="10" ry="6.5" fill="url(#pet-cheek)" />
          <ellipse cx="119" cy="90" rx="10" ry="6.5" fill="url(#pet-cheek)" />

          {state === "idle" || state === "pending" || state === "due" ? (
            <g className="pet-eyes">
              <ellipse cx="74" cy="73" rx="7.4" ry="8.6" fill="url(#pet-eye)" />
              <ellipse cx="106" cy="73" rx="7.4" ry="8.6" fill="url(#pet-eye)" />
              <circle cx="71.6" cy="69.6" r="2.5" fill="#FFFFFF" />
              <circle cx="103.6" cy="69.6" r="2.5" fill="#FFFFFF" />
              <circle cx="76" cy="76.6" r="1.2" fill="#FFFFFF" opacity="0.7" />
              <circle cx="108" cy="76.6" r="1.2" fill="#FFFFFF" opacity="0.7" />
            </g>
          ) : null}

          {state === "thinking" ? (
            <g className="pet-eyes-thinking">
              <path d="M68 76c2-6 10-6 12 0" fill="none" stroke="#2A221F" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M100 76c2-6 10-6 12 0" fill="none" stroke="#2A221F" strokeWidth="3.2" strokeLinecap="round" />
            </g>
          ) : null}

          {state === "success" ? (
            <g className="pet-eyes-happy">
              <path d="M67 77c2-7 12-7 14 0" fill="none" stroke="#2A221F" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M99 77c2-7 12-7 14 0" fill="none" stroke="#2A221F" strokeWidth="3.2" strokeLinecap="round" />
            </g>
          ) : null}

          {state === "dnd" ? (
            <g className="pet-eyes-sleep">
              <path d="M67 73c3 4 8 4 11 0" fill="none" stroke="#2A221F" strokeWidth="3" strokeLinecap="round" />
              <path d="M102 73c3 4 8 4 11 0" fill="none" stroke="#2A221F" strokeWidth="3" strokeLinecap="round" />
            </g>
          ) : null}

          <path d="M86.5 84h7l-3.5 4.4Z" fill="#F58A94" stroke="#3B302B" strokeWidth="1.5" strokeLinejoin="round" />
          <path
            d="M90 88.4c0 3.6-3 5-5.6 5M90 88.4c0 3.6 3 5 5.6 5"
            fill="none"
            stroke="#3B302B"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          <g stroke="#3B302B" strokeWidth="1.6" strokeLinecap="round" opacity="0.4">
            <path d="M52 83 37 79" />
            <path d="M52 89 36 90" />
            <path d="M128 83 143 79" />
            <path d="M128 89 144 90" />
          </g>
        </g>

        {/* collar sits at the neckline, so it has to be drawn after the head */}
        <g className="pet-collar">
          <path d="M70 103c7 8 33 8 40 0" fill="none" stroke="#E2984A" strokeWidth="6" strokeLinecap="round" />
          <circle cx="90" cy="111" r="5.2" fill="#F6C15A" stroke="#3B302B" strokeWidth="1.8" />
          <circle cx="88.3" cy="109.4" r="1.4" fill="#FFF7E6" />
        </g>

        {/* the letter she carries, clear of the ears */}
        <g className="pet-letter">
          <g transform="rotate(-10 151 39)">
            <rect x="137" y="29" width="28" height="19" rx="4" fill="#FFFDF8" stroke="#3B302B" strokeWidth="2.3" />
            <path d="M138 32l13 9.5L164 32" fill="none" stroke="#3B302B" strokeWidth="1.9" strokeLinejoin="round" />
          </g>
        </g>

        {showBadge ? (
          <g className="pet-badge">
            <circle cx="166" cy="21" r="11.5" fill={state === "due" ? "#E2574C" : "#E9A23B"} stroke="#FFFFFF" strokeWidth="2.8" />
            <text x="166" y="25.6" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#FFFFFF">
              {count > 9 ? "9+" : count}
            </text>
          </g>
        ) : null}

        {state === "thinking" ? (
          <g className="pet-dots">
            <circle cx="68" cy="20" r="4" fill="#E9A23B" />
            <circle cx="84" cy="14" r="4" fill="#E9A23B" />
            <circle cx="100" cy="20" r="4" fill="#E9A23B" />
          </g>
        ) : null}

        {state === "success" ? (
          <g className="pet-sparkles" fill="#E9A23B">
            <path d="M28 48l3.4 7.8 7.8 3.4-7.8 3.4L28 70.4l-3.4-7.8-7.8-3.4 7.8-3.4Z" />
            <path d="M146 108l2.6 6 6 2.6-6 2.6-2.6 6-2.6-6-6-2.6 6-2.6Z" opacity="0.85" />
          </g>
        ) : null}

        {state === "dnd" ? (
          <g className="pet-zzz" fill="#8C827B" fontWeight="700">
            <text x="140" y="20" fontSize="13">
              z
            </text>
            <text x="152" y="10" fontSize="10">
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
