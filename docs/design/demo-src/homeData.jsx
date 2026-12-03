// 시연용 — 세 컨셉이 같은 샘플 숫자를 쓰도록 한곳에서 계산한다.
import { buildSample, dayStr } from "./mock/sample.js";
export const fmt = (n) => Math.round(n).toLocaleString();
export const num = { fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum"' };
export const FONT = "'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const period = (h) => (h < 11 ? "아침" : h < 15 ? "점심" : h < 18 ? "간식" : "저녁");
export function homeData() {
  const all = buildSample(); const day = all["day:" + dayStr(0)];
  const meals = day.meals, exs = day.exercises;
  const sum = (k) => Math.round(meals.reduce((s, m) => s + m[k] * m.serving, 0));
  const intake = sum("k"), exTotal = exs.reduce((s, e) => s + e.kcal, 0), eatback = Math.round(exTotal * 0.5);
  const adj = intake - eatback, T = 1470, z1 = Math.round(T * 0.75), z2 = Math.round(T * 0.9);
  const zone = adj < z1 ? 0 : adj < z2 ? 1 : adj <= T ? 2 : 3;
  const groups = []; meals.forEach((m) => { const p = period(m.hour); const g = groups.find((x) => x.p === p) || (groups.push({ p, items: [] }), groups[groups.length - 1]); g.items.push(m); });
  groups.forEach((g) => { g.k = Math.round(g.items.reduce((a, m) => a + m.k * m.serving, 0)); });
  const d = new Date(); const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  const week = []; for (let n = 6; n >= 0; n--) { const dd = new Date(); dd.setDate(dd.getDate() - n); const x = all["day:" + dayStr(n)]; week.push({ d: DOW[dd.getDay()], date: dd.getDate(), ex: !!(x && x.exercises.length), today: n === 0 }); }
  let streak = 0; for (let n = 0; n < 35; n++) { const x = all["day:" + dayStr(n)]; if (x && x.exercises.length) streak++; else break; }
  return { meals, exs, groups, intake, exTotal, eatback, adj, T, z1, z2, zone, left: T - adj,
    zoneName: ["너무 적음", "공격적", "적정", "초과"][zone], zones: ["위험", "주의", "적정", "초과"],
    macros: [{ l: "단백질", v: sum("p"), t: 148 }, { l: "탄수화물", v: sum("c"), t: 163, note: "운동 +33" }, { l: "지방", v: sum("f"), t: 40 }],
    month: d.getMonth() + 1, date: d.getDate(), dow: DOW[d.getDay()] + "요일", week, streak,
    exMin: exs.reduce((s, e) => s + e.duration, 0) };
}
export const Icon = ({ d, size = 20, sw = 1.5 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const I = {
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /></>,
  diet: <><path d="M7 4v7a2 2 0 0 0 4 0V4" /><path d="M9 11v9" /><path d="M16 4c-1.5 1-2 3-2 5s.5 3 2 3v8" /></>,
  ex: <><path d="M4 9v6" /><path d="M7 7v10" /><path d="M17 7v10" /><path d="M20 9v6" /><path d="M7 12h10" /></>,
  body: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M9 9.5a3.5 3.5 0 0 1 6 0" /><path d="m12 9.5 1.5-2" /></>,
  stats: <><path d="M5 20V11" /><path d="M12 20V5" /><path d="M19 20v-6" /></>,
  check: <path d="m6 12.5 4 4 8-9" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  left: <path d="m14 6-6 6 6 6" />, right: <path d="m10 6 6 6-6 6" />,
};
export const TABS = [["홈", I.home], ["식단", I.diet], ["운동", I.ex], ["체성분", I.body], ["통계", I.stats]];
