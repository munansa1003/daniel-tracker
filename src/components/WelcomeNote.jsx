// 가입 직후 한 번 보이는 안내 — 닫으면 다시 안 뜬다(기기에만 적는 표시 dt_welcome_<uid>).
import { UI } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";
import { IconButton } from "./ui/Field.jsx";

const keyOf = (uid) => "dt_welcome_" + (uid || "");
export const askWelcome = (uid) => { try { localStorage.setItem(keyOf(uid), "1"); } catch { /* 저장소 접근 불가 — 안내만 못 봄 */ } };
export const welcomePending = (uid) => { try { return localStorage.getItem(keyOf(uid)) === "1"; } catch { return false; } };
export const doneWelcome = (uid) => { try { localStorage.removeItem(keyOf(uid)); } catch { /* 무시 — 이번 화면에서는 숨겨짐 */ } };

export function WelcomeNote({ onClose }) {
  return (
    <Tile padding="12px 8px 12px 16px" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: UI.fs.md, color: UI.text, lineHeight: 1.6, wordBreak: "keep-all" }}>
        아이폰은 공유 → 홈 화면에 추가를 해야 알림이 옵니다. 운동은 손으로 적어 주세요.
      </span>
      <IconButton icon="close" label="안내 닫기" size={UI.hit} onClick={onClose} style={{ background: "transparent", color: UI.muted }} />
    </Tile>
  );
}
