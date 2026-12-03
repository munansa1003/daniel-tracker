import { periodOf, TIME_PERIODS } from "../utils.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";
import { Icon } from "./ui/Icon.jsx";

// 다음 끼니 한 입 — 남은 매크로를 '남은 끼니 수'로 나눠 다음 한 끼 타깃을 즉시 제시.
// tC=adjustedC(운동 보충 포함), tK=effectiveTargetK(되먹기 반영). nowHour는 호출부에서 주입(테스트 용이).
// 남은 끼니 = 현재 시간대부터 아직 기록 없는 시간대 수(최소 1). (R2: 모양만 둥근 타일로, 계산 동일)
export function NextMealTip({ totals, meals, nowHour, tP, tC, tK }) {
  const remK = Math.round(tK - totals.k);
  if (remK <= 0) {
    return (
      <Tile style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <span style={{ color: UI.gold, display: "inline-flex" }}><Icon name="check" /></span>
        <span>
          <span style={{ display: "block", fontSize: UI.fs.sm, color: UI.sub }}>다음 끼니 권장</span>
          <span style={{ display: "block", fontSize: UI.fs.base, color: UI.text, marginTop: 2 }}>오늘 목표 다 채웠어요</span>
        </span>
      </Tile>
    );
  }
  const curIdx = TIME_PERIODS.findIndex((p) => nowHour >= p.start && nowHour <= p.end);
  const eaten = new Set((meals || []).map((m) => periodOf(m.hour).key));
  const future = TIME_PERIODS.slice(curIdx < 0 ? 0 : curIdx);
  const remainingMeals = Math.max(1, future.filter((p) => !eaten.has(p.key)).length);
  const per = (t, v) => Math.max(0, Math.round((t - v) / remainingMeals));
  const pPer = per(tP, totals.p);
  const cPer = per(tC, totals.c);
  const kPer = Math.max(0, Math.round(remK / remainingMeals));
  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <span style={{ fontSize: UI.fs.sm, color: UI.sub }}>다음 끼니 권장</span>
        <span style={{ fontSize: UI.fs.sm, color: UI.sub, ...NUM }}>{`P${pPer} · C${cPer}`}</span>
      </div>
      <div style={{ marginTop: 4, ...NUM }}>
        <span style={{ fontSize: UI.fs.h2, fontWeight: 600, color: UI.text }}>{kPer.toLocaleString()}</span>
        <span style={{ fontSize: UI.fs.sm, color: UI.muted, marginLeft: 4 }}>kcal</span>
      </div>
      <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 8, ...NUM }}>
        {`남은 목표(P${Math.max(0, Math.round(tP - totals.p))}·${remK.toLocaleString()}kcal) ÷ 남은 끼니 ${remainingMeals}`}
      </div>
    </Tile>
  );
}
