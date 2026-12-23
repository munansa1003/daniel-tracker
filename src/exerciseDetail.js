// 워치가 잰 값(거리 km · 1km에 걸린 초 pace · 평균 심박 hr)을 화면·톡방 글자로 바꾸는 순수 함수.
// 셋 다 없어도 되는 칸이다 — 옛 기록과 손 입력에는 없다. 없거나 이상하면 빈 글자(0km 라고 쓰지 않는다).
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
