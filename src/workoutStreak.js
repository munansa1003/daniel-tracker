// 운동 연속 일수 — WorkoutStamp에 있던 계산을 그대로 옮긴 순수 함수(2026-12 R1).
// 운동 탭 도장과 홈의 금색 연속 도장이 같은 계산을 쓴다. 규칙은 바꾸지 않았다.
// 쉬기로 "도장을 찍은" 날은 계획의 일부다(감사 R-20): 연속을 **잇되 운동일로 세지는 않는다**.
import { isRestStamp } from "./utils.js";

export const prevDay = (ds) => {
  const d = new Date(ds + "T12:00:00");
  d.setDate(d.getDate() - 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

// date=기준일(선택일). 반환: cur(기준일 포함 과거로 연속 운동일) · prevS(기준일 직전까지) ·
// longest(전체 기록 최장) · dots(기준일에서 과거로 7칸, "ex" | "rest" | "none")
export function workoutStreak(allDays, date) {
  const dayHasEx = (ds) => { const d = allDays && allDays[ds]; return !!(d && d.exercises && d.exercises.length); };
  const dayIsRest = (ds) => isRestStamp(allDays && allDays[ds]) && !dayHasEx(ds);
  const dayKeeps = (ds) => dayHasEx(ds) || dayIsRest(ds);

  let cur = 0, c = date;
  while (dayKeeps(c)) { if (dayHasEx(c)) cur++; c = prevDay(c); }
  let prevS = 0, pc = prevDay(date);
  while (dayKeeps(pc)) { if (dayHasEx(pc)) prevS++; pc = prevDay(pc); }

  const keptDays = Object.keys(allDays || {}).filter(dayKeeps).sort();
  let longest = 0, run = 0, prev = null;
  for (const ds of keptDays) {
    run = (prev && prevDay(ds) === prev) ? run + (dayHasEx(ds) ? 1 : 0) : (dayHasEx(ds) ? 1 : 0);
    if (run > longest) longest = run;
    prev = ds;
  }
  if (cur > longest) longest = cur;

  const dots = [];
  let d7 = date;
  for (let i = 0; i < 7; i++) { dots.unshift(dayHasEx(d7) ? "ex" : dayIsRest(d7) ? "rest" : "none"); d7 = prevDay(d7); }

  return { cur, prevS, longest, dots, isRest: dayIsRest(date) };
}
