import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

// 오늘 매크로 구성비 — 섭취 P/C/F의 '칼로리 기여 비율'(P×4·C×4·F×9 ÷ 총).
// "얼마나 먹었나"(홈 링)와 "구성이 어떤가"를 나눠 본다. 목표 비율과 숫자로 대조.
// R2: 여러 색 막대 → 한 가지 색 계열의 둥근 캡슐 3개(계산 동일).
export function MacroRatioBar({ totals, targets }) {
  const pc = totals.p * 4, cc = totals.c * 4, fc = totals.f * 9;
  const sum = pc + cc + fc;
  if (sum <= 0) return null; // 아직 먹은 게 없으면 숨김
  const pPct = Math.round((pc / sum) * 100);
  const cPct = Math.round((cc / sum) * 100);
  const fPct = 100 - pPct - cPct;
  const tsum = targets.p * 4 + targets.c * 4 + targets.f * 9;
  const tP = Math.round((targets.p * 4 / tsum) * 100);
  const tC = Math.round((targets.c * 4 / tsum) * 100);
  const rows = [
    ["단백질", pPct, `/목표${tP}`, UI.text, UI.bg],
    ["탄수", cPct, `/${tC}`, UI.sub, UI.bg],
    ["지방", fPct, `/${100 - tP - tC}`, UI.fill, UI.text],
  ];
  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", gap: 4, height: 44 }}>
        {rows.map(([l, v, , bg, fg]) => (
          <div key={l} style={{ flex: Math.max(v, 8), borderRadius: 22, background: bg, color: fg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.base, fontWeight: 600, ...NUM }}>{v >= 10 ? `${v}%` : ""}</div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
        {rows.map(([l, v, t]) => (
          <div key={l} style={{ flex: Math.max(v, 8), textAlign: "center", fontSize: UI.fs.xs, color: UI.muted, minWidth: 0, ...NUM }}>
            <span style={{ color: UI.sub }}>{`${l} ${v}%`}</span> <span>{t}</span>
          </div>
        ))}
      </div>
    </Tile>
  );
}
