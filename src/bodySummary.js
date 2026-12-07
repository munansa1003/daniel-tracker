// 공유 글(AI 분석용) 맨 앞 "체성분 요약" 계산 — 표시용 순수 함수.
// 저장 값·bodyMetrics.js·골든셋과 무관하다. 문서에 실을 숫자만 만든다(테스트 대상).
//
// 왜 필요한가(2026-11-29 실측): 공유 글 전체가 ~274KB인데 Claude 웹 리더는 앞 ~36,000자에서
// 자른다. 체성분 기록이 맨 끝에 있어 AI가 체성분을 아예 못 읽었다. 그래서 핵심 숫자를 맨 앞에
// 짧게 모은다.
//
// 재사용(새로 만들지 않음):
//   - 7일 평균·지난주 대비: bodyTrend.js(rollingAverage·changeSince·changeLabel) — 체성분 화면과 같은 규칙
//   - 체지방량: bodyMetrics.fatMassOf — 단일 출처(감사 R-33)
//   - 측정 시각·저녁 판정: bodyDraft.sampleTimeLabel·isEveningSample — KST 고정 오프셋
// 새로 만든 것: 같은 날 2건이면 이른 것 하나 고르기(실데이터에선 드묾), 4주 최소제곱 기울기, 측정 공백 목록.
import { rollingAverage, changeSince, dayNum } from "./bodyTrend.js";
import { fatMassOf } from "./bodyMetrics.js";
import { isEveningSample } from "./bodyDraft.js";

const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const valid = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
// 날짜 칸은 "YYYY-MM-DD" 만 — "2026/12/01" 같은 모양은 날짜 계산이 NaN 이 되어 요약 평균이 전부 "—"가 됐다(감사 #122 F12)
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// 같은 날 기록이 2건 이상이면 그날 하나만 남긴다 — 가장 이른 측정을 고른다.
// ⚠ 앱 저장소(bodylog)는 원래 하루 1건이다(같은 날 다시 재면 마지막 측정으로 덮어씀 — bodyDraft.js.
//   2026-12-08~ 날짜는 저장 단계에서 이미 가장 이른 측정이 남는다 — bodyDraft.EARLIEST_RULE_FROM).
//   그래서 실제 데이터에서는 거의 고를 것이 없고, 백업 병합 등으로 같은 날 2건이 생길 때만 작동한다.
//   요약 문구도 "아침 값"이라고 하지 않는다(감사 #122 F1). 이 함수는 저장 규칙을 바꾸지 않는다.
// 정렬 키: sampleTs가 있으면 그 시각, 없으면 맨 뒤(+∞). 모두 시각이 없으면 목록에서 먼저 나온 것.
// 반환: { daily: 날짜 오름차순 [{...record, fatMass}], dupDays: 2회 이상 잰 날 수,
//        skipped: 형식이 깨져 뺀 기록 수(날짜가 YYYY-MM-DD 아님·체중이 양의 숫자 아님 — 복원·외부 기록에서만 생김, 감사 #122 F12) }
export function pickMorningDaily(log) {
  const byDate = new Map();
  let order = 0, skipped = 0;
  for (const b of Array.isArray(log) ? log : []) {
    if (!b || typeof b.date !== "string" || !ISO_DAY.test(b.date) || !valid(b.weight)) { skipped++; continue; }
    const key = Number.isFinite(b.sampleTs) ? b.sampleTs : Infinity;
    const cur = { b, key, order: order++ };
    if (!byDate.has(b.date)) byDate.set(b.date, []);
    byDate.get(b.date).push(cur);
  }
  let dupDays = 0;
  const daily = [];
  for (const date of [...byDate.keys()].sort()) {
    const list = byDate.get(date);
    if (list.length > 1) dupDays++;
    list.sort((x, y) => (x.key === y.key ? x.order - y.order : x.key < y.key ? -1 : 1));
    const b = list[0].b;
    daily.push({ ...b, fatMass: fatMassOf(b.weight, b.fatPct) });
  }
  return { daily, dupDays, skipped };
}

// 최근 days일(마지막 측정일 포함) 안 측정값의 최소제곱 기울기 → kg/주(소수 둘째 자리).
// 하루 값의 출렁임보다 흐름을 보려는 값. 점이 4개 미만이거나 기간이 14일 미만이면 null(믿기 어려움).
export function slopePerWeek(daily, key, days = 28) {
  if (!Array.isArray(daily) || !daily.length) return null;
  const last = dayNum(daily[daily.length - 1].date);
  const pts = daily
    .filter((b) => dayNum(b.date) > last - days && valid(b[key]))
    .map((b) => [dayNum(b.date), b[key]]);
  if (pts.length < 4) return null;
  if (pts[pts.length - 1][0] - pts[0][0] < 14) return null;
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
  if (sxx === 0) return null;
  const v = round2((sxy / sxx) * 7);
  return Object.is(v, -0) ? 0 : v;
}

