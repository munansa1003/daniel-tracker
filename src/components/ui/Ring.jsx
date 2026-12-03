// 링 — 한 가지 색으로 달성 비율 하나만 보여 준다(문서 D8). 넘으면 경고색.
// value/max 비율로 호를 채우고, 가운데에 children을 놓는다.
import { UI } from "../../theme.jsx";

export function ringFraction(value, max) {
  const v = Number(value) || 0, m = Number(max) || 0;
  if (m <= 0) return v > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, v / m));
}

export function Ring({ value, max, size = 76, stroke = 7, color = UI.text, overColor = UI.warn, trackColor = UI.chip, children, label }) {
  const r = (size - stroke) / 2 - 0.5;
  const len = 2 * Math.PI * r;
  const frac = ringFraction(value, max);
  const over = (Number(value) || 0) > (Number(max) || 0) && (Number(max) || 0) > 0;
  const c = size / 2;
  return (
    <div role="img" aria-label={label} style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ transform: "rotate(-90deg)", display: "block" }}>
        <circle cx={c} cy={c} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        {frac > 0 && <circle cx={c} cy={c} r={r} fill="none" stroke={over ? overColor : color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${len * frac} ${len}`} />}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1 }}>
        {children}
      </div>
    </div>
  );
}
