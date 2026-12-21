import { useState, useMemo } from "react";
import { aggregateDay, isCalOk, periodStart, today, effectiveDayMode } from "../utils.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

const PERIODS = [["1w", "1주"], ["1m", "1달"], ["3m", "3개월"], ["all", "전체"]];

// 기간 내 일별 섭취 시리즈 + 그 날 모드 기준 적정/초과 판정. (순수·테스트 가능)
// dayTargets(선택): 그 날짜의 목표(그 달 체중·그 날 보정) — 있으면 판정은 이것으로. 홈·달력·성적표와
// 같은 기준이 된다(코드 검수 #10). 없으면 예전처럼 지금 목표(targetsByMode)로 판정.
export function buildCalorieSeries(allDays, targetsByMode, mode, period, todayStr, dayTargets = null) {
  const start = periodStart(period, todayStr);
  const tCur = (targetsByMode && (targetsByMode[mode] || targetsByMode.cut)) || { k: 1546 };
  let entries = Object.keys(allDays || {})
    .filter((ds) => ds >= start && ds < todayStr)
    .sort()
    .map((ds) => {
      const a = aggregateDay(allDays[ds]);
      // 휴식일 도장(+운동 ≤300)은 고정 1,675 기준으로 판정 — 홈/달력/통계와 같은 규칙
      return { ds, a, m: effectiveDayMode(allDays[ds], a.ex, (allDays[ds] && allDays[ds].mode) || "cut") };
    })
    .filter((x) => x.a.k > 0);
  const judge = (x) => {
    const t = (dayTargets && dayTargets(x.m, x.ds)) || (targetsByMode && targetsByMode[x.m]) || tCur;
    return { k: Math.round(x.a.k), ok: isCalOk(x.a.k, x.a.ex, t.k, x.m) };
  };
  // 초과 일수·전체 일수는 **기간의 모든 날**로 센다 — 예전에는 점 30개로 줄인 뒤에 세어
  // 3개월 보기에서 90일을 적어도 "/ 30일"로 나왔다(코드 검수 #12). 줄이는 것은 그림의 점만.
  const all = entries.map(judge);
  const MAX = 30; // 점이 많으면 균등 샘플링
  let points = all;
  if (all.length > MAX) {
    const step = (all.length - 1) / (MAX - 1);
    points = Array.from({ length: MAX }, (_, i) => all[Math.round(i * step)]);
  }
  const ks = points.map((p) => p.k);
  const targetK = tCur.k;
  const min = Math.min(targetK, ...(ks.length ? ks : [targetK]));
  const max = Math.max(targetK, ...(ks.length ? ks : [targetK]));
  return { points, targetK, min, max, overCount: all.filter((p) => !p.ok).length, n: all.length };
}

// D1 · 칼로리 vs 목표 — 일별 섭취선 + 목표 점선/적정 구역 + 초과일 빨간 점 (기간 토글)
// R2: 둥근 타일·알약 기간 버튼·한 가지 색 선(계산·판정 동일).
export function CalorieBandChart({ allDays, targetsByMode, mode, dayTargets = null }) {
  const [period, setPeriod] = useState("1m");
  // allDays/모드/기간이 안 바뀌면 매 렌더(검색 타이핑 등)마다 전체 순회 재계산하지 않도록 메모이제이션
  const s = useMemo(() => buildCalorieSeries(allDays, targetsByMode, mode, period, today(), dayTargets), [allDays, targetsByMode, mode, period, dayTargets]);

  const pad = Math.max(60, (s.max - s.min) * 0.15);
  const lo = s.min - pad, hi = s.max + pad;
  const Y = (v) => 10 + ((hi - v) / (hi - lo)) * 70;
  const X = (i) => (s.points.length <= 1 ? 150 : 8 + (i / (s.points.length - 1)) * 284);
  const tY = Y(s.targetK);
  const linePts = s.points.map((p, i) => `${X(i)},${Y(p.k)}`).join(" ");

  return (
    <Tile style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: UI.fs.base, color: UI.text, fontWeight: 600 }}>섭취 vs 목표</span>
        <span style={{ fontSize: UI.fs.sm, color: s.overCount > 0 ? UI.warn : UI.sub, ...NUM }}>초과 {s.overCount}일 / {s.n}일</span>
      </div>
      <div role="group" aria-label="기간" style={{ display: "flex", gap: 4, background: UI.chip, borderRadius: 18, padding: 4, marginBottom: 16 }}>
        {PERIODS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setPeriod(k)} aria-pressed={period === k}
            style={{ flex: 1, height: 28, borderRadius: 14, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", fontSize: UI.fs.sm, fontFamily: "inherit", cursor: "pointer",
              background: period === k ? UI.text : "transparent", color: period === k ? UI.bg : UI.sub, fontWeight: period === k ? 600 : 400 }}>{l}</button>
        ))}
      </div>
      {s.n === 0 ? (
        <div style={{ fontSize: UI.fs.sm, color: UI.muted, textAlign: "center", padding: "24px 0" }}>이 기간 식단 기록이 없어요</div>
      ) : (
        <svg width="100%" viewBox="0 0 300 90" preserveAspectRatio="none" style={{ display: "block" }} aria-hidden="true">
          <rect x="0" y={tY} width="300" height={Math.max(0, 80 - tY)} fill={UI.gold} opacity="0.06" />
          <line x1="0" y1={tY} x2="300" y2={tY} stroke={UI.gold} strokeWidth="1" strokeDasharray="4 3" opacity="0.8" />
          <polyline fill="none" stroke={UI.sub} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={linePts} />
          {s.points.map((p, i) => (
            <circle key={i} cx={X(i)} cy={Y(p.k)} r={p.ok ? 2 : 3.2} fill={p.ok ? UI.text : UI.warn} />
          ))}
        </svg>
      )}
      {s.n > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: UI.fs.xs, marginTop: 8, color: UI.muted, ...NUM }}>
          <span><span style={{ color: UI.gold }}>점선</span> 목표 {s.targetK.toLocaleString()} · 아래가 적정</span>
          <span><span style={{ color: UI.warn }}>빨간 점</span> 초과일</span>
        </div>
      )}
    </Tile>
  );
}
