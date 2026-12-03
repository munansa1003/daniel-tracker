import { TIME_PERIODS, periodOf } from "../utils.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

// 오늘 운동 시간대 분포 — 5시간대(새벽~야간)별 소모 kcal + 분.
// 식단 IntakeRhythm의 운동판. 기록 0이면 숨김. R3: 둥근 기둥(금색 = 운동), 계산 동일.
export function ExerciseRhythm({ exercises }) {
  if (!exercises || exercises.length === 0) return null;
  const rows = TIME_PERIODS.map((per) => {
    let kcal = 0, min = 0;
    exercises.forEach((e) => {
      if (periodOf(e.hour).key === per.key) { kcal += e.kcal || 0; min += e.duration || 0; }
    });
    return { name: per.name, kcal: Math.round(kcal), min };
  });
  const max = Math.max(1, ...rows.map((r) => r.kcal));
  const H = 72;
  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        {rows.map((r) => {
          const has = r.kcal > 0;
          return (
            <div key={r.name} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
              <div style={{ height: H, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ width: 28, height: has ? Math.max(16, (r.kcal / max) * H) : 16, borderRadius: 14, background: has ? UI.gold : UI.chip }} />
              </div>
              <div style={{ fontSize: UI.fs.sm, color: has ? UI.sub : UI.muted, marginTop: 8 }}>{r.name}</div>
              <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 2, whiteSpace: "nowrap", ...NUM }}>{has ? `-${r.kcal} · ${r.min}분` : "—"}</div>
            </div>
          );
        })}
      </div>
    </Tile>
  );
}
