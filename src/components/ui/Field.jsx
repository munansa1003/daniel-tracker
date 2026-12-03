// 입력 칸·둥근 아이콘 버튼 — 입력 시트(식단·운동·체성분)가 같이 쓴다.
import { UI, NUM } from "../../theme.jsx";
import { Icon } from "./Icon.jsx";

// 알약 모양 입력 칸(높이 48). select·input 둘 다에 쓴다.
export const FIELD = {
  width: "100%", height: 48, borderRadius: 24, background: UI.chip, color: UI.text, fontSize: 15,
  padding: "0 20px", boxSizing: "border-box", fontFamily: "inherit",
  borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none",
  WebkitAppearance: "none", appearance: "none", outline: "none",
};
// 작은 숫자 칸(수량·분) — 가운데 정렬, 폭 고정 숫자
export const NUM_FIELD = { ...FIELD, width: 64, height: 40, borderRadius: 20, padding: "0 8px", fontSize: 14, textAlign: "center", ...NUM };

// 둥근 아이콘 버튼(지름 40, 누르는 면 44 이상은 주변 여백으로). tone: solid · soft · gold
export function IconButton({ icon, label, onClick, tone = "soft", size = 40, disabled, style }) {
  const t = tone === "gold" ? { background: UI.gold, color: UI.bg } : tone === "solid" ? { background: UI.text, color: UI.bg } : { background: UI.chip, color: UI.text };
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} disabled={disabled}
      style={{ ...t, width: size, height: size, borderRadius: size / 2, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none",
        display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: disabled ? "not-allowed" : "pointer", flexShrink: 0, opacity: disabled ? 0.4 : 1, padding: 0, ...style }}>
      <Icon name={icon} size={size >= 44 ? 22 : 18} sw={2} />
    </button>
  );
}

// 작은 머리글(입력 칸 위)
export const FieldLabel = ({ children, style }) => <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "16px 4px 8px", ...style }}>{children}</div>;
