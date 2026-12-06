// 공유 글 크기 회귀용 합성 422일 데이터 (결정적 — 시드 LCG, Date.now/Math.random 미사용).
// 실제 사용자 데이터는 일절 없다. 형태만 실사용과 비슷하게 맞춘다:
//   하루 5~7끼(긴 음식 이름) · 워치 자동 수신 운동 · 거의 매일 인바디 자동 측정(sampleTs 포함)
//   · 가끔 같은 날 두 번 측정(아침 + 저녁) · 측정 공백 구간.
// 2026-11-29 실측 공유 글이 약 274KB(상세본·전체 기간)였던 규모를 재현하는 것이 목적이다.
export const SHARE_TODAY = "2026-12-06";
export const SHARE_DAYS_N = 422;

function lcg(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}
const pad = (n) => String(n).padStart(2, "0");
const fmt = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

const FOODS = [
  ["오트밀 50g + 우유 200ml", 290, 14, 40, 8], ["닭가슴살 스테이크 100g(오리지널)", 130, 24, 3, 2],
  ["현미밥 210g(즉석밥)", 310, 6, 68, 2], ["소고기 우둔살 150g 구이", 210, 36, 0, 7],
  ["프로틴 쉐이크 1스쿱(물)", 120, 24, 3, 1], ["그릭요거트 무가당 150g", 110, 15, 6, 3],
  ["삶은 달걀 2개", 150, 13, 1, 10], ["구내식당 점심 1인분(한식)", 720, 32, 95, 22],
  ["바나나 1개", 105, 1, 27, 0], ["아몬드 20g", 120, 4, 4, 10], ["고구마 150g", 195, 2, 45, 0],
  ["연어 포케 1그릇", 560, 30, 60, 20], ["치킨 반마리(후라이드)", 980, 60, 30, 65],
];
const EXS = [["근력 운동", 6], ["실외 걷기", 4], ["실내 사이클", 7], ["러닝", 9], ["하이킹", 6]];

export function buildShareState() {
  const rnd = lcg(20261206);
  const allDays = {};
  const bodyLog = [];
  const end = new Date(SHARE_TODAY + "T12:00:00");
  for (let i = SHARE_DAYS_N - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(d.getDate() - i);
    const ds = fmt(d);
    const t = (SHARE_DAYS_N - i) / SHARE_DAYS_N;
    if (rnd() >= 0.06) {
      const mealN = 5 + Math.floor(rnd() * 3);
      const meals = [];
      for (let m = 0; m < mealN; m++) {
        const f = FOODS[Math.floor(rnd() * FOODS.length)];
        const serving = rnd() < 0.25 ? 1.5 : 1;
        meals.push({ n: f[0], k: f[1], p: f[2], c: f[3], f: f[4], serving, hour: 6 + Math.floor(rnd() * 16), ts: 0 });
      }
      const exercises = [];
      const exN = rnd() < 0.7 ? 1 + Math.floor(rnd() * 2) : 0;
      for (let e = 0; e < exN; e++) {
        const x = EXS[Math.floor(rnd() * EXS.length)];
        const duration = 20 + Math.floor(rnd() * 60);
        exercises.push({ n: x[0], m: x[1], duration, kcal: Math.round((x[1] * 73 * duration) / 60), hour: 6 + Math.floor(rnd() * 15), source: "watch", ts: 0 });
      }
      allDays[ds] = { mode: "cut", meals, exercises };
    }
    // 인바디: 40일 공백 구간(앞쪽) 외에는 85% 확률로 측정. 측정 시각 06:00~07:59(KST) — UTC로 저장.
    const inGap = i > 290 && i < 330;
    if (!inGap && rnd() < 0.85) {
      const base = {
        weight: Math.round((77.0 - 3.6 * t + (rnd() - 0.5) * 0.8) * 10) / 10,
        muscle: Math.round((34.4 - 0.3 * t + (rnd() - 0.5) * 0.4) * 10) / 10,
        fatPct: Math.round((21.5 - 2.8 * t + (rnd() - 0.5) * 0.6) * 10) / 10,
        score: 80 + Math.floor(rnd() * 8),
      };
      const kstMidnightUtc = Date.parse(ds + "T00:00:00+09:00");
      const am = kstMidnightUtc + (6 * 60 + Math.floor(rnd() * 120)) * 60000;
      bodyLog.push({ date: ds, ...base, sampleTs: am, auto: true });
      // 가끔 같은 날 저녁 재측정(비공복 — 체중이 더 높게 나온다)
      if (rnd() < 0.08) {
        bodyLog.push({ date: ds, ...base, weight: Math.round((base.weight + 0.9) * 10) / 10, sampleTs: kstMidnightUtc + 21 * 3600000, auto: true });
      }
    }
  }
  return {
    allDays, bodyLog,
    goals: {}, user: { height: 175, age: 42 },
    mode: "cut",
    targets: { p: 165, c: 118, f: 45, k: 1536, weight: 74 },
    targetsByMode: {
      cut: { p: 165, c: 118, f: 45, k: 1536, weight: 74 },
      maintain: { p: 165, c: 170, f: 45, k: 1746, weight: 74 },
    },
    appAdjust: -55,
    tdeeHistory: [{ from: "2026-06-01", adjust: -55 }],
    healthEvents: [{ id: 1, type: "illness", label: "감기", start: "2026-11-20", end: "2026-11-22", exclude: false }],
  };
}
