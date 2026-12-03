// 묶음 머리말 — 왼쪽 제목(16/600), 오른쪽 흐린 보조 글(12).
import { UI, NUM } from "../../theme.jsx";

export function SectionHeader({ children, right, style }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "0 4px 12px", ...style }}>
      <span style={{ fontSize: UI.fs.lg, fontWeight: 600, color: UI.text }}>{children}</span>
      {right != null && <span style={{ fontSize: UI.fs.sm, color: UI.muted, textAlign: "right", ...NUM }}>{right}</span>}
    </div>
  );
}
