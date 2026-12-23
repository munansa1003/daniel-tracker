// 톡방에 보내는 글 — 하루 기록을 사람이 읽는 몇 줄로 바꾸는 순수 함수(화면 코드 없음).
// 넣는 것: 날짜 · 운동 종류·거리·분·kcal · 근력 부위·대표 종목 · 끼니별 음식 이름 · 합계 kcal·단백질 g (2026-12-23 결정, 거리·부위는 12-24)
// 넣지 않는 것: 심박·체중·체지방·골격근·목표·컨디션·메모·사진·정확한 시각·앱 주소.
// 그래서 하루 기록을 통째로 받지 않고 날짜·식단·운동만 받는다.
import { periodOf, TIME_PERIODS, aggregateDay } from "./utils.js";
import { kmText, readParts, readLifts, partsText, liftText } from "./exerciseDetail.js";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const num = (v) => (Number.isFinite(v) ? v : 0);
const fmt = (v) => Math.round(num(v)).toLocaleString("ko-KR");
// 이름 속 줄바꿈·겹친 빈칸은 한 칸으로 — 톡방 글의 줄이 흐트러지지 않게. 이름이 없으면 ""
const clean = (v) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

export const cardDate = (ds) => {
  const d = new Date(ds + "T12:00:00");
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
};

// 같은 이름의 운동은 한 줄로 합친다(워치가 끊어 보낸 러닝 20분 + 11분 → 러닝 31분)
// 거리는 합친 운동 모두에 있을 때만 더한다 — 한쪽만 있으면 31분에 3km 처럼 짧게 뛴 것으로 보인다.
// 부위는 합치고, 대표 종목은 적은 만큼 모두 싣는다.
export function mergeExercises(exercises) {
  const by = new Map();
  for (const e of list(exercises)) {
    const n = clean(e.n);
    if (!n) continue;
    const cur = by.get(n) || { n, min: 0, kcal: 0, km: 0, parts: [], lifts: [] };
    cur.min += num(e.duration);
    cur.kcal += num(e.kcal);
    cur.km = cur.km === null || !kmText(e) ? null : cur.km + e.km;
    cur.parts.push(...readParts(e));
    cur.lifts.push(...readLifts(e));
    by.set(n, cur);
  }
  return [...by.values()];
}

// 한 끼니 안의 같은 음식은 양을 더한다. 합이 2 이상 정수일 때만 "×2", 0.5인분 같은 양은 이름만.
function mergeFoods(meals) {
  const by = new Map();
  // serving 결측은 1인분으로 — aggregateDay 와 같은 규칙
  for (const m of meals) by.set(clean(m.n), (by.get(clean(m.n)) || 0) + (Number.isFinite(m.serving) ? m.serving : 1));
  return [...by].map(([n, q]) => {
    const whole = Math.round(q);
    return whole >= 2 && Math.abs(q - whole) < 1e-9 ? `${n} ×${whole}` : n;
  });
}

// 글에 실을 것이 있는지 — 운동·식단 버튼을 켤 수 있는지와 같은 기준
export const hasExercises = (exercises) => mergeExercises(exercises).length > 0;
export const hasMeals = (meals) => list(meals).some((m) => clean(m.n));

export function dayCardText({ date, meals, exercises, withEx = true, withMeals = true }) {
  const lines = [cardDate(date)];
  if (withEx) {
    // 한 줄에 하나 — 쉼표로 이으면 톡방 말풍선 폭에서 "280kcal"만 다음 줄로 떨어진다
    mergeExercises(exercises).forEach((e, i) => {
      const where = partsText(e);
      const parts = [where ? `${e.n}(${where})` : e.n, kmText(e), Math.round(e.min) > 0 && `${fmt(e.min)}분`, Math.round(e.kcal) > 0 && `${fmt(e.kcal)}kcal`];
      lines.push((i === 0 ? "💪 " : "") + parts.filter(Boolean).join(" "));
      for (const l of e.lifts) lines.push(liftText(l));
    });
  }
  if (withMeals && hasMeals(meals)) {
    const named = list(meals).filter((m) => clean(m.n));
    TIME_PERIODS.map((p) => [p.name, named.filter((m) => periodOf(m.hour).key === p.key)])
      .filter(([, l]) => l.length)
      .forEach(([name, l], i) => lines.push(`${i === 0 ? "🍚 " : ""}${name} ${mergeFoods(l).join(", ")}`));
    // 합계는 홈과 같은 함수 — 이름이 빈 항목도 홈 합계에 들어 있으므로 여기서도 센다
    const t = aggregateDay({ meals: list(meals) });
    lines.push(`합계 ${fmt(t.k)}kcal, 단백질 ${fmt(t.p)}g`);
  }
  return lines.join("\n");
}

// 알림 띠 제목 — 가장 늦은 운동 하나. 워치가 넣은 것과 손으로 적은 것을 다르게 말한다. 운동이 없으면 null
export function exerciseBandTitle(exercises) {
  let last = null;
  for (const e of list(exercises)) {
    if (!clean(e.n)) continue;
    if (!last || num(e.hour) > num(last.hour) || (num(e.hour) === num(last.hour) && num(e.ts) >= num(last.ts))) last = e;
  }
  if (!last) return null;
  const min = Math.round(num(last.duration));
  const what = min > 0 ? [clean(last.n), kmText(last), `${min}분`].filter(Boolean).join(" ") : `${clean(last.n)} 기록`;
  return last.source === "watch" ? `${what}이 들어왔어요` : min > 0 ? `${what}을 기록했어요` : `${what}을 남겼어요`;
}

/* ── 재촉 문구 ── 친구 기록이나 숫자는 넣지 않는다 */
export const NUDGES = [
  "나 오늘 운동 끝! 너는 몇 분 움직였어?",
  "오늘 먹은 거 적었어? 한 줄만 적고 자자.",
  "10분만 걸을까? 나도 지금 나간다.",
];
export const NUDGE_MAX = 10;
export const NUDGE_LEN = 60;

// 60자는 글자 단위로 자른다(그림 글자가 반으로 잘리지 않게)
const cleanNudge = (v) => (typeof v === "string" ? [...v.replace(/\s+/g, " ").trim()].slice(0, NUDGE_LEN).join("").trim() : "");

// 저장된 내 문구 읽기 — 깨진 백업을 복원해도 화면이 멈추지 않게 글자가 아닌 값·빈칸·겹친 문구를 걸러 낸다
export function readNudges(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map(cleanNudge).filter(Boolean))].slice(0, NUDGE_MAX);
}

// 내 문구 더하기 — 못 넣으면 list 는 그대로, error 에 이유
export function addNudge(raw, draft) {
  const mine = readNudges(raw);
  const t = cleanNudge(draft);
  if (!t) return { list: mine, error: "문구를 적어 주세요" };
  if (mine.includes(t) || NUDGES.includes(t)) return { list: mine, error: "이미 있는 문구예요" };
  if (mine.length >= NUDGE_MAX) return { list: mine, error: `내 문구는 ${NUDGE_MAX}개까지 적을 수 있어요` };
  return { list: [...mine, t], error: "" };
}
