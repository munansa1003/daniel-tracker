// api/_lib/route-rules.js — 워치가 보낸 위치 점(HAE v2 route)을 저장할 짧은 길(route)과 구간 시간(splits)으로 바꾸는 규칙.
//
// 순수 모듈 — KV/네트워크 접근 없음. 60분 달리기의 점 3,600개를 원래 길에서 5m 안쪽으로 솎아 글자 수백 개로 줄인다.
// 쓸 수 없는 길이면 빈 객체를 돌려준다 — 운동 자체는 길이 없어도 그대로 받는다.
// 위치는 집을 드러낼 수 있다. 로그·응답·오류 문구에 좌표나 점을 쓰지 않는다.
import { splitKmOf, SPLIT_MIN, SPLIT_MAX } from "../../src/routeLine.js";

export const ROUTE_TYPES = ["러닝", "걷기", "하이킹", "사이클링"];   // 대표 이름(import-rules 의 classifyType 결과)
export const ROUTE_POINTS_MAX = 300;   // 저장하는 점 수의 끝
export const ROUTE_RAW_MAX = 6000;     // 이보다 많으면 건너뛰며 읽는다(3시간이면 2초에 한 점) — 이상한 길도 계산이 길어지지 않게
const TOLERANCE_M = 5;                 // 솎은 선이 원래 길에서 벗어나도 되는 거리
const ACCURACY_MAX_M = 50;             // 이보다 부정확한 점은 버린다
const SPAN_MIN_M = 50;                 // 길 전체가 이보다 좁으면 제자리로 본다(실내 운동에 점 몇 개가 섞인 경우)
const THIN_WORK_MAX = 4_000_000;       // 솎을 때 재는 거리의 끝(6,000점짜리 실제 같은 길은 70만 번 아래) — 넘으면 이상한 길로 보고 버린다
const STEP_M = 10;                     // 길이를 잴 때는 이만큼 움직인 점만 잇는다 — 점의 흔들림이 거리로 쌓이지 않게

const RAD = Math.PI / 180, EARTH_M = 6371008.8;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// 위치 점 읽기 — v2 는 latitude·longitude, v1 은 lat·lon. 못 쓰는 점은 버리고, 시각이 모두 있으면 시각 순서로 세운다
export function readPoints(route, toMs) {
  if (!Array.isArray(route)) return [];
  const skip = Math.max(1, Math.ceil(route.length / ROUTE_RAW_MAX));
  const out = [];
  for (let i = 0; i < route.length; i += skip) {
    const p = route[i];
    if (!p || typeof p !== "object") continue;
    const lat = num(p.latitude ?? p.lat), lng = num(p.longitude ?? p.lon), acc = num(p.horizontalAccuracy);
    if (lat === null || lng === null || Math.abs(lat) > 85 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    if (acc !== null && (acc < 0 || acc > ACCURACY_MAX_M)) continue;
    out.push({ lat, lng, t: toMs(p.timestamp) });
  }
  return out.every((p) => Number.isFinite(p.t)) ? out.sort((a, b) => a.t - b.t) : out;
}

// 위도·경도 → 첫 점을 원점으로 한 평면 m. 한 번의 운동 거리(수십 km)에서는 이 정도로 충분하다
function flatten(pts) {
  const k = Math.cos(pts[0].lat * RAD) * RAD * EARTH_M;
  return pts.map((p) => [(p.lng - pts[0].lng) * k, (p.lat - pts[0].lat) * RAD * EARTH_M]);
}

// 솎기(Douglas–Peucker) — 남긴 점을 이은 선이 원래 길에서 tol m 넘게 벗어나지 않게 한다. 되부르기 대신 목록으로 돈다.
// work.left 는 앞으로 더 재도 되는 횟수: 좌우로 크게 튀기만 하는 길은 점 수의 제곱으로 늘어 서버가 멈출 수 있어, 바닥나면 던진다
export function thin(xy, tol, work = { left: THIN_WORK_MAX }) {
  const keep = new Uint8Array(xy.length); keep[0] = keep[xy.length - 1] = 1;
  const jobs = [[0, xy.length - 1]];
  while (jobs.length) {
    const [a, b] = jobs.pop(), [ax, ay] = xy[a], dx = xy[b][0] - ax, dy = xy[b][1] - ay, len = dx * dx + dy * dy;
    if ((work.left -= b - a) < 0) throw new Error("route too complex");
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = xy[i][0] - ax, py = xy[i][1] - ay, s = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
      const d = Math.hypot(px - s * dx, py - s * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; jobs.push([a, at], [at, b]); }
  }
  return [...keep.keys()].filter((i) => keep[i]);
}

// 글자로 줄이기 — 구글이 공개한 방식(Encoded Polyline, 소수 다섯 자리 ≈ 1m). 푸는 쪽은 src/routeLine.js 의 decodeLine
export function encodeLine(points) {
  let la = 0, ln = 0, s = "";
  const put = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 32) { s += String.fromCharCode((32 | (n & 31)) + 63); n >>= 5; }
    s += String.fromCharCode(n + 63);
  };
  for (const p of points) { const a = Math.round(p.lat * 1e5), b = Math.round(p.lng * 1e5); put(a - la); put(b - ln); la = a; ln = b; }
  return s;
}

