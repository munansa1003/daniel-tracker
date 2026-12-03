// 오늘 운동 도장 & 스트릭 — 운동 탭 진입 즉시 '오늘 했나' + 연속일을 보여주고,
// 미기록이면 손실회피(연속 끊김) 경고로 기록을 유도. 부위 데이터가 없어 MET/분/소모로만 요약.
// date=선택일, exercises=그 날 라이브 배열, exTotal=그 날 소모, allDays=전체, todayStr=today().
import { workoutStreak } from "../workoutStreak.js";

export function WorkoutStamp({ date, exercises, exTotal, allDays, todayStr }) {
  const card = { background: "#1e1e1e", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: "0 4px 24px rgba(0,0,0,0.4), 0 1px 6px rgba(0,0,0,0.2)" };
  // 연속·최장·최근 7칸 계산은 src/workoutStreak.js(홈 도장과 공용). 규칙은 그 파일 주석 참고.
  const { cur, prevS, longest, dots, isRest: todayIsRest } = workoutStreak(allDays, date);
  const recorded = (exercises || []).length > 0;

  const mins = (exercises || []).reduce((s, e) => s + (e.duration || 0), 0);
  const metW = (exercises || []).reduce((s, e) => s + (e.m || 0) * (e.duration || 0), 0);
  const avgMET = mins > 0 ? metW / mins : 0;
  const isToday = date === todayStr;

  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {recorded ? (
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, fontFamily: "monospace", color: "#5a9e6f" }}>✅ {mins}분 · 평균 MET {avgMET.toFixed(1)}</div>
            <div style={{ fontSize: 12, fontFamily: "monospace", color: "#4a8fc9", marginTop: 3 }}>-{Math.round(exTotal).toLocaleString()} kcal</div>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: "#707070" }}>{isToday ? "오늘" : date.slice(5)} 운동 기록</div>
        )}
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 14, fontWeight: 600, fontFamily: "monospace", color: cur > 0 ? "#f5f5f0" : "#4a4a4a" }}>🔥 {cur}일</div>
          <div style={{ fontSize: 10, fontFamily: "monospace", color: "#707070" }}>최장 {longest}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 5, marginTop: 12 }}>
        {dots.map((s, i) => (
          <div key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: s === "ex" ? "#5a9e6f" : s === "rest" ? "#3c5273" : "#2a2a2a" }} />
        ))}
      </div>
      {/* 쉬기로 도장을 찍은 날에 "안 하면 끊김"은 틀린 독촉이다 — 계획대로 쉬는 중이다(감사 R-20) */}
      {!recorded && isToday && todayIsRest && (
        <div style={{ marginTop: 12, padding: "9px 10px", border: "1px dashed #3c5273", borderRadius: 10, fontSize: 11, color: "#6a8fc9" }}>
          😴 오늘은 휴식일 · 연속은 유지돼요{cur > 0 && <span style={{ color: "#707070" }}> (🔥{cur}일)</span>}
        </div>
      )}
      {!recorded && isToday && !todayIsRest && (
        <div style={{ marginTop: 12, padding: "9px 10px", border: "1px dashed #4a4a4a", borderRadius: 10, fontSize: 11, color: "#707070" }}>
          오늘 운동 미기록 · 1건만 기록해요!{prevS > 0 && <span style={{ color: "#e05252" }}> 안 하면 🔥{prevS}일 끊김</span>}
        </div>
      )}
    </div>
  );
}
