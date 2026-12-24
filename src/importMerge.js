// src/importMerge.js — 워치 수입 사서함 → day 기록 병합 (순수 로직).
//
// 사서함 항목을 "수동 입력과 같은 모양"의 운동 항목으로 바꿔 그 날 기록에 넣는다.
// day 문서 쓰기는 호출측(App)이 기존 saveDay와 같은 store.set 경로로 수행 — 이 모듈은
// 계산만 한다. 병합은 importKey 기준 멱등: 이미 반영된 항목은 다시 넣지 않으므로
// ack 유실·다중 기기 동시 병합에도 중복이 생기지 않는다.
import { sortByHour } from "./utils.js";
import { hasRoute, readSplits } from "./routeLine.js";

/* 편집 시 소모 kcal을 어떻게 다시 구할 것인가 — App과 ExerciseSheet 공용 단일 출처.
   워치 자동 수신 항목의 kcal은 **기계가 실제로 측정한 값**이다. 그런데 편집 폼이 이를
   MET 근사(m × 체중 × 분/60)로 갈아치워, 메모만 고쳐도 실측값이 추정값으로 바뀌었다
   (2026-08 감사 R-42). 이제 실측 항목은 시간 비율로만 조정하고 근사로 대체하지 않는다.
   수동 입력 항목은 원래대로 MET로 재계산한다(그쪽은 애초에 추정값이다). */
export function recalcExerciseKcal(ex, nextDuration, weight) {
  const dur = Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : ex.duration;
  if (ex && ex.source === "watch" && Number.isFinite(ex.kcal) && ex.duration > 0) {
    return Math.round(ex.kcal * (dur / ex.duration));   // 실측값을 시간 비율로만 조정
  }
  return Math.round(((ex && ex.m) || 0) * (weight || 0) * dur / 60);
}

/* 운동 한 건 고치기 — 저장(App)과 미리보기(ExerciseSheet)가 같이 쓴다.
   시간을 고치면 페이스도 같은 비율로 바뀐다(거리는 그대로이므로). 거리·심박은 그대로 둔다.
   페이스가 없던 운동에는 칸을 만들지 않는다 — undefined 를 쓰면 Firestore 가 저장을 거절한다.
   근력 부위·대표 종목(parts·lifts)은 비어서 오면 칸 자체를 지운다.
   근력 창(parts 가 온다)에서 분을 안 바꿨으면 kcal 도 그대로 둔다 — 손 입력·복사본은 지금 체중으로 다시 계산돼
   부위만 적어도 소모가 조용히 바뀌었다(감사 #139 F1). 다른 창과 분을 바꾼 저장은 예전 계산 그대로. */
export function applyExerciseEdit(ex, updated, weight) {
  const next = { ...ex, ...updated, kcal: recalcExerciseKcal(ex, updated.duration, weight) };
  if ("parts" in updated && Number.isFinite(ex.kcal) && updated.duration === parseInt(ex.duration)) next.kcal = ex.kcal;
  if (Number.isFinite(ex.pace) && ex.duration > 0 && updated.duration > 0) {
    next.pace = Math.round(ex.pace * (updated.duration / ex.duration));
  }
  for (const k of ["parts", "lifts"]) if (k in updated && !updated[k]?.length) delete next[k];
  return next;
}

// 수정 창(ExerciseSheet)이 kcal을 m×체중×분/60으로 재계산하므로, 수입 항목에도
// 역산한 m을 넣어 기존 편집 UI가 무수정으로 동작하게 한다.
export function deriveM(kcal, duration, weight) {
  if (!(kcal > 0) || !(duration > 0) || !(weight > 0)) return 6; // 평균 유산소 수준 폴백
  const m = (kcal * 60) / (weight * duration);
  return Math.min(30, Math.max(0.5, Math.round(m * 10) / 10));
}

// 사서함 항목 → 앱 운동 항목. importKey(재수입 차단 신분증)와 source(⌚ 배지)가 추가 필드이고,
// 거리·페이스·평균 심박(km·pace·hr)은 숫자일 때만 넘긴다(없으면 칸 자체가 없다).
const MEASURED = ["km", "pace", "hr"];
// 길과 구간 시간 — 앱이 읽을 수 있는 값일 때만 넘긴다(깨진 값은 칸 자체를 안 만든다)
const routePart = (x) => (hasRoute(x) ? { route: x.route, ...(readSplits(x).length ? { splits: x.splits } : {}) } : {});
export function importEntryToExercise(entry, weight) {
  return {
    n: entry.n,
    m: deriveM(entry.kcal, entry.duration, weight),
    memo: "",
    duration: entry.duration,
    kcal: entry.kcal,
    ...Object.fromEntries(MEASURED.filter((k) => Number.isFinite(entry[k])).map((k) => [k, entry[k]])),
    ...routePart(entry),
    ts: entry.ts,      // 시작 시각 epoch(ms) — 기기 간 결정적이라 병합 dedup(n|ts)과도 일관
    hour: entry.hour,
    importKey: entry.importKey,
    source: "watch",
    ...(entry.device ? { device: entry.device } : {}),
  };
}

