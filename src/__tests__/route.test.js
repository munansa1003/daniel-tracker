import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
vi.mock("../../api/_lib/kv.js", () => {
  const strs = new Map(), hashes = new Map(), lists = new Map();
  let failRoute = false;
  async function kv(cmd, ...a) {
    const c = String(cmd).toUpperCase();
    if (failRoute && c === "HGETALL" && a[0].startsWith("import:route-inbox")) throw new Error("boom");
    if (c === "GET") return strs.has(a[0]) ? strs.get(a[0]) : null;
    if (c === "SET") { if (a.slice(2).includes("NX") && strs.has(a[0])) return null; strs.set(a[0], String(a[1])); return "OK"; }
    if (c === "HSET") { if (!hashes.has(a[0])) hashes.set(a[0], new Map()); hashes.get(a[0]).set(a[1], String(a[2])); return 1; }
    if (c === "HGETALL") return [...(hashes.get(a[0]) || new Map())].flat();
    if (c === "HDEL") { let n = 0; for (const f of a.slice(1)) if (hashes.get(a[0])?.delete(f)) n++; return n; }
    if (c === "LPUSH") { if (!lists.has(a[0])) lists.set(a[0], []); lists.get(a[0]).unshift(...a.slice(1)); return 1; }
    if (c === "LTRIM") return "OK";
    if (c === "LRANGE") return (lists.get(a[0]) || []).slice(0, 5);
    throw new Error("unsupported " + c);
  }
  return { kv, kvConfigured: () => true, __reset: () => { strs.clear(); hashes.clear(); lists.clear(); failRoute = false; }, __st: { strs, hashes, lists }, __fail: () => { failRoute = true; } };
});
vi.mock("../../api/_lib/verify-uid.js", () => ({ verifyUid: async () => true }));
import handler from "../../api/health-import.js";
import inbox from "../../api/import-inbox.js";
import { __reset, __st, __fail } from "../../api/_lib/kv.js";
import { encodeLine, routeFields } from "../../api/_lib/route-rules.js";
import { mergeImports, fillRoutes, applyExerciseEdit } from "../importMerge.js";
import { asManualCopy } from "../recordSafety.js";
import { decodeLine, kmMarks, fitLine } from "../routeLine.js";
import { buildAnalysisPackage } from "../analysisExport.js";
import { dayCardText, exerciseBandTitle } from "../dayCard.js";

const UID = "uid-1";
const makeRes = () => { const r = { statusCode: 0, status(c) { r.statusCode = c; return r; }, setHeader() { return r; }, end() { return r; }, json(o) { r.body = o; return r; } }; return r; };
const send = async (workouts) => { const r = makeRes(); await handler({ method: "POST", headers: { "x-import-token": "t" }, body: { data: { workouts } } }, r); return r; };
const pull = async () => { const r = makeRes(); await inbox({ method: "POST", headers: { origin: "http://localhost:5173" }, body: { uid: UID, idToken: "x", action: "pull" } }, r); return r.body; };
const ack = async (b) => { const r = makeRes(); await inbox({ method: "POST", headers: { origin: "http://localhost:5173" }, body: { uid: UID, idToken: "x", action: "ack", ...b } }, r); return r.body; };
// 지어낸 길: 바다 한가운데에서 북쪽으로 곧게 3km, 1km 6분
const p2 = (n) => String(n).padStart(2, "0");
const at = (s) => `2026-12-24 06:${p2(Math.floor(s / 60))}:${p2(s % 60)} +0900`;
const line = (n = 1081) => Array.from({ length: n }, (_, i) => ({ latitude: 36 + (i * 3000 / (n - 1)) / 111195, longitude: 125 + Math.sin(i / 40) * 0.0004, horizontalAccuracy: 5, timestamp: at(i) }));
const run = (over = {}) => ({ name: "야외 달리기", start: at(0), end: at(1080), duration: 1080, activeEnergyBurned: { qty: 200, units: "kcal" }, distance: { qty: 3.05, units: "km" }, ...over });
const sync = (days, data) => { const a = mergeImports(days, data.entries, { weight: 75, todayStr: "2026-12-24", mode: "cut" }); const b = { ...days, ...a.updatedDays }; for (const d of Object.keys(b)) b[d] = fillRoutes(b[d], data.routes.filter((r) => r.date === d)) || b[d]; return { days: b, keys: a.ackKeys, routeKeys: data.routes.map((r) => r.importKey) }; };

