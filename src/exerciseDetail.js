// 워치가 잰 값(거리 km · 1km에 걸린 초 pace · 평균 심박 hr)과 손으로 적는 근력 부위·대표 종목(parts·lifts)을
// 화면·톡방 글자로 바꾸는 순수 함수.
// 모두 없어도 되는 칸이다 — 옛 기록과 손 입력에는 없다. 없거나 이상하면 빈 글자(0km 라고 쓰지 않는다).
// 계산(kcal·목표·통계)에는 쓰지 않는다. analysisExport.js 를 가져오지 않는다(그쪽이 이 파일을 쓴다 — 서로 물리지 않게).

const ok = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const mmss = (sec) => { const s = Math.round(sec); return [Math.floor(s / 60), String(s % 60).padStart(2, "0")]; };

// 1km 이상은 소수 한 자리, 그 아래는 두 자리
export const kmShort = (km) => `${km.toFixed(km < 1 ? 2 : 1)}km`;

// 거리 글자. 위 한도(1000)는 톡방 글에서 하루치를 더한 값까지 받으려고 한 건 한도(300)보다 넉넉하다.
export function kmText(ex) {
  if (!ex || !ok(ex.km, 0.01, 1000)) return "";
  return ex.n === "수영" ? `${Math.round(ex.km * 1000).toLocaleString("ko-KR")}m` : kmShort(ex.km);
}

/* 빠르기 — 뛰기·걷기는 1km에 몇 분, 자전거는 시속, 수영은 100m에 몇 분. 축구처럼 빠르기가 뜻이 없는 운동은 null.
   v = 화면에 크게 쓰는 값, unit = 그 뒤에 붙는 단위, label = 창에서 값 아래 이름, short = AI 공유 글에 쓰는 짧은 꼴 */
export function paceParts(ex) {
  if (!ex || !ok(ex.pace, 60, 3600)) return null;
  const at = (sec, unit, label) => { const [m, s] = mmss(sec); return { v: `${m}분 ${s}초`, unit, label, short: `${m}:${s}${unit}` }; };
  if (["러닝", "걷기", "하이킹"].includes(ex.n)) return at(ex.pace, "/km", "1km 페이스");
  if (ex.n === "수영") return at(ex.pace / 10, "/100m", "100m 페이스");
  if (ex.n === "사이클링") { const v = `${(3600 / ex.pace).toFixed(1)}km/h`; return { v, unit: "", label: "평균 속도", short: v }; }
  return null;
}
export const paceText = (ex) => { const p = paceParts(ex); return p ? p.v + p.unit : ""; };
export const hrText = (ex) => (ex && ok(ex.hr, 30, 250) ? String(Math.round(ex.hr)) : "");

/* ── 근력: 부위 여러 개(parts)와 대표 종목 하나(lifts) ── 손으로 적는 값(2026-12-24).
   parts: ["가슴", "팔"] · lifts: [{ n, kg, reps, sets }] — 맨몸이면 kg 가 없다. 비면 칸 자체가 없다. */
export const PARTS = ["가슴", "등", "어깨", "팔", "하체", "코어"];
// 부위마다 먼저 보여 줄 종목 — 여기 없는 이름은 직접 적고, 한 번 적은 이름은 지난 기록에서 다시 나온다
const PART_LIFTS = {
  가슴: ["벤치프레스", "덤벨 프레스", "팔굽혀펴기"],
  등: ["바벨로우", "투암 덤벨 로우", "랫풀다운"],
  어깨: ["숄더프레스", "덤벨 리어델트 로우"],
  팔: ["덤벨 컬", "케이블 푸시다운"],
  하체: ["스쿼트", "루마니안 데드리프트", "런지"],
  코어: ["행잉 레그 레이즈", "플랭크"],
};
const LIFT_CHIPS = 7;
export const LIFT_NAME_LEN = 20;
// 범위와 처음 채울 값 — 창의 − + 단추, 저장, 읽기가 같이 쓴다
export const LIFT_FIELDS = {
  kg: { min: 0.1, max: 500, step: 2.5, start: "" },
  reps: { min: 1, max: 100, step: 1, start: "10" },
  sets: { min: 1, max: 20, step: 1, start: "3" },
};

const arr = (v) => (Array.isArray(v) ? v : []);
const inField = (k, v) => ok(v, LIFT_FIELDS[k].min, LIFT_FIELDS[k].max);
// 20자는 글자 단위로 자른다(그림 글자가 반으로 잘리지 않게)
const cleanName = (v) => (typeof v === "string" ? [...v.replace(/\s+/g, " ").trim()].slice(0, LIFT_NAME_LEN).join("").trim() : "");

