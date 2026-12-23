// 운동 한 건 보기·고치기 창 — 워치가 잰 거리·페이스·평균 심박을 크게 보여 주고, 분·시간대·메모를 고친다.
// 거리·심박은 여기서 고치지 않는다. 근력은 평균 심박을 윗줄에 작게만 보여 준다.
import { useState } from "react";
import { UI, NUM } from "../theme.jsx";
import { Sheet } from "./ui/Sheet.jsx";
import { Icon } from "./ui/Icon.jsx";
import { PillButton } from "./ui/Pill.jsx";
import { FIELD, FieldLabel } from "./ui/Field.jsx";
import { periodOf } from "../utils.js";
import { applyExerciseEdit } from "../importMerge.js";
import { isStrength } from "../analysisExport.js";
import { kmText, paceParts, hrText } from "../exerciseDetail.js";

function StatTiles({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, gap: 8, marginTop: 16 }}>
      {items.map(([label, value]) => (
        <div key={label} style={{ background: UI.chip, borderRadius: UI.radius.inner, padding: "16px 4px 14px", textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: UI.text, whiteSpace: "nowrap", letterSpacing: "-0.03em", ...NUM }}>{value}</div>
          <div style={{ fontSize: UI.fs.xs, color: UI.sub, marginTop: 6, whiteSpace: "nowrap" }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

function Body({ ex, weight, onSave, onDelete }) {
  const [duration, setDuration] = useState(String(ex.duration ?? ""));
  const [hour, setHour] = useState(ex.hour || 0);
  const [memo, setMemo] = useState(ex.memo || "");
  const watch = ex.source === "watch", strength = isStrength(ex.n), pace = paceParts(ex), hr = hrText(ex);
  const stats = strength ? [] : [kmText(ex) && ["거리", kmText(ex)], pace && [pace.label, pace.v], hr && ["평균 심박", hr]].filter(Boolean);
  const updated = { duration: parseInt(duration) || ex.duration || 30, hour, memo: memo.trim() };
  // 저장될 값과 같은 함수로 미리 보여 준다 — 워치 실측은 근사로 바뀌지 않는다(감사 R-42)
  const kcal = applyExerciseEdit(ex, updated, weight).kcal;
  const facts = [`${String(ex.hour || 0).padStart(2, "0")}시`, `${ex.duration || 0}분`, `${Math.round(ex.kcal || 0).toLocaleString("ko-KR")}kcal`, strength && hr && `평균 심박 ${hr}`, !watch && ex.m > 0 && `MET ${ex.m}`].filter(Boolean);
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 4, fontSize: UI.fs.md, color: UI.sub, marginTop: -10, ...NUM }}>
        {facts.map((t, i) => <span key={i} style={{ whiteSpace: "nowrap" }}>{i > 0 && "· "}{t}</span>)}
        {watch && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>· <Icon name="watch" size={14} />워치 기록</span>}
      </div>
      {stats.length > 0 && <StatTiles items={stats} />}
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <FieldLabel>운동 시간(분)</FieldLabel>
          <input inputMode="numeric" aria-label="운동 시간(분)" value={duration} onChange={(e) => setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))} style={{ ...FIELD, ...NUM, fontSize: 16 }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <FieldLabel>시간대</FieldLabel>
          <select aria-label="시간대" value={hour} onChange={(e) => setHour(parseInt(e.target.value))} style={{ ...FIELD, ...NUM, fontSize: 16 }}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}시 {periodOf(h).name}</option>)}
          </select>
        </div>
      </div>
      <FieldLabel>메모</FieldLabel>
      <input aria-label="메모" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={strength ? "선택사항 (예: 근력 세부 종목)" : "선택사항"} style={{ ...FIELD, fontSize: 16 }} />
      <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "12px 4px 0", ...NUM }}>{watch ? "워치가 잰 소모" : "예상 소모"} {kcal.toLocaleString("ko-KR")}kcal</div>
      {/* 창이 길어져도 "저장"은 늘 보인다 — 시트 아래 여백(32)까지 덮는다 */}
      <div style={{ position: "sticky", bottom: -32, margin: "8px -20px -32px", padding: "12px 20px 32px", background: UI.tile, display: "flex", gap: 8 }}>
        <PillButton tone="soft" onClick={onDelete} style={{ height: 52, borderRadius: 26, padding: "0 20px", color: UI.warn }}>삭제</PillButton>
        <PillButton tone="gold" onClick={() => onSave(updated)} style={{ flex: 1, height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600 }}>저장</PillButton>
      </div>
    </>
  );
}

// ex 가 없으면(닫힘·그 운동이 사라짐) 아무것도 그리지 않는다. id 가 바뀌면 적던 칸을 새로 채운다.
export function ExerciseSheet({ ex, id, onClose, ...rest }) {
  return <Sheet open={!!ex} onClose={onClose} title={ex?.n}>{ex && <Body key={id} ex={ex} {...rest} />}</Sheet>;
}