beforeEach(() => { __reset(); vi.stubEnv("IMPORT_TOKEN", "t"); vi.stubEnv("IMPORT_UID", UID); vi.stubEnv("IMPORT_CUTOVER_DATE", "2026-08-01"); });
afterEach(() => vi.unstubAllEnvs());

describe("길", () => {
  it("길이 온 러닝: 짧은 글자와 1km마다 걸린 시간, 수신 기록 길1", async () => {
    await send([run({ route: line() })]);
    const d = await pull(); const e = d.entries[0];
    expect(e.route.length).toBeLessThan(200); expect(e.splits.length).toBe(3);
    e.splits.forEach((s) => expect(Math.abs(s - 354)).toBeLessThan(8));
    expect(d.log[0].route).toBe(1); expect(d.routes).toEqual([]);
    const s = sync({}, d); const ex = s.days["2026-12-24"].exercises[0];
    expect(decodeLine(ex.route).length).toBeGreaterThan(1); expect(ex.splits).toEqual(e.splits);
  });
  it("늦게 온 길: 운동 직후에는 길이 없고 저녁 백업에 있으면 길만 채운다. 한 번만", async () => {
    await send([run()]);
    let d = await pull(); expect(d.log[0].route).toBe(0);
    let s = sync({}, d); await ack({ keys: s.keys });
    // 그 사이 분과 메모를 고쳤다
    const day = s.days["2026-12-24"];
    s.days["2026-12-24"] = { ...day, exercises: [applyExerciseEdit(day.exercises[0], { duration: 20, hour: 6, memo: "강가" }, 75)] };
    const before = s.days["2026-12-24"].exercises[0];
    const r = await send([run({ route: line() })]);
    expect(r.body.ignored).toBe(1); expect(r.body.accepted).toBe(0);
    d = await pull(); expect(d.entries).toEqual([]); expect(d.routes.length).toBe(1); expect(d.log[0].route).toBe(1);
    s = sync(s.days, d);
    const { route, splits, ...rest } = s.days["2026-12-24"].exercises[0];
    expect(rest).toEqual(before); expect(decodeLine(route).length).toBeGreaterThan(1); expect(splits.length).toBe(3);
    expect(await ack({ routeKeys: s.routeKeys })).toMatchObject({ ok: true, routeRemoved: 1 });
    await send([run({ route: line() })]);
    expect((await pull()).routes).toEqual([]);
  });
  it("앱이 아직 안 가져간 운동에 길이 늦게 와도 한 번에 합쳐진다", async () => {
    await send([run()]); await send([run({ route: line() })]);
    const d = await pull(); expect(d.entries.length).toBe(1); expect(d.routes.length).toBe(1);
    const s = sync({}, d); expect(s.days["2026-12-24"].exercises.length).toBe(1);
    expect(s.days["2026-12-24"].exercises[0].route).toBeTruthy();
  });
  it("지운 운동은 되살리지 않고, 복사본(손 입력)에도 붙지 않는다", async () => {
    await send([run()]); let s = sync({}, await pull());
    const copy = { ...asManualCopy(s.days["2026-12-24"].exercises[0]), ts: 1 };
    await send([run({ route: line() })]);
    const d = await pull();
    const s2 = sync({ "2026-12-24": { meals: [], exercises: [copy] } }, { entries: [], routes: d.routes });
    expect(s2.days["2026-12-24"].exercises).toEqual([copy]); expect(s2.routeKeys.length).toBe(1);
  });
  it("처음부터 길이 온 운동은 다시 와도 늦은 길 칸에 넣지 않는다", async () => {
    await send([run({ route: line() })]); await send([run({ route: line() })]);
    expect((await pull()).routes).toEqual([]);
  });
  it("3a 앞에 받은 운동(옛 도장)도 길이 오면 채운다", async () => {
    const k = `import:seen:${UID}:러닝|${Date.parse("2026-12-24T06:00:00+09:00")}|${Date.parse("2026-12-24T06:18:00+09:00")}`;
    __st.strs.set(k, "2026-12-24T00:00:00.000Z");
    await send([run({ route: line() })]);
    expect((await pull()).routes.length).toBe(1);
  });
  it("못 쓰는 길: 운동은 그대로 들어온다", async () => {
    const bad = [[], [{}], null, "x", { a: 1 }, Array(5).fill({ latitude: 36, longitude: 125, timestamp: at(0) }), line().map((p) => ({ ...p, horizontalAccuracy: 200 })), line().map((p) => ({ ...p, latitude: "36" })), line().map(() => ({ latitude: 0, longitude: 0 }))];
    for (const route of bad) { __reset(); const r = await send([run({ route })]); expect(r.body.accepted).toBe(1); const e = (await pull()).entries[0]; expect("route" in e).toBe(false); expect("splits" in e).toBe(false); expect(e.km).toBe(3.05); }
  });
  it("수신 기록은 \"안 왔다\"와 \"못 읽었다\"를 가른다. 기록과 화면 로그에 위치가 없다", async () => {
    const seen = [];
    for (const k of ["log", "warn", "error"]) vi.spyOn(console, k).mockImplementation((...a) => { seen.push(a.join(" ")); });
    const count = async (w) => { __reset(); await send([w]); const { route, routeBad } = (await pull()).log[0]; return [route, routeBad]; };
    expect(await count(run())).toEqual([0, undefined]);
    expect(await count(run({ route: [] }))).toEqual([0, undefined]);
    expect(await count(run({ route: line() }))).toEqual([1, undefined]);
    expect(await count(run({ route: { points: line() } }))).toEqual([0, 1]);           // 모양이 다른 길
    expect(await count(run({ route: line().map((p) => ({ ...p, horizontalAccuracy: 200 })) }))).toEqual([0, 1]);
    expect(await count(run({ name: "축구", route: line() }))).toEqual([0, undefined]); // 일부러 안 남기는 운동은 세지 않는다
    await send([run({ route: line() })]);
    expect(JSON.stringify([...__st.lists.values()])).not.toMatch(/latitude|36\.0|125\.0/);
    expect(seen.join("\n")).not.toMatch(/latitude|36\.0|125\.0/);
    vi.restoreAllMocks();
  });
  it("축구·수영·근력은 길을 남기지 않는다. 시각이 없으면 길만 남는다", async () => {
    for (const name of ["축구", "야외 수영", "기능적 근력 훈련"]) { __reset(); await send([run({ name, route: line() })]); expect("route" in (await pull()).entries[0]).toBe(false); }
    __reset(); await send([run({ route: line().map(({ timestamp, ...p }) => p) })]);
    const e = (await pull()).entries[0]; expect(e.route).toBeTruthy(); expect("splits" in e).toBe(false);
  });
  it("늦은 길 칸을 못 읽어도 운동은 받는다", async () => {
    await send([run()]); __fail(); const d = await pull(); expect(d.entries.length).toBe(1); expect(d.routes).toEqual([]);
  });
  it("톡방 글과 AI 글은 길이 있어도 한 글자도 안 바뀐다", async () => {
    await send([run({ route: line() })]);
    const ex = sync({}, await pull()).days["2026-12-24"].exercises[0], { route, splits, ...plain } = ex;
    expect(route && splits).toBeTruthy();
    const ai = (x, detail) => buildAnalysisPackage({ allDays: { "2026-12-24": { meals: [], exercises: [x], mode: "cut" } }, bodyLog: [], healthEvents: [], goals: {}, targets: {}, profile: {} }, { start: "2026-12-01", end: "2026-12-24" }, "2026-12-24", { detail });
    for (const detail of [false, true]) { const t = ai(ex, detail); expect(t).toContain("러닝"); expect(t).toBe(ai(plain, detail)); expect(t).not.toContain(route); }
    const talk = (x) => dayCardText({ date: "2026-12-24", meals: [], exercises: [x] });
    expect(talk(ex)).toContain("러닝"); expect(talk(ex)).toBe(talk(plain)); expect(exerciseBandTitle([ex])).toBe(exerciseBandTitle([plain]));
  });
});

