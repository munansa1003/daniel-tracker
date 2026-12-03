// 숫자 표시 — 위에 작은 이름, 아래에 폭 고정 숫자(+단위), 필요하면 한 줄 설명.
import { UI, NUM } from "../../theme.jsx";

export function Stat({ label, value, unit, note, size = UI.fs.xl, color = UI.text, align = "left" }) {
  return (
    <span style={{ display: "block", textAlign: align, minWidth: 0 }}>
      <span style={{ display: "block", fontSize: UI.fs.sm, color: UI.sub }}>{label}</span>
      <span style={{ display: "block", fontSize: size, fontWeight: 600, marginTop: 2, color, lineHeight: 1.2, ...NUM }}>
        {value}{unit && <span style={{ fontSize: UI.fs.sm, fontWeight: 400, color: UI.muted, marginLeft: 2 }}>{unit}</span>}
      </span>
      {note && <span style={{ display: "block", fontSize: UI.fs.xs, color: UI.muted, marginTop: 2, ...NUM }}>{note}</span>}
    </span>
  );
}
