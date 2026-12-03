// 알약 모양 버튼·칩 — 모서리는 높이의 절반.
// PillButton: 누르는 버튼(최소 높이 44는 size="md"). tone: "solid"(밝은 바탕) · "soft"(칩 바탕) · "gold"
// Chip: 작은 표시/토글용(높이 28). onClick이 있으면 button으로 그린다.
import { UI } from "../../theme.jsx";

const TONES = {
  solid: { background: UI.text, color: UI.bg },
  soft: { background: UI.chip, color: UI.text },
  gold: { background: UI.gold, color: UI.bg },
  ghost: { background: "transparent", color: UI.sub },
};

const reset = { WebkitAppearance: "none", appearance: "none", margin: 0, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", fontFamily: "inherit" };

export function PillButton({ children, tone = "solid", size = "md", onClick, style, ...rest }) {
  const h = size === "sm" ? 32 : UI.hit;
  return (
    <button type="button" onClick={onClick} {...rest}
      style={{ ...reset, ...TONES[tone], height: h, minWidth: h, padding: `0 ${size === "sm" ? 12 : 16}px`, borderRadius: h / 2,
        fontSize: size === "sm" ? UI.fs.sm : UI.fs.md, fontWeight: 500, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, flexShrink: 0, ...style }}>
      {children}
    </button>
  );
}

export function Chip({ children, color = UI.sub, background = UI.chip, onClick, style, ...rest }) {
  const base = { height: 28, padding: "0 12px", borderRadius: 14, background, color, fontSize: UI.fs.sm, fontWeight: 500,
    display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", lineHeight: 1 };
  if (typeof onClick === "function") {
    return <button type="button" onClick={onClick} {...rest} style={{ ...reset, ...base, cursor: "pointer", ...style }}>{children}</button>;
  }
  return <span {...rest} style={{ ...base, ...style }}>{children}</span>;
}
