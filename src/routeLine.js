// 저장된 길(route 글자)을 화면에 그릴 모양으로 바꾸는 순수 함수. 저장된 값이 깨져 있어도 화면이 멈추지 않게 빈 목록을 돌려준다.
// 길은 나만 본다 — 톡방 글·AI 공유 글·복사본에는 넣지 않는다.
const ROUTE_CHARS = 8000, POINTS = 1000;

// 구간 시간을 재는 간격(km) — 서버(api/_lib/route-rules.js)와 화면이 같이 쓴다
export const splitKmOf = (name) => (name === "사이클링" ? 5 : 1);

// 글자 → [[위도, 경도], …]. 읽을 수 없으면 빈 목록
export function decodeLine(s) {
  if (typeof s !== "string" || !s || s.length > ROUTE_CHARS || /[^?-~]/.test(s)) return [];
  const out = []; let i = 0, la = 0, ln = 0;
  const take = () => { let n = 0, shift = 0, c; do { if (i >= s.length || shift > 30) return NaN; c = s.charCodeAt(i++) - 63; n |= (c & 31) << shift; shift += 5; } while (c >= 32); return n & 1 ? ~(n >> 1) : n >> 1; };
  while (i < s.length) {
    la += take(); ln += take();
    if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85e5 || Math.abs(ln) > 180e5 || out.length >= POINTS) return [];
    out.push([la / 1e5, ln / 1e5]);
  }
  return out.length > 1 ? out : [];
}
export const hasRoute = (ex) => decodeLine(ex?.route).length > 1;

// 구간 시간(초)의 범위 — 하나라도 벗어나면 그래프 전체를 안 그린다
export const SPLIT_MIN = 30, SPLIT_MAX = 7200;
export const readSplits = (ex) => (Array.isArray(ex?.splits) && ex.splits.every((v) => typeof v === "number" && v >= SPLIT_MIN && v <= SPLIT_MAX) ? ex.splits : []);

/* 길 위에 찍을 거리 표시 — 여섯 개를 넘지 않게 1·2·5·10배 간격으로 고른다. f = 길 전체에서의 비율, label = km */
export function kmMarks(km, every) {
  if (!(km > every)) return [];
  const step = [1, 2, 5, 10, 20, 50].map((m) => m * every).find((s) => km / s <= 6) || km;
  return Array.from({ length: Math.floor(km / step) }, (_, i) => (i + 1) * step).map((v) => ({ f: v / km, label: v }));
}

const r1 = (v) => Math.round(v * 10) / 10;
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// 선(xy)을 따라 비율 f 만큼 간 자리를, 짝이 되는 목록(out)의 값으로 돌려준다
function along(xy, out, f) {
  let left = Math.min(1, Math.max(0, f)) * xy.reduce((m, p, i) => m + (i ? len(xy[i - 1], p) : 0), 0);
  for (let i = 1; i < xy.length; i++) {
    const d = len(xy[i - 1], xy[i]), [a, b] = [out[i - 1], out[i]];
    if (left <= d) return d ? [a[0] + (b[0] - a[0]) * (left / d), a[1] + (b[1] - a[1]) * (left / d)] : b;
    left -= d;
  }
  return out[out.length - 1];
}
const flat = (points) => { const k = Math.cos((points[0][0] * Math.PI) / 180); return points.map((p) => [p[1] * k, -p[0]]); };

// 길을 따라 비율 f 만큼 간 곳의 [위도, 경도] — 지도 위 거리 표시 자리. 길 그림의 at 과 같은 곳이다
export const pointAt = (points, f) => along(flat(points), points, f);
// 카카오맵은 한국만 제대로 나온다 — 첫 점이 한국 둘레일 때만 지도를 부른다
export const inKorea = (points) => { const [la, ln] = points[0] || []; return la >= 33 && la <= 39 && ln >= 124 && ln <= 132; };

/* 길을 w×h 칸 안에 맞춘다(비율 유지, 북쪽이 위).
   d = SVG 선, start·end = 처음과 끝 자리, at(비율) = 길을 따라 그만큼 간 자리 */
export function fitLine(points, w, h, pad = 8) {
  if (points.length < 2) return null;
  const line = flat(points), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((w - pad * 2) / (x1 - x0 || 1e-9), (h - pad * 2) / (y1 - y0 || 1e-9));
  const xy = xs.map((x, i) => [w / 2 + (x - (x0 + x1) / 2) * s, h / 2 + (ys[i] - (y0 + y1) / 2) * s]);
  const at = (f) => along(xy, xy, f);
  return { d: "M" + xy.map((p) => `${r1(p[0])} ${r1(p[1])}`).join("L"), start: xy[0], end: xy[xy.length - 1], at };
}
