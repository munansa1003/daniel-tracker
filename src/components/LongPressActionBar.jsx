// 길게 누르기 액션바 — 줄 아래에 수정 · 삭제 · 취소 알약(R2에서 새 모양, 동작 동일)
import { UI } from "../theme.jsx";
import { Icon } from "./ui/Icon.jsx";

const btn = { flex: 1, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13, fontWeight: 500,
  borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", cursor: "pointer", fontFamily: "inherit" };

// color 인자는 옛 호출부 호환용으로 받기만 한다(새 모양은 한 가지 색).
export function LongPressActionBar({ onEdit, onDelete, onCancel }) {
  return (
    <div className="dbp-lp-bar" style={{ display: "flex", gap: 8, padding: "8px 0 4px" }}>
      <button type="button" onClick={onEdit} style={{ ...btn, background: UI.chip, color: UI.text }}><Icon name="pencil" size={16} />수정</button>
      <button type="button" onClick={onDelete} style={{ ...btn, background: "rgba(229,72,77,0.16)", color: UI.warn }}><Icon name="close" size={16} />삭제</button>
      <button type="button" onClick={onCancel} style={{ ...btn, flex: "0 0 auto", padding: "0 16px", background: "transparent", color: UI.sub }}>취소</button>
    </div>
  );
}