// 측정 공백: 연속한 두 측정 사이에 측정 없는 날이 minDays일 이상인 구간.
// startDate를 주면 기간 시작 ~ 첫 측정 앞도 공백으로 센다(감사 #122 F4 — 앞 50일 무측정이 "없음"으로 보이던 것).
// (마지막 측정 뒤 ~ 기간 끝은 요약이 daysSinceLast로 따로 알린다)
// "측정 공백 = 통제 공백"(시즌 1 교훈) — 요약에서 먼저 보이게 한다.
// 반환: [{ from, to, days }] (from·to = 측정이 없던 첫날·마지막날)
export function measurementGaps(daily, minDays = 7, startDate = null) {
  const out = [];
  if (startDate && (daily || []).length) {
    const lead = dayNum(daily[0].date) - dayNum(startDate);
    if (lead >= minDays) out.push({ from: startDate, to: shiftDate(daily[0].date, -1), days: lead });
  }
  for (let i = 1; i < (daily || []).length; i++) {
    const missing = dayNum(daily[i].date) - dayNum(daily[i - 1].date) - 1;
    if (missing >= minDays) {
      out.push({ from: shiftDate(daily[i - 1].date, 1), to: shiftDate(daily[i].date, -1), days: missing });
    }
  }
  return out;
}
const shiftDate = (ds, n) => new Date(Date.parse(`${ds}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 요약 전체. log: 기간 안 체성분 기록(정렬 무관) · endDate: 문서 기간의 마지막 날 · recentDays: 표 기간
// · startDate: 문서 기간의 첫날(주면 기간 앞쪽 무측정도 공백으로 센다)
export function bodySummary(log, endDate, recentDays = 28, startDate = null) {
  const { daily, dupDays, skipped } = pickMorningDaily(log);
  if (!daily.length) return null;
  const n = daily.length - 1;
  const latest = daily[n];
  const keys = ["weight", "muscle", "fatPct", "fatMass"];
  const avgs = {}, avg7 = {}, change = {}, slope = {};
  for (const k of keys) {
    avgs[k] = rollingAverage(daily, k);
    avg7[k] = avgs[k][n];
    change[k] = changeSince(daily, avgs[k]);
    slope[k] = slopePerWeek(daily, k, recentDays);
  }
  const lastNum = dayNum(latest.date);
  const avgWin = daily.filter((b) => dayNum(b.date) > lastNum - 7);
  const slopeWin = daily.filter((b) => dayNum(b.date) > lastNum - recentDays);
  const avgCount = avgWin.length;
  const slopeCount = slopeWin.length;
  // 항목별 건수(감사 #122 F3): "측정 N건"은 체중 건수다. 골격근·체지방률을 비운 날이 섞이면 그 항목은 더 적은 건수로
  // 평균·기울기가 나온다. 숫자는 그대로 두고 건수만 따로 센다(같으면 문구도 예전 그대로).
  const countBy = (win) => ({ muscle: win.filter((b) => valid(b.muscle)).length, fatPct: win.filter((b) => valid(b.fatPct)).length });
  const avgCountBy = countBy(avgWin);
  const slopeCountBy = countBy(slopeWin);
  const fromNum = dayNum(endDate) - (recentDays - 1);
  const recent = [];
  daily.forEach((b, i) => {
    if (dayNum(b.date) >= fromNum) {
      recent.push({ ...b, avgWeight: avgs.weight[i], avgFatMass: avgs.fatMass[i], avgMuscle: avgs.muscle[i], evening: isEveningSample(b.sampleTs) });
    }
  });
  return {
    latest,
    avg7, avgCount, avgCountBy,
    change,          // 키별 { diff, gap } | null — bodyTrend.changeSince 그대로
    slope, slopeCount, slopeCountBy,
    recent,          // 최근 recentDays일 측정(아침 우선) + 그날 기준 7일 평균
    eveningRecent: recent.filter((r) => r.evening).length,
    daysSinceLast: dayNum(endDate) - lastNum,
    gaps: measurementGaps(daily, 7, startDate),
    dupDays,
    skipped,
    daily,           // 주간 요약이 체중·체지방량 7일 평균을 찾을 때 쓴다
    avgs,
  };
}

// "측정 N건" 뒤에 붙일 항목별 건수 — 체중보다 적은 항목만. 다 같으면 빈 글(예전 문구 그대로).
// 예: countNote(7, { muscle: 1, fatPct: 7 }) → " — 골격근 1건"
export function countNote(n, by) {
  if (!by) return "";
  const parts = [];
  if (by.muscle < n) parts.push(`골격근 ${by.muscle}건`);
  if (by.fatPct < n) parts.push(`체지방 ${by.fatPct}건`);
  return parts.length ? ` — ${parts.join("·")}` : "";
}

export const fmtSigned = (v, digits = 1) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const r = digits === 2 ? round2(v) : round1(v);
  if (r === 0) return (0).toFixed(digits);
  return (r > 0 ? "+" : "") + r.toFixed(digits);
};