// days: { "YYYY-MM-DD": rec } (App의 allDays와 같은 형태 — day: 프리픽스 없음)
// 반환: { updatedDays, ackKeys }
//   updatedDays — 실제로 바뀐 날짜만 (saveDay와 같은 레코드 구성: mode/dayType 보존)
//   ackKeys     — 사서함에서 지워도 되는 키 전부(이번에 반영 + 이미 반영돼 있던 것)
export function mergeImports(days, entries, { weight = 0, todayStr = "", mode = "" } = {}) {
  const updatedDays = {};
  const ackKeys = [];
  for (const entry of entries || []) {
    // importKey가 없으면 사서함에서 지목할 수단이 없다 — 건너뛸 수밖에 없다(서버는 이 키를
    // field로 쓰므로 정상 경로에서는 항상 존재한다).
    if (!entry || typeof entry.importKey !== "string" || !entry.importKey) continue;
    // 나머지가 깨진 항목은 **ack해서 치운다**(2026-08 감사 R-16). 예전에는 그냥 건너뛰어
    // 사서함에 영구히 남았고, 매 pull마다 다시 내려왔다. 체성분 병합은 같은 상황에서
    // 이미 ack로 정리하고 있었다 — 두 경로의 정책을 맞춘다.
    const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(entry.date || "");
    const badShape = typeof entry.n !== "string" || !entry.n
      || !Number.isFinite(entry.kcal) || !Number.isFinite(entry.duration);
    if (badDate || badShape) { ackKeys.push(entry.importKey); continue; }

    const base = updatedDays[entry.date] || days[entry.date] || {};
    const list = Array.isArray(base.exercises) ? base.exercises : [];
    if (list.some((x) => x && x.importKey === entry.importKey)) {
      ackKeys.push(entry.importKey); // 이미 반영됨(이전 병합의 ack 유실 등) — 사서함만 비우면 됨
      continue;
    }

    const exercises = sortByHour([...list, importEntryToExercise(entry, weight)]);
    // saveDay와 동일 정책: 오늘은 현재 모드 스탬프, 과거 날은 기존 스탬프 보존. dayType 명시 이월.
    const dayMode = entry.date === todayStr ? mode : base.mode;
    const dayType = base.dayType;
    updatedDays[entry.date] = {
      meals: base.meals || [],
      exercises,
      ...(dayMode ? { mode: dayMode } : {}),
      ...(dayType ? { dayType } : {}),
    };
    ackKeys.push(entry.importKey);
  }
  return { updatedDays, ackKeys };
}

/* 늦게 온 길을 이미 있는 운동에 채운다. 길이 없는 워치 운동에만 넣고, 지운 운동을 되살리거나 다른 칸을 바꾸지 않는다.
   days = 이번에 받은 운동까지 합친 기록. 돌려주는 모양은 mergeImports 와 같고,
   missing = 이 기기 기록에 그 운동이 없는 길(지웠거나, 다른 기기가 받은 운동을 아직 못 본 것) */
export function fillRoutes(days, routes) {
  const updatedDays = {}, ackKeys = [], missing = [];
  for (const r of routes || []) {
    if (!r || typeof r.importKey !== "string" || !r.importKey) continue;
    ackKeys.push(r.importKey);
    const day = updatedDays[r.date] || days[r.date], list = Array.isArray(day?.exercises) ? day.exercises : [];
    if (!list.some((x) => x && x.importKey === r.importKey)) { missing.push({ importKey: r.importKey, date: r.date }); continue; }
    const at = list.findIndex((x) => x && x.importKey === r.importKey && x.source === "watch" && !hasRoute(x));
    const part = routePart(r);
    if (at < 0 || !part.route) continue;
    updatedDays[r.date] = { ...day, exercises: list.map((x, i) => (i === at ? { ...x, ...part } : x)) };
  }
  return { updatedDays, ackKeys, missing };
}

/* 수동 입력이 자동 수신분과 겹치는지 — 이중 계상 경고 (2026-08 감사 R-18).

   워치가 이미 올린 운동을 사용자가 손으로 또 넣으면 소모 kcal이 두 번 계산되고,
   그 값은 잔여 칼로리·적응형 TDEE 역산까지 흘러간다. 지금까지 방어는 문서 수칙뿐이었다.

   **막지 않고 알리기만 한다.** 진짜로 두 번 운동한 날(아침 러닝 + 저녁 러닝)이 있으므로
   차단하면 정상 기록을 막게 된다. 사용자가 판단할 근거만 준다.

   겹침 기준: 같은 날 · 자동 수신분(source==="watch") · 시간대 ±1시간 · 종목명이 서로를 포함.
   시간 해상도가 "시(hour)"뿐이라 분 단위로는 비교할 수 없다 — ±1시간이 이 데이터로
   표현 가능한 가장 좁은 창이다. */
const normName = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();

export function findWatchOverlap(exercises, candidate, hour) {
  const h = Number.isFinite(hour) ? hour : Number(candidate && candidate.hour);
  if (!Number.isFinite(h)) return null;
  const a = normName(candidate && candidate.n);
  if (!a) return null;
  for (const e of exercises || []) {
    if (!e || e.source !== "watch") continue;
    if (!Number.isFinite(Number(e.hour)) || Math.abs(Number(e.hour) - h) > 1) continue;
    const b = normName(e.n);
    if (!b) continue;
    if (a.includes(b) || b.includes(a)) return e;
  }
  return null;
}
