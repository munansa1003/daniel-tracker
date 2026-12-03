// 아래에서 올라오는 창(설정·수정·가져오기 등). R6에서 모양만 공용 시트(ui/Sheet)와 맞췄다 — 여닫는 방식·props는 그대로.
import { UI } from "../theme.jsx";
import { Icon } from "./ui/Icon.jsx";

export function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={onClose} className="dbp-fade-in" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} />
      <div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} className="dbp-fade"
        style={{ position: "relative", width: "100%", maxWidth: 480, maxHeight: "85vh", background: UI.tile, color: UI.text, borderRadius: `${UI.radius.tile}px ${UI.radius.tile}px 0 0`, padding: "12px 20px 32px", overflowY: "auto" }}>
        <div style={{ width: 36, height: 4, background: UI.fill, borderRadius: 2, margin: "0 auto 12px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, minHeight: UI.hit }}>
          <span style={{ fontSize: UI.fs.lg, fontWeight: 600, color: UI.text }}>{title}</span>
          <button type="button" className="dbp-btn" onClick={onClose} aria-label="닫기"
            style={{ background: UI.chip, border: "none", borderRadius: UI.hit / 2, color: UI.sub, width: UI.hit, height: UI.hit, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