// 읽기 — 저장된 값이 깨져 있어도(글자로 저장된 부위, 숫자가 아닌 무게) 화면이 멈추지 않게 거른다. 무게만 이상하면 무게만 뺀다
export const readParts = (ex) => PARTS.filter((p) => arr(ex?.parts).includes(p));
export const readLifts = (ex) => arr(ex?.lifts)
  .filter((l) => l && cleanName(l.n) && inField("reps", l.reps) && inField("sets", l.sets))
  .map((l) => ({ n: cleanName(l.n), ...(inField("kg", l.kg) ? { kg: l.kg } : {}), reps: l.reps, sets: l.sets }));

// 부위 이름들 — 여섯 곳 모두면 "전신" 하나
export const partNames = (ex) => { const p = readParts(ex); return p.length === PARTS.length ? ["전신"] : p; };
export const partsText = (ex, sep = ", ") => partNames(ex).join(sep);
export const liftNums = (l, sep = " × ") => [l.kg && `${Math.round(l.kg * 10) / 10}kg`, `${l.reps}회`, `${l.sets}세트`].filter(Boolean).join(sep);
export const liftText = (l, sep) => `${l.n} ${liftNums(l, sep)}`;

// 부위를 물을 기록인지 — 워치가 보내는 "근력 운동" 한 덩어리뿐. 벤치프레스처럼 이름이 있는 손 입력은 묻지 않는다
export const asksPart = (ex) => ex?.n === "근력 운동" && !readParts(ex).length && !readLifts(ex).length;

/* 창에 적힌 글자 → 저장할 숫자. 범위 밖이면 끝값으로 맞추고, 읽을 수 없으면 null */
export function fieldNumber(k, text) {
  const { min, max } = LIFT_FIELDS[k];
  const v = Math.round(parseFloat(text) * (k === "kg" ? 10 : 1)) / (k === "kg" ? 10 : 1);
  if (!Number.isFinite(v) || (k === "kg" && v < min)) return null;   // 무게 0 = 맨몸
  return Math.min(max, Math.max(min, v));
}
// 창에 적던 종목 { n, kg, reps, sets }(모두 글자) → lifts 칸. 이름이 없으면 빈 목록, 횟수·세트가 비면 처음 값
export function buildLifts(draft) {
  const n = cleanName(draft?.n);
  if (!n) return [];
  const kg = fieldNumber("kg", draft.kg);
  const count = (k) => fieldNumber(k, draft[k]) ?? Number(LIFT_FIELDS[k].start);
  return [{ n, ...(kg ? { kg } : {}), reps: count("reps"), sets: count("sets") }];
}
export const liftDraft = (n, l) => ({ n, kg: l?.kg ? String(l.kg) : "", reps: String(l?.reps ?? LIFT_FIELDS.reps.start), sets: String(l?.sets ?? LIFT_FIELDS.sets.start) });

const daysBefore = (ds, k) => { const d = new Date(ds + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };

// 부위마다 며칠 전에 했는지 — 보고 있는 날의 전날부터 60일. 그 안에 없으면 빠진다
export function partsRest(allDays, date) {
  const out = {};
  for (let k = 1; k <= 60; k++) {
    for (const e of arr(allDays?.[daysBefore(date, k)]?.exercises)) for (const p of readParts(e)) out[p] ??= k;
  }
  return out;
}
export const restText = (days) => (!days ? "기록 없음" : days === 1 ? "어제" : `${days}일 전`);

// 지난번에 적은 종목들 — 보고 있는 날보다 앞선 기록만, 최근 것 먼저, 같은 이름은 한 번만
export function recentLifts(allDays, date) {
  const by = new Map();
  for (const ds of Object.keys(allDays || {}).filter((d) => d < date).sort().reverse()) {
    for (const e of [...arr(allDays[ds]?.exercises)].reverse()) {
      for (const l of readLifts(e)) if (!by.has(l.n)) by.set(l.n, { ...l, date: ds, parts: readParts(e) });
    }
  }
  return [...by.values()];
}

/* 고른 부위에 보여 줄 종목 이름 — 전에 적은 것 먼저, 모두 일곱 개까지.
   목록에 없는 이름(직접 적은 것)은 그때 고른 부위에 붙는다. 부위가 많아 기본 종목이 넘치면 부위마다 고르게 남긴다.
   이미 고른 종목(picked)은 부위를 바꿔도 보이게 둔다 — 안 보이면 풀 수가 없다 */
export function liftChoices(parts, recent, picked) {
  const known = Object.values(PART_LIFTS).flat();
  const used = recent.filter((l) => parts.some((p) => PART_LIFTS[p].includes(l.n) || (l.parts.includes(p) && !known.includes(l.n)))).map((l) => l.n).slice(0, LIFT_CHIPS);
  const rest = parts.flatMap((p) => PART_LIFTS[p].filter((n) => !used.includes(n)).map((n, i) => ({ n, i })));
  const keep = [...rest].sort((a, b) => a.i - b.i).slice(0, LIFT_CHIPS - used.length);
  const names = [...used, ...rest.filter((r) => keep.includes(r)).map((r) => r.n)];
  return !picked || names.includes(picked) ? names : [picked, ...names].slice(0, LIFT_CHIPS);
}
