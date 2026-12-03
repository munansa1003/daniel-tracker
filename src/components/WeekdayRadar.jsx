import { useState, useMemo } from "react";
import { aggregateDay, periodStart, today } from "../utils.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

const PERIODS = [["1w", "1주"], ["1m", "1달"], ["3m", "3개월"], ["all", "전체"]];
const LABELS = ["월", "화", "수", "목", "금", "토", "일"];

// 기간 내 요일별(월~일) 운동 소모 kcal 합계. (순수·테스트 가능)
export function buildWeekdayTotals(allDays, period, todayStr) {
  const start = periodStart(period, todayStr);
  const totals = [0, 0, 0, 0, 0, 0, 0];
  Object.keys(allDays || {}).forEach((ds) => {
    if (ds < start || ds >= todayStr) return;
    const a = aggregateDay(allDays[ds]);
    if (a.ex <= 0) return;
    const wd = (new Date(ds + "T12:00:00").getDay() + 6) % 7; // 월=0 … 일=6
    totals[wd] += a.ex;
  });
  return totals;
}

// E9 · 요일별 운동 — 요일(월~일) 소모 합계를 둥근 기둥 7개로 (기간 토글).
// R3: 방사형 그림 → 둥근 기둥(숫자·계산 동일, 문서 §3-1). 컴포넌트 이름은 호출부 호환으로 유지.
export function WeekdayRadar({ allDays }) {
  const [period, setPeriod] = useState("1m");
  // allDays/기간 불변 시 매 렌더마다 전체 순회 재계산 방지
  const totals = useMemo(() => buildWeekdayTotals(allDays, period, today()), [allDays, period]);
  const sum = totals.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...totals);
  // 주말(토=5, 일=6) 비중
  const weekend = totals[5] + totals[6];
  const wkPct = sum > 0 ? Math.round((weekend / sum) * 100) : 0;
  const H = 80;

  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: UI.fs.base, color: UI.text, fontWeight: 600 }}>요일별 운동 밸런스</span>
        <span style={{ fontSize: UI.fs.sm, color: UI.muted }}>소모 기준</span>
      </div>
      <div role="group" aria-label="기간" style={{ display: "flex", gap: 4, background: UI.chip, borderRadius: 18, padding: 4, marginBottom: 16 }}>
        {PERIODS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setPeriod(k)} aria-pressed={period === k}
            style={{ flex: 1, height: 28, borderRadius: 14, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", fontSize: UI.fs.sm, fontFamily: "inherit", cursor: "pointer",
              background: period === k ? UI.text : "transparent", color: period === k ? UI.bg : UI.sub, fontWeight: period === k ? 600 : 400 }}>{l}</button>
        ))}
      </div>
      {sum === 0 ? (
        <div style={{ fontSize: UI.fs.sm, color: UI.muted, textAlign: "center", padding: "24px 0" }}>이 기간 운동 기록이 없어요</div>
      ) : (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          {LABELS.map((l, i) => {
            const v = Math.round(totals[i]);
            return (
              <div key={l} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginBottom: 4, ...NUM }}>{v > 0 ? v.toLocaleString() : ""}</div>
                <div style={{ height: H, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                  <div style={{ width: 24, height: v > 0 ? Math.max(12, (v / max) * H) : 12, borderRadius: 12, background: v > 0 ? (i >= 5 ? UI.sub : UI.text) : UI.chip }} />
                </div>
                <div style={{ fontSize: UI.fs.sm, color: i >= 5 ? UI.sub : UI.muted, marginTop: 8 }}>{l}</div>
              </div>
            );
          })}
        </div>
      )}
      {sum > 0 && (
        <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 12, textAlign: "center", ...NUM }}>
          주말 운동 비중 {wkPct}%{wkPct < 20 && <span style={{ color: UI.warn }}> · 주말 보강 여지</span>}
        </div>
      )}
    </Tile>
  );
}
