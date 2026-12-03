import { TIME_PERIODS, periodOf } from "../utils.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

// 오늘 시간대 섭취 리듬 — 5시간대(새벽~야간)별 칼로리 + 단백질 환산(g×4).
// 하루 칼로리가 어디 몰렸는지(저녁/야식 편중)와 끼니별 단백질 분산을 한눈에.
// R2: 가는 가로 막대 → 둥근 기둥 5개(밝은 부분 = 단백질). 계산 동일.
export function IntakeRhythm({ meals }) {
  if (!meals || meals.length === 0) return null;
  const rows = TIME_PERIODS.map((per) => {
    let k = 0, p = 0;
    meals.forEach((m) => {
      if (periodOf(m.hour).key === per.key) { k += m.k * m.serving; p += m.p * m.serving; }
    });
    return { name: per.name, k: Math.round(k), p: Math.round(p) };
  });
  const max = Math.max(1, ...rows.map((r) => r.k));
  const H = 72;
  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        {rows.map((r) => {
          const has = r.k > 0;
          const h = has ? Math.max(16, (r.k / max) * H) : 16;
          const ph = has ? Math.min(h, Math.max(8, (Math.min(r.p * 4, r.k) / max) * H)) : 0;
          return (
            <div key={r.name} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
              <div style={{ height: H, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ position: "relative", width: 28, height: h, borderRadius: 14, background: has ? UI.fill : UI.chip, overflow: "hidden" }}>
                  {ph > 0 && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: ph, borderRadius: 14, background: UI.text }} />}
                </div>
              </div>
              <div style={{ fontSize: UI.fs.sm, color: has ? UI.sub : UI.muted, marginTop: 8 }}>{r.name}</div>
              <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 2, whiteSpace: "nowrap", ...NUM }}>{has ? `${r.k} · P${r.p}` : "—"}</div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 12 }}>밝은 부분 = 단백질 환산(g×4)</div>
    </Tile>
  );
}
