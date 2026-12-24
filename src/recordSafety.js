// 기록 지키기 순수 함수 — 코드 검수 2026-12-17 묶음 1 (#2 되돌리기 · #3 체성분 다시 적기 · #5 날짜 넘김)
// firebase·React 의존 없음 — record-safety.test.js 가 단독으로 시험한다.

/* #2 복사 되돌리기 ─────────────────────────────────────────────
   예전 되돌리기는 "복사 직전 목록(prev)"을 **지금 보고 있는 날짜**에 통째로 저장했다.
   복사 뒤 6초 안에 날짜를 바꾸고 되돌리기를 누르면 다른 날 기록을 그 목록으로 덮었다.
   이제는 복사한 날짜를 기억하고, 그날 목록에서 **복사로 넣은 항목만** 뺀다.
   (복사 뒤 손으로 더 넣은 항목도 지워지지 않는다.) 항목 구분은 이름|ts — 복사 항목은 새 ts 를 받는다. */
export const copyKey = (it) => `${it && it.n}|${it && it.ts}`;

/* 목록 안에서 항목 하나를 가리키는 이름표 — copyKey 에 "같은 것 중 몇 번째"를 붙인다(옛 기록에는 ts 가 겹치거나 없는 항목이 있다).
   순번으로 기억하면 창이 열린 사이 워치 운동이 끼어들 때 다른 운동을 고치거나 지울 수 있다(2026-12-24). */
export function itemId(list, idx) {
  const k = copyKey(list[idx]);
  return `${k}|${list.slice(0, idx).filter((it) => copyKey(it) === k).length}`;
}
export const indexOfItem = (list, id) => list.findIndex((_, i) => itemId(list, i) === id);

export function removeCopied(list, addedKeys) {
  const want = new Map();
  for (const k of addedKeys || []) want.set(k, (want.get(k) || 0) + 1);
  const out = [];
  for (const it of list || []) {
    const k = copyKey(it);
    const n = want.get(k) || 0;
    if (n > 0) { want.set(k, n - 1); continue; }
    out.push(it);
  }
  return out;
}

/* #3 체성분 다시 적기 ─────────────────────────────────────────────
   같은 날 기록이 이미 있을 때 체중 칸만 채워 저장하면 골격근·체지방·점수가 0 으로 덮였다.
   빈 칸은 "그 값은 그대로"로 읽는다. 그날 기록이 없으면 예전과 같다(빈 칸 = 0).
   숫자로 읽을 수 없는 칸도 빈 칸과 같게 본다. 체중은 필수(호출 쪽이 이미 막음). */
const blank = (v) => v === undefined || v === null || String(v).trim() === "";
export function buildBodyEntry(date, existing, w, muscle, fatPct, score) {
  const num = (v, keep, parse) => {
    if (blank(v)) return keep;
    const n = parse(v);
    return Number.isFinite(n) ? n : keep;
  };
  const ex = existing || null;
  return {
    date,
    weight: parseFloat(w),
    muscle: num(muscle, ex ? (ex.muscle ?? 0) : 0, parseFloat) || 0,
    fatPct: num(fatPct, ex ? (ex.fatPct ?? 0) : 0, parseFloat) || 0,
    score: num(score, ex ? (ex.score ?? 0) : 0, (v) => parseInt(v)) || 0,
  };
}

/* #5 밤을 넘긴 앱 ─────────────────────────────────────────────
   앱을 닫지 않고 다음 날 다시 열면 선택 날짜가 어제에 머물러, 아침 기록이 어제 칸에 들어갔다.
   "어제의 오늘"을 보고 있던 경우에만 새 오늘로 옮긴다 — 사용자가 일부러 지난 날을 열어 둔 경우는 그대로. */
export function rolloverDate(selected, lastToday, nowToday) {
  if (lastToday && nowToday && lastToday !== nowToday && selected === lastToday) return nowToday;
  return selected;
}

/* #14 복사한 워치 운동 (코드 검수 2026-12-17) ─────────────────────────────
   워치가 보낸 운동을 다른 날로 복사하면 출처 표시(source:"watch"·device·importKey)까지 따라가
   "자동 수신 일괄 삭제"에 손으로 복사한 운동도 함께 지워졌다. 복사본은 손 입력으로 바꾼다.
   kcal·m(역산한 강도)·시간은 그대로 — 같은 운동을 한 번 더 한 것으로 본다.
   거리·페이스·심박(km·pace·hr)과 달린 길(route·splits)은 워치가 그날 잰 값이라 따라가지 않는다(2026-12-24). */
export function asManualCopy(ex) {
  if (!ex || typeof ex !== "object" || ex.source !== "watch") return ex;
  const out = { ...ex };
  delete out.source; delete out.device; delete out.importKey;
  delete out.km; delete out.pace; delete out.hr; delete out.route; delete out.splits;
  return out;
}
