// 아래에서 올라오는 시트 — 입력·수정 화면용 공용 판. 바깥(어두운 막)을 누르거나 닫기 버튼으로 닫힌다.
// R1에서는 만들어만 두고, 식단·운동 입력(R2·R3)부터 쓴다.
import { UI, rise } from "../../theme.jsx";
import { Icon } from "./Icon.jsx";

export function Sheet({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={onClose} className="dbp-fade-in" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} />
      <div role="dialog" aria-modal="true" aria-label={title} className="bp-rise"
        style={{ position: "relative", width: "100%", maxWidth: 480, maxHeight: "85vh", overflowY: "auto", background: UI.tile, color: UI.text,
          borderRadius: `${UI.radius.tile}px ${UI.radius.tile}px 0 0`, padding: "12px 20px 32px", ...rise(0) }}>
        <div style={{ width: 36, height: 4, background: UI.fill, borderRadius: 2, margin: "0 auto 12px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, minHeight: UI.hit }}>
          <span style={{ fontSize: UI.fs.lg, fontWeight: 600 }}>{title}</span>
          <button type="button" onClick={onClose} aria-label="닫기"
            style={{ width: UI.hit, height: UI.hit, borderRadius: UI.hit / 2, background: UI.chip, color: UI.sub, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
