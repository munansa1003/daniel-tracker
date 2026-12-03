// 운동 탭 주인공 "일주일 링"(R3) — 최근 7일 조각 링 안에 운동 연속 일수(금색),
// 아래에 오늘 시간·소모·평균 강도, 미기록이면 연속 끊김 안내. 계산은 workoutStreak(홈 도장과 공용).
// date=선택일, exercises=그 날 라이브 배열, exTotal=그 날 소모, allDays=전체, todayStr=today().
import { workoutStreak } from "../workoutStreak.js";
import { UI, NUM } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const shift = (ds, n) => { const d = new Date(ds + "T12:00:00"); d.setDate(d.getDate() + n); return d; };
// 각도(도, 12시=0, 시계 방향) 구간의 호 경로
const arcPath = (cx, cy, r, a0, a1) => {
  const p = (a) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

export function WorkoutStamp({ date, exercises, exTotal, allDays, todayStr }) {
  // 연속·최장·최근 7칸 계산은 src/workoutStreak.js. 휴식 도장일은 잇되 세지 않는다(감사 R-20).
  const { cur, prevS, longest, dots, isRest: todayIsRest } = workoutStreak(allDays, date);
  const recorded = (exercises || []).length > 0;

  const mins = (exercises || []).reduce((s, e) => s + (e.duration || 0), 0);
  const metW = (exercises || []).reduce((s, e) => s + (e.m || 0) * (e.duration || 0), 0);
  const avgMET = mins > 0 ? metW / mins : 0;
  const isToday = date === todayStr;
  const exDays = dots.filter((d) => d === "ex").length;

  const S = 240, C = S / 2, R = 96;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ position: "relative", width: S, height: S, margin: "0 auto" }}>
        <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`최근 7일 중 ${exDays}일 운동`}>
          {dots.map((st, i) => {
            const a0 = i * (360 / 7) + 6, a1 = (i + 1) * (360 / 7) - 6;
            const last = i === 6;
            const mid = ((a0 + a1) / 2) * Math.PI / 180;
            const d = shift(date, i - 6);
            const label = last ? (isToday ? "오늘" : DOW[d.getDay()]) : DOW[d.getDay()];
            return (
              <g key={i}>
                <path d={arcPath(C, C, R, a0, a1)} fill="none" strokeLinecap="round" strokeWidth={last ? 18 : 12}
                  stroke={st === "ex" ? UI.gold : st === "rest" ? UI.fill : UI.chip} strokeOpacity={st === "ex" && !last ? 0.6 : 1} />
                <text x={C + 70 * Math.sin(mid)} y={C - 70 * Math.cos(mid) + 4} fill={last ? UI.text : UI.muted} fontSize="11" textAnchor="middle" fontFamily={UI.font}>{label}</text>
              </g>
            );
          })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ color: cur > 0 ? UI.gold : UI.muted, lineHeight: 1, ...NUM }}>
            <span style={{ fontSize: 18 }}>🔥</span>{" "}<span style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.03em" }}>{cur}일</span>
          </div>
          <div style={{ fontSize: UI.fs.md, color: UI.sub, marginTop: 6 }}>{recorded ? "연속" : todayIsRest ? "휴식일" : isToday ? "오늘은 아직" : `${date.slice(5)} 기록 없음`}</div>
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: UI.fs.md, color: UI.sub, marginTop: 4, ...NUM }}>최근 7일 {exDays}일 · 최장 {longest}일</div>

      {recorded && (
        <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
          {[["시간", `${mins}분`], ["소모 kcal", `-${Math.round(exTotal).toLocaleString()}`], ["평균 MET", avgMET.toFixed(1)]].map(([l, v]) => (
            <Tile key={l} style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: UI.fs.sm, color: UI.sub }}>{l}</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: UI.text, marginTop: 4, ...NUM }}>{v}</div>
            </Tile>
          ))}
        </div>
      )}
      {/* 쉬기로 도장을 찍은 날에 "안 하면 끊김"은 틀린 독촉이다 — 계획대로 쉬는 중이다(감사 R-20) */}
      {!recorded && isToday && todayIsRest && (
        <div style={{ marginTop: 16, padding: "12px 16px", border: `1.5px dashed ${UI.fill}`, borderRadius: UI.radius.inner, fontSize: UI.fs.md, color: UI.sub }}>
          😴 오늘은 휴식일 · 연속은 유지돼요{cur > 0 && <span style={{ color: UI.muted }}> (🔥{cur}일)</span>}
        </div>
      )}
      {!recorded && isToday && !todayIsRest && (
        <div style={{ marginTop: 16, padding: "12px 16px", border: `1.5px dashed ${UI.fill}`, borderRadius: UI.radius.inner, fontSize: UI.fs.md, color: UI.sub }}>
          오늘 운동 미기록 · 1건만 기록하면 이어져요{prevS > 0 && <span style={{ color: UI.warn }}> · 안 하면 🔥{prevS}일 끊김</span>}
        </div>
      )}
    </div>
  );
}
