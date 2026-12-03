// 체성분 평균선 그림 — 굵은 금색 선 = 7일 평균, 작은 점 = 그날 측정값, 점선 = 목표.
// 값 계산은 하지 않는다(평균은 bodyTrend.js가 계산해 avgs로 넘긴다). 날짜 간격에 비례해 그린다.
import { UI } from "../theme.jsx";
import { dayNum } from "../bodyTrend.js";

const W = 320;
const valid = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// log: 날짜 오름차순 전체 기록 · avgs: log와 같은 길이의 7일 평균 · period: 7|30|90|9999(일)
export function BodyTrendChart({ log, avgs, metricKey, period, goal, unit, label, height = 170 }) {
  const n = log.length - 1;
  const last = n >= 0 ? dayNum(log[n].date) : 0;
  // 기간 필터는 옛 차트와 같은 기준: 마지막 측정일 − period일 이후(포함)
  const idx = [];
  for (let i = 0; i <= n; i++) {
    if ((period >= 9999 || dayNum(log[i].date) >= last - period) && (valid(log[i][metricKey]) || avgs[i] != null)) idx.push(i);
  }
  if (idx.length < 2) {
    return <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", fontSize: UI.fs.sm, color: UI.muted }}>이 기간에는 측정 기록이 부족합니다</div>;
  }
  const vals = [];
  idx.forEach((i) => { if (valid(log[i][metricKey])) vals.push(log[i][metricKey]); if (avgs[i] != null) vals.push(avgs[i]); });
  const lastAvg = avgs[idx[idx.length - 1]];
  // 목표가 평균 근처(±1)면 축에 넣어 함께 보이게 한다 — 멀면 선이 납작해지므로 넣지 않는다
  if (valid(goal) && lastAvg != null && Math.abs(goal - lastAvg) < 1) vals.push(goal);
  const mn = Math.min(...vals) - 0.2, mx = Math.max(...vals) + 0.2;
  const x0 = dayNum(log[idx[0]].date), xs = Math.max(1, dayNum(log[idx[idx.length - 1]].date) - x0);
  const x = (i) => ((dayNum(log[i].date) - x0) / xs) * (W - 12) + 6;
  const y = (v) => height - 20 - ((v - mn) / (mx - mn)) * (height - 36);
  const pts = idx.filter((i) => avgs[i] != null);
  let d = "";
  pts.forEach((i, k) => {
    if (k === 0) { d = `M ${x(i).toFixed(1)} ${y(avgs[i]).toFixed(1)}`; return; }
    const p = pts[k - 1], xm = ((x(p) + x(i)) / 2).toFixed(1);
    d += ` C ${xm} ${y(avgs[p]).toFixed(1)}, ${xm} ${y(avgs[i]).toFixed(1)}, ${x(i).toFixed(1)} ${y(avgs[i]).toFixed(1)}`;
  });
  const li = pts[pts.length - 1];
  const showGoal = valid(goal) && goal >= mn && goal <= mx;
  const base = height - 20;
  return (
    <div role="img" aria-label={`${label} 7일 평균 추이${lastAvg != null ? `, 최근 ${lastAvg}${unit}` : ""}`}>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" aria-hidden="true" style={{ display: "block", overflow: "visible" }}>
        {showGoal && <>
          <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke={UI.sub} strokeWidth="1" strokeDasharray="2 6" strokeLinecap="round" />
          <text x={W} y={y(goal) - 6} fill={UI.sub} fontSize="10" textAnchor="end" fontFamily={UI.font}>목표 {goal}</text>
        </>}
        {pts.length >= 2 && <path d={`${d} L ${x(li).toFixed(1)} ${base} L ${x(pts[0]).toFixed(1)} ${base} Z`} fill="rgba(212,175,55,0.06)" />}
        {idx.filter((i) => valid(log[i][metricKey])).map((i) => <circle key={i} cx={x(i)} cy={y(log[i][metricKey])} r="2.5" fill={UI.muted} />)}
        {pts.length >= 2 && <path d={d} fill="none" stroke={UI.gold} strokeWidth="3" strokeLinecap="round" />}
        {li != null && <circle cx={x(li)} cy={y(avgs[li])} r="6" fill={UI.bg} stroke={UI.gold} strokeWidth="3" />}
        <text x="6" y={height - 4} fill={UI.muted} fontSize="10" fontFamily={UI.font}>{md(log[idx[0]].date)}</text>
        <text x={W - 6} y={height - 4} fill={UI.muted} fontSize="10" textAnchor="end" fontFamily={UI.font}>{md(log[idx[idx.length - 1]].date)}</text>
      </svg>
    </div>
  );
}
