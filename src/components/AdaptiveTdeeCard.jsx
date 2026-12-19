// 적응형 유지칼로리 카드 (설정 › 목표 탭) — 실측 TDEE 표시 + 보정 제안(적용) + 되돌리기.
// 되돌리기 2단계: ① 토글 OFF = 공식 복귀 ② '공식으로 되돌리기' = 오늘부터 보정 0(과거 보존).
import { useState } from "react";
import { pressable } from "./ui/pressable.js";

// "나중에"로 숨긴 제안과 비슷한가 — 같은 방향이고 50kcal 안쪽이면 같은 제안으로 본다(#134 교차 검수 4:
// 정확히 같을 때만 숨기면 하루 사이 −55 → −54 로만 바뀌어도 다시 떴다)
export const SNOOZE_SIMILAR_KCAL = 50;
// 0 근처(둘 다 50kcal 안쪽)는 방향이 바뀌어도 같은 제안으로 본다 — +2 를 미뤘는데 다음 날 −1 로 다시 떴다(#134 재검수 2차 13)
export function isSimilarDelta(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (Math.abs(a) < SNOOZE_SIMILAR_KCAL && Math.abs(b) < SNOOZE_SIMILAR_KCAL) return true;
  return Math.sign(a) === Math.sign(b) && Math.abs(a - b) < SNOOZE_SIMILAR_KCAL;
}

// onSnooze(delta): "나중에" — 이 제안을 한동안 숨긴다(코드 검수 #15: 예전 "나중에"는 onToggle(true)라
// 이미 켜진 상태에서 아무 일도 안 일어났다). 없으면 이 화면에서만 숨긴다.
export function AdaptiveTdeeCard({ estimate, adaptiveOn, currentAdjust, proposal: proposalProp, onToggle, onApply, onRevert, onSnooze }) {
  const [hiddenDelta, setHiddenDelta] = useState(null);
  const proposal = proposalProp && hiddenDelta !== null && isSimilarDelta(proposalProp.delta, hiddenDelta) ? null : proposalProp;
  const card = { background: "#211f1c", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: "0 4px 24px rgba(0,0,0,0.4), 0 1px 6px rgba(0,0,0,0.2)" };
  const Toggle = () => (
    <div {...pressable(() => onToggle(!adaptiveOn), { role: "switch", checked: adaptiveOn })} style={{ width: 42, height: 24, borderRadius: 12, background: adaptiveOn ? "#d4af37" : "#4a453d", position: "relative", cursor: "pointer", flexShrink: 0, transition: "background .15s" }}>
      <div style={{ position: "absolute", top: 3, width: 18, height: 18, borderRadius: "50%", background: "#efe9de", left: adaptiveOn ? 21 : 3, transition: "left .15s" }} />
    </div>
  );
  const head = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: adaptiveOn ? 14 : 0 }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600 }}>적응형 유지칼로리</div>
        <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>최근 4주 데이터로 실제 소모를 역산해 보정</div>
      </div>
      <Toggle />
    </div>
  );

  if (!adaptiveOn) {
    return (
      <div style={card}>
        {head}
        <div style={{ fontSize: 10, color: "#857f73", marginTop: 10, lineHeight: 1.6 }}>꺼짐 — 목표는 공식(BMR×1.05) 기준. 켜면 섭취·체중 추세로 유지칼로리를 측정해 <b style={{ color: "#b0a99b" }}>제안형</b>으로 미세보정합니다.</div>
      </div>
    );
  }

  // 켜짐: 데이터 부족이면 안내, 충분하면 실측 + 제안/되돌리기
  const enough = estimate && estimate.valid;
  const formulaTDEE = enough ? estimate.formulaMaint + estimate.avgExercise : 0;
  const conf = !enough ? "부족" : estimate.confident ? "높음" : "보통";
  const confColor = conf === "높음" ? "#d4af37" : conf === "보통" ? "#d4af37" : "#857f73";
  const pct = estimate ? Math.min(100, Math.round((estimate.loggedDays / estimate.windowDays) * 100)) : 0;

  return (
    <div style={card}>
      {head}

      {!enough ? (
        <div style={{ fontSize: 11.5, color: "#b0a99b", lineHeight: 1.6 }}>
          데이터가 더 쌓이면 켜집니다 — 기록 <b className="mono" style={{ color: "#efe9de" }}>{estimate?.loggedDays ?? 0}/{estimate?.windowDays ?? 28}일</b> · 체중 <b style={{ color: "#efe9de" }}>{estimate?.weighIns ?? 0}회</b>. 그때까진 공식(BMR×1.05)을 씁니다.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <div>
              <div style={{ fontSize: 10, color: "#857f73" }}>실측 유지칼로리 (TDEE)</div>
              <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: "#d4af37", lineHeight: 1 }}>{estimate.measuredTDEE.toLocaleString()}<span style={{ fontSize: 12, color: "#857f73", fontWeight: 400 }}> kcal</span></div>
            </div>
            <div style={{ paddingBottom: 3 }}>
              <div style={{ fontSize: 11, fontVariantNumeric: "tabular-nums", color: "#857f73" }}>공식 추정 {formulaTDEE.toLocaleString()}</div>
              <div style={{ fontSize: 11, fontVariantNumeric: "tabular-nums", color: estimate.delta === 0 ? "#857f73" : "#d4af37" }}>{estimate.delta > 0 ? "▲" : estimate.delta < 0 ? "▼" : "="} {Math.abs(estimate.delta)} kcal</div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, margin: "12px 0 5px" }}>
            <span style={{ color: "#b0a99b" }}>데이터 신뢰도</span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: confColor }}>기록 {estimate.loggedDays}/{estimate.windowDays}일 · 체중 {estimate.weighIns}회 · {conf}</span>
          </div>
          <div style={{ height: 8, background: "#2e2b27", borderRadius: 4, overflow: "hidden" }}><div style={{ width: pct + "%", height: "100%", background: confColor }} /></div>

          {proposal && (
            <div style={{ marginTop: 14, background: "rgba(212,175,55,0.07)", border: "1px solid rgba(212,175,55,0.25)", borderRadius: 12, padding: 12 }}>
              <div style={{ fontSize: 12, color: "#efe9de", lineHeight: 1.6 }}>
                목표를 <b style={{ fontVariantNumeric: "tabular-nums" }}>{proposal.current.k.toLocaleString()} → {proposal.proposed.k.toLocaleString()}</b>로 조정할까요?
                <span style={{ color: "#857f73" }}> (탄수 {proposal.current.c}→{proposal.proposed.c}g · 단백질·지방 유지)</span>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 11 }}>
                <button onClick={() => onApply(proposal.delta)} style={{ flex: 1, padding: 9, background: "#d4af37", border: "none", borderRadius: 8, color: "#161513", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>적용</button>
                <button onClick={() => { setHiddenDelta(proposal.delta); if (onSnooze) onSnooze(proposal.delta); }} style={{ flex: 1, padding: 9, background: "#2e2b27", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#b0a99b", fontSize: 12, cursor: "pointer" }}>나중에</button>
              </div>
            </div>
          )}

          {currentAdjust !== 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, fontSize: 11 }}>
              <span style={{ color: "#857f73", fontVariantNumeric: "tabular-nums" }}>보정 {currentAdjust > 0 ? "+" : ""}{currentAdjust}kcal 적용 중</span>
              <span {...pressable(onRevert)} style={{ color: "#e5484d", cursor: "pointer", textDecoration: "underline" }}>공식으로 되돌리기</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