// 구간 시간(초) — GPS 로 잰 길이를 워치 거리(km)에 맞춰 늘이거나 줄이고, 1km(자전거 5km)를 지난 시각을 잰다.
// 틀린 숫자를 보여 주느니 안 보여 준다: 길이가 워치 거리와 15%, 시간이 워치 시간과 10% 넘게 다르면 버린다.
export function splitTimes(pts, xy, km, seconds, every) {
  if (!(km >= every) || !(seconds > 0) || pts.some((p) => !Number.isFinite(p.t))) return [];
  const clock = [0];   // 쉰 시간을 뺀 시계 — 워치를 멈추면 20초 넘게 점이 없고 거의 안 움직인다
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].t - pts[i - 1].t) / 1000, rest = dt > 20 && gap(xy[i - 1], xy[i]) < dt * 0.5;
    clock.push(clock[i - 1] + (rest ? 0 : dt));
  }
  if (Math.abs(clock[clock.length - 1] / seconds - 1) > 0.1) return [];
  const steps = [0];
  for (let i = 1; i < xy.length; i++) if (gap(xy[steps[steps.length - 1]], xy[i]) >= STEP_M) steps.push(i);
  let total = 0;
  for (let i = 1; i < steps.length; i++) total += gap(xy[steps[i - 1]], xy[steps[i]]);
  const scale = (km * 1000) / total;
  if (!(scale > 0.85 && scale < 1.15)) return [];
  const out = []; let dist = 0, last = 0;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1], b = steps[i], d = gap(xy[a], xy[b]) * scale;
    // 부동소수 오차로 마지막 구간이 빠지지 않게 1mm 를 봐준다
    for (let goal = (out.length + 1) * every * 1000; dist + d >= goal - 0.001; goal += every * 1000) {
      const at = clock[a] + (clock[b] - clock[a]) * Math.min(1, (goal - dist) / d);
      out.push(Math.round(at - last)); last = at;
    }
    dist += d;
  }
  return out.every((v) => v >= SPLIT_MIN && v <= SPLIT_MAX) ? out : [];
}

// 파일에 길 칸이 차 있었는지(쓸 수 있는지는 따로 본다). 길이 없는 운동은 빈 목록으로 오기도 한다
export const routeCame = (w) => (Array.isArray(w?.route) ? w.route.length > 0 : !!w?.route);

// 운동 한 건의 위치 점 → { route, splits } 가운데 쓸 수 있는 것만. 어떤 값이 와도 던지지 않는다 — 길 때문에 운동을 못 받는 일이 없게
export function routeFields(route, about) {
  try { return shorten(route, about); } catch { return {}; }
}
function shorten(route, { name, km, seconds, toMs }) {
  if (!ROUTE_TYPES.includes(name)) return {};
  const pts = readPoints(route, toMs);
  if (pts.length < 2) return {};
  const xy = flatten(pts);
  const span = (k) => { let lo = Infinity, hi = -Infinity; for (const p of xy) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return hi - lo; };
  if (Math.max(span(0), span(1)) < SPAN_MIN_M) return {};
  const work = { left: THIN_WORK_MAX };   // 다시 솎는 것까지 합친 몫
  let tol = TOLERANCE_M, idx = thin(xy, tol, work);
  while (idx.length > ROUTE_POINTS_MAX) { tol *= 1.5; idx = thin(xy, tol, work); }
  const splits = splitTimes(pts, xy, km, seconds, splitKmOf(name));
  return { route: encodeLine(idx.map((i) => pts[i])), ...(splits.length ? { splits } : {}) };
}