// 설계 문서 "이런 때는 이렇게" 표에서 길에 관한 줄마다 하나씩(위에서 이미 보는 줄은 빼고), 그리고 숫자가 맞는지
describe("이런 때는 이렇게", () => {
  const entry = async (over) => { __reset(); const r = await send([run(over)]); expect(r.body.accepted).toBe(1); return (await pull()).entries[0]; };
  const north = (lat) => (lat - 36) * 111195;   // 지어낸 길은 북쪽으로만 간다

  it("실내 운동: 제자리에서 흔들린 점 몇 개는 길로 치지 않는다", async () => {
    const e = await entry({ name: "실내 달리기", route: line().map((p, i) => ({ ...p, latitude: 36 + (i % 5) * 5e-5, longitude: 125 + (i % 7) * 5e-5 })) });
    expect("route" in e).toBe(false); expect(e.km).toBe(3.05);
  });
  it("위치가 크게 튄 곳: 오차가 50m를 넘는 점만 버리고 나머지로 그린다", async () => {
    const e = await entry({ route: line().map((p, i) => (i % 100 === 50 ? { ...p, latitude: 37, horizontalAccuracy: 51 } : p)) });
    expect(Math.max(...decodeLine(e.route).map((p) => p[0]))).toBeLessThan(36.03); expect(e.splits).toHaveLength(3);
  });
  it("1km마다 걸린 시간: 워치 거리와 15%, 워치 시간과 10% 넘게 다르면 기둥을 빼고 길만 남긴다", async () => {
    for (const over of [{ distance: { qty: 3.6, units: "km" } }, { distance: { qty: 2.5, units: "km" } }, { duration: 940 }, { distance: undefined }]) {
      const e = await entry({ route: line(), ...over });
      expect(e.route).toBeTruthy(); expect("splits" in e).toBe(false);
    }
  });
  it("워치를 멈춘 시간은 1km 시간에서 뺀다", async () => {
    // 1.5km 에서 10분 쉬었다: 점이 그동안 없다. 워치가 센 시간(duration)은 그대로 18분
    const e = await entry({ end: at(1680), route: line().map((p, i) => (i < 540 ? p : { ...p, timestamp: at(i + 600) })) });
    expect(e.splits).toHaveLength(3); e.splits.forEach((v) => expect(Math.abs(v - 354)).toBeLessThan(8));
  });
  it("사이클링은 5km마다 잰다", async () => {
    // 12km 를 18분에: 5km 마다 약 7분 30초
    const e = await entry({ name: "야외 사이클링", distance: { qty: 12, units: "km" }, route: line().map((p) => ({ ...p, latitude: 36 + (p.latitude - 36) * 4 })) });
    expect(e.splits).toHaveLength(2); e.splits.forEach((v) => expect(Math.abs(v - 450)).toBeLessThan(10));
  });
  it("점이 뒤섞여 와도 시각 순서로 세우고, 옛 형식(lat·lon)도 읽는다", async () => {
    const want = await entry({ route: line() });
    expect((await entry({ route: line().reverse() })).route).toBe(want.route);
    expect((await entry({ route: line().map(({ latitude, longitude, timestamp }) => ({ lat: latitude, lon: longitude, timestamp })) })).route).toBe(want.route);
  });
  it("줄인 선은 원래 길에서 5m 안쪽이고, 아주 구불구불해도 점은 300개까지", async () => {
    const pts = decodeLine((await entry({ route: line() })).route), k = Math.cos(36 * Math.PI / 180) * 111195;
    const xy = pts.map(([la, ln]) => [(ln - 125) * k, north(la)]);
    for (const p of line()) {
      const x = (p.longitude - 125) * k, y = north(p.latitude);
      const d = Math.min(...xy.slice(1).map((b, i) => { const a = xy[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }));
      expect(d).toBeLessThan(6);   // 5m + 소수 다섯 자리로 적을 때의 반올림(1m 안쪽)
    }
    const wavy = await entry({ route: line().map((p, i) => ({ ...p, longitude: 125 + (i % 4 < 2 ? 0 : 0.0005) })) });
    const n = decodeLine(wavy.route).length; expect(n).toBeGreaterThan(1); expect(n).toBeLessThanOrEqual(300);
  });
  it("좌우로 크게 튀기만 하는 이상한 길도 서버를 붙잡지 않는다", () => {
    const wild = Array.from({ length: 6000 }, (_, i) => ({ latitude: i % 2 ? 80 : -80, longitude: i / 20 - 150, timestamp: i }));
    const t = performance.now();
    expect(routeFields(wild, { name: "러닝", km: 3, seconds: 1080, toMs: (v) => v * 1000 })).toEqual({});
    expect(performance.now() - t).toBeLessThan(5000);   // 끝을 두기 전에는 20초 걸렸다
  });
  it("워치 운동을 다른 날로 복사하면 길과 1km 시간은 따라가지 않는다", async () => {
    const ex = sync({}, { entries: [await entry({ route: line() })], routes: [] }).days["2026-12-24"].exercises[0];
    expect(ex.route && ex.splits).toBeTruthy();
    const copy = asManualCopy(ex); expect("route" in copy).toBe(false); expect("splits" in copy).toBe(false); expect(copy.n).toBe("러닝");
  });
  it("이미 길이 있는 운동의 길은 바꾸지 않는다", async () => {
    const day = { meals: [], exercises: [{ n: "러닝", ts: 1, source: "watch", importKey: "k", route: "??_ibE_seK" }] };
    const other = (await entry({ route: line() })).route;
    expect(fillRoutes(day, [{ importKey: "k", date: "2026-12-24", route: other }])).toBeUndefined();
  });
  it("기록에 undefined 가 없다(Firestore 가 저장을 거절한다)", async () => {
    for (const over of [{}, { route: line() }, { route: line().map(({ timestamp, ...p }) => p) }]) {
      const ex = sync({}, { entries: [await entry(over)], routes: [] }).days["2026-12-24"].exercises[0];
      expect(Object.values(ex)).not.toContain(undefined);
    }
  });
  it("응답과 오류 글에도 위치가 없다", async () => {
    const secret = /latitude|36\.0|125\.0/, r = await send([run({ route: line() })]);
    expect(JSON.stringify(r.body)).not.toMatch(secret); expect(JSON.stringify(r.body)).not.toContain((await pull()).entries[0].route);
    expect(Object.keys(r.body).sort()).toEqual(["accepted", "filtered", "ignored", "message", "rejected"]);
    const bad = makeRes(); await handler({ method: "POST", headers: { "x-import-token": "t" }, body: { source: "hae", sentAt: "x", workouts: [{ route: line() }] } }, bad);
    expect(bad.statusCode).toBe(400); expect(JSON.stringify(bad.body)).not.toMatch(secret);
  });
  it("길을 앱이 가져가면 서버 사서함에 남지 않는다", async () => {
    await send([run()]); await send([run({ route: line() })]);
    const s = sync({}, await pull()); await ack({ keys: s.keys, routeKeys: s.routeKeys });
    expect(JSON.stringify([...__st.hashes].map(([k, v]) => [k, [...v]]))).not.toMatch(/"route/);
    const d = await pull(); expect(d.entries).toEqual([]); expect(d.routes).toEqual([]);
  });
});

describe("길 그리기", () => {
  it("적은 글자를 풀면 같은 자리다(소수 다섯 자리). 구글 문서의 예와 같은 글자", () => {
    const pts = [[36, 125], [36.01234, 124.98765], [-0.00001, -179.98321]];
    expect(decodeLine(encodeLine(pts.map(([lat, lng]) => ({ lat, lng }))))).toEqual(pts);
    expect(encodeLine([{ lat: 0, lng: -179.9832104 }])).toBe("?`~oia@");
  });
  it("깨진 글자는 빈 목록", () => {
    for (const s of [undefined, null, 3, "", "?", "??", "가나다", "_", "~~~~~~~~~~~~", "?".repeat(9000)]) expect(decodeLine(s)).toEqual([]);
  });
  it("북쪽이 위, 비율 유지, 칸 밖으로 나가지 않는다", () => {
    const f = fitLine([[36, 125], [36.02, 125], [36.02, 125.001]], 132, 104, 9);
    expect(f.start[1]).toBeGreaterThan(f.end[1]); expect(f.end[0]).toBeGreaterThan(f.start[0]);
    for (const [x, y] of [f.start, f.end, f.at(0.5)]) { expect(x).toBeGreaterThanOrEqual(9); expect(x).toBeLessThanOrEqual(123); expect(y).toBeGreaterThanOrEqual(8.9); expect(y).toBeLessThanOrEqual(95.1); }
  });
  it("거리 표시는 여섯 개까지", () => {
    expect(kmMarks(5.12, 1).map((m) => m.label)).toEqual([1, 2, 3, 4, 5]);
    expect(kmMarks(42.2, 1).map((m) => m.label)).toEqual([10, 20, 30, 40]);
    expect(kmMarks(123.4, 5).map((m) => m.label)).toEqual([25, 50, 75, 100]);
    for (const km of [undefined, NaN, 0.5, 1]) expect(kmMarks(km, 1)).toEqual([]);
  });
});
