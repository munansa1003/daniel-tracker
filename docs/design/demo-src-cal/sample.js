// 전부 지어낸 샘플 데이터. 실제 사람의 기록이 아니다. (PR #112 시연 샘플과 같은 식단·운동 틀)
const pad = (n) => String(n).padStart(2, "0");
export const dayStr = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const rnd = (seed) => { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };
const MENU = [
  [{ n: "그릭요거트 150g", k: 140, p: 14, c: 8, f: 5, hour: 7 }, { n: "바나나 1개", k: 105, p: 1, c: 27, f: 0, hour: 7 }, { n: "삶은 달걀 2개", k: 150, p: 13, c: 1, f: 10, hour: 8 }],
  [{ n: "현미밥 200g", k: 300, p: 6, c: 65, f: 2, hour: 12 }, { n: "닭가슴살 150g", k: 165, p: 35, c: 0, f: 2, hour: 12 }, { n: "된장국", k: 60, p: 4, c: 6, f: 2, hour: 12 }],
  [{ n: "단백질 쉐이크", k: 130, p: 24, c: 5, f: 2, hour: 16 }],
  [{ n: "연어 스테이크 150g", k: 310, p: 30, c: 0, f: 20, hour: 19 }, { n: "고구마 150g", k: 190, p: 2, c: 45, f: 0, hour: 19 }, { n: "샐러드", k: 80, p: 3, c: 10, f: 3, hour: 19 }],
];
const EXS = [{ n: "근력 운동", kcal: 260, duration: 55, m: 5, hour: 18 }, { n: "걷기", kcal: 140, duration: 35, m: 4, hour: 20 }, { n: "실내 자전거", kcal: 230, duration: 30, m: 7, hour: 7 }];

// 날짜 문자열(YYYY-MM-DD) → 그 날 기록. 70일치(달 넘기기를 눌러 볼 수 있게 두 달 넘게).
export function buildSample() {
  const days = {};
  for (let n = 70; n >= 0; n--) {
    if (n === 12 || n === 40 || n === 41) continue; // 기록이 빈 날
    const r = rnd(n + 3); const meals = [];
    MENU.forEach((g, gi) => { if (n === 0 && gi === 3) return; g.forEach((m) => { if (r() > 0.2) meals.push({ ...m, serving: r() > 0.9 ? 1.5 : 1 }); }); });
    if (n % 7 === 2) meals.push({ n: "치킨 3조각", k: 620, p: 38, c: 24, f: 40, hour: 21, serving: 1 });
    const exercises = [];
    const rest = n % 7 === 4;
    if (!rest && n % 7 !== 1) { exercises.push({ ...EXS[0] }); if (r() > 0.5) exercises.push({ ...EXS[1] }); } else if (n % 7 === 1) exercises.push({ ...EXS[2] });
    days[dayStr(n)] = { meals, exercises, mode: "cut", ...(rest ? { dayType: "rest" } : {}) };
  }
  const healthEvents = [{ id: "demo-ev-1", type: "injury", label: "어깨", start: dayStr(9), end: dayStr(7), note: "", exclude: false }];
  return { days, healthEvents, profile: { name: "샘플", weight: 72, height: 174, age: 35, targetFat: 16 } };
}
