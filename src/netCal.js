// 보정 섭취 판정 — NetCalCard에 있던 계산을 그대로 옮긴 순수 함수(2026-12 R1).
// 홈 다이얼과 NetCalCard가 같은 함수를 써서 판정이 하나로 유지된다. 계산·경계값은 바꾸지 않았다.
//   보정 섭취 adj = 섭취 − 운동 되먹기(모드별 계수: 감량 0.5 / 유지 1.0 / 휴식 0)
//   기준 t = targetK(effectiveTargetK) − 되먹기  → 휴식일 기본 목표로 떨어진다
//   구간: adj < 75% 너무 적음 · < 90% 공격적 · ≤ 100% 적정 · 그 위 초과
import { exFeedback } from "./utils.js";

export const NET_CAL_ZONES = [
  { key: "low", status: "너무 적음", label: "위험", color: "#e05252", emoji: "🔴" },
  { key: "aggressive", status: "공격적", label: "주의", color: "#d4af37", emoji: "🟡" },
  { key: "ok", status: "적정", label: "적정", color: "#5a9e6f", emoji: "🟢" },
  { key: "over", status: "초과", label: "초과", color: "#d4af37", emoji: "🟠" },
];

export function netCalStatus({ intake, exercise, targetK, mode = "cut" }) {
  const fb = exFeedback(mode);
  const fbPct = Math.round(fb * 100);
  const intk = Math.round(intake);
  const ex = Math.round(exercise);
  const eatback = Math.round(ex * fb);
  const adj = intk - eatback;
  const t = (targetK || 1800) - eatback;
  const z1 = Math.round(t * 0.75), z2 = Math.round(t * 0.90);
  const zoneIndex = adj < z1 ? 0 : adj < z2 ? 1 : adj <= t ? 2 : 3;
  const zone = NET_CAL_ZONES[zoneIndex];
  return { fb, fbPct, intk, ex, eatback, adj, t, z1, z2, zoneIndex, zone, status: zone.status, color: zone.color, emoji: zone.emoji, left: t - adj };
}
