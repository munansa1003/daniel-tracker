import { useState } from "react";
import { periodOf } from "../utils.js";
import { recalcExerciseKcal } from "../importMerge.js";

/* ───── 운동 수정 폼 ───── */
export function EditExForm({ exercise, onSave, onCancel, onDelete, weight }) {
  const [duration, setDuration] = useState(String(exercise.duration));
  const [hour, setHour] = useState(exercise.hour || 0);
  const [memo, setMemo] = useState(exercise.memo || "");
  const is = { width: "100%", padding: "10px 12px", background: "#2e2b27", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 6, color: "#efe9de", fontSize: 14, boxSizing: "border-box", marginBottom: 8 };
  // 저장될 값과 같은 규칙으로 미리 보여준다 — 워치 실측 항목은 근사로 바뀌지 않는다(감사 R-42)
  const estKcal = recalcExerciseKcal(exercise, parseInt(duration) || 30, weight || 77.5);
  const measured = exercise.source === "watch";
  return (
    <div>
      <div style={{ background: "#2e2b27", borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 13 }}>
        <div style={{ fontWeight: 500, marginBottom: 4 }}>{exercise.n}</div>
        <div style={{ color: "#857f73", fontSize: 12 }}>
          {measured ? `⌚ 워치 실측 ${exercise.kcal}kcal · ${exercise.duration}분` : `MET ${exercise.m}`}
        </div>
      </div>
      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>운동 시간 (분)</div>
      <input type="number" min="1" value={duration} onChange={e => setDuration(e.target.value)} style={is} />
      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>시간대</div>
      <select value={hour} onChange={e => setHour(parseInt(e.target.value))}
        style={{ ...is, fontVariantNumeric: "tabular-nums" }}>
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h}>{String(h).padStart(2, "0")}:00 {periodOf(h).name}</option>
        ))}
      </select>
      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>메모</div>
      <input value={memo} onChange={e => setMemo(e.target.value)} placeholder="선택사항 (예: 근력 세부 종목)" style={is} />
      <div style={{ background: "#2e2b27", borderRadius: 6, padding: 10, marginBottom: 12, fontSize: 12, fontVariantNumeric: "tabular-nums", color: "#b0a99b" }}>
        {measured ? "실측 소모" : "예상 소모"}: -{estKcal} kcal
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onDelete} style={{ padding: 12, background: "rgba(229,72,77,0.15)", border: "1px solid rgba(229,72,77,0.3)", borderRadius: 8, color: "#e5484d", fontSize: 14, cursor: "pointer" }}>삭제</button>
        <button onClick={onCancel} style={{ flex: 1, padding: 12, background: "#2e2b27", border: "none", borderRadius: 8, color: "#b0a99b", fontSize: 14, cursor: "pointer" }}>취소</button>
        <button onClick={() => onSave({ duration: parseInt(duration) || 30, hour, memo: memo.trim() })}
          style={{ flex: 1, padding: 12, background: "#d4af37", border: "none", borderRadius: 8, color: "#161513", fontSize: 14, fontWeight: 500, cursor: "pointer" }}>저장</button>
      </div>
    </div>
  );
}
