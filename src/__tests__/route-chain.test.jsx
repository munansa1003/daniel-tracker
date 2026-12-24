// @vitest-environment happy-dom
// 길의 전 구간 — 단축어가 보낸 파일 → 받는 곳(health-import) → 사서함(import-inbox) → 앱 저장과 화면. 서버 코드는 진짜를 쓰고 KV 만 가짜다.
// 길은 모두 지어낸 것(바다 한가운데).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const T = "2026-12-24";
const h = vi.hoisted(() => ({ stored: new Map(), server: null, sent: [], kv: new Map(), lists: new Map() }));
vi.mock("../../api/_lib/kv.js", () => ({
  kvConfigured: () => true,
  kv: async (cmd, key, ...a) => {
    const hash = () => { if (!h.kv.has(key)) h.kv.set(key, new Map()); return h.kv.get(key); };
    if (cmd === "GET") return h.kv.get(key) ?? null;
    if (cmd === "SET") { if (a.includes("NX") && h.kv.has(key)) return null; h.kv.set(key, String(a[0])); return "OK"; }
    if (cmd === "HSET") { hash().set(a[0], a[1]); return 1; }
    if (cmd === "HGETALL") return [...hash()].flat();
    if (cmd === "HDEL") return a.filter((f) => hash().delete(f)).length;
    if (cmd === "LPUSH") { h.lists.set(key, [...a, ...(h.lists.get(key) || [])]); return 1; }
    if (cmd === "LRANGE") return (h.lists.get(key) || []).slice(0, 5);
    if (cmd === "LTRIM") return "OK";
    throw new Error("unsupported " + cmd);
  },
}));
vi.mock("../../api/_lib/verify-uid.js", () => ({ verifyUid: async () => true }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../hooks/useOrientation.js", () => ({ useOrientation: () => false }));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => Object.fromEntries(h.stored),
    getAllData: async () => Object.fromEntries(h.stored),
    get: async (k) => (h.server || h.stored).get(k) ?? null,   // server = 다른 기기가 이미 올린 기록(없으면 이 기기와 같다)
    set: async (k, v) => { h.stored.set(k, v); },
    isDurable: () => true,
    changeOnServer: async (k, change) => { const s = h.server || h.stored; if (!s.has(k)) return null; const v = change(s.get(k)) ?? s.get(k); s.set(k, v); h.stored.set(k, v); return v; },
    flushPendingSync: async () => 0,
  },
  getCurrentUserId: () => "uid-1", setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }), joinWithInvite: async () => ({ ok: true }), getMigratedMark: () => null,
  getSharedFoods: async () => [], addSharedFood: async () => [], getSharedExercises: async () => [], addSharedExercise: async () => [],
}));

import App from "../App.jsx";
import receive from "../../api/health-import.js";
import inbox from "../../api/import-inbox.js";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const p2 = (n) => String(n).padStart(2, "0");
const at = (s) => `${T} 06:${p2(Math.floor(s / 60))}:${p2(s % 60)} +0900`;
const line = Array.from({ length: 1081 }, (_, i) => ({ latitude: 36 + (i / 360) / 111.195, longitude: 125 + Math.sin(i / 40) * 0.0004, horizontalAccuracy: 5, timestamp: at(i) }));
const run = (over = {}) => ({ name: "야외 달리기", start: at(0), end: at(1080), duration: 1080, activeEnergyBurned: { qty: 200, units: "kcal" }, distance: { qty: 3.05, units: "km" }, ...over });
const call = async (fn, req) => { const r = { status(c) { r.code = c; return r; }, setHeader: () => r, end: () => r, json(o) { r.body = JSON.parse(JSON.stringify(o)); return r; } }; await fn({ method: "POST", ...req }, r); return r; };
const send = (w) => call(receive, { headers: { "x-import-token": "t" }, body: { data: { workouts: [w] } } });

let root, div;
const day = () => h.stored.get("day:" + T)?.exercises || [];
const card = () => [...div.querySelectorAll(".bp-exlist .dbp-lp-item")].find((c) => c.textContent.includes("러닝"));
const art = (el) => el.querySelector('svg[aria-label="달린 길"]');
const btn = (name) => [...document.querySelectorAll("button, [role=button]")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const click = (el) => act(async () => { el.click(); });
const tick = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); });
const fill = (label, v) => act(async () => {
  const el = document.querySelector(`[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
// 앱을 완전히 닫았다가 다시 연다
const open = async () => {
  if (root) { await act(async () => { root.unmount(); }); div.remove(); }
  div = document.createElement("div"); document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); }); await tick();
  await click([...document.querySelectorAll("button, [role=button], [role=tab]")].find((b) => b.textContent.trim() === "운동"));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 24, 22, 0, 0));
  localStorage.clear(); document.body.innerHTML = ""; root = null;
  h.stored.clear(); h.kv.clear(); h.lists.clear(); h.server = null; h.sent = [];
  h.stored.set("profile", { name: "Tester", height: 175, age: 42, targetFat: 15 });
  vi.stubEnv("IMPORT_TOKEN", "t"); vi.stubEnv("IMPORT_UID", "uid-1"); vi.stubEnv("IMPORT_CUTOVER_DATE", "2026-08-01");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async (url, o) => {
    if (url !== "/api/import-inbox") return { ok: false, json: async () => ({}) };
    const body = JSON.parse(o.body); h.sent.push(body);
    const r = await call(inbox, { headers: { origin: "http://localhost:5173" }, body });
    return { ok: r.code === 200, json: async () => r.body };
  }));
});
afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("받는 곳부터 화면까지", () => {
  it("운동 직후에는 길이 없고 저녁 백업에 있으면, 그 사이 고친 분과 메모를 둔 채 길만 채운다. 또 보내도 다시 오지 않는다", async () => {
    await send(run()); await open();
    expect(day()).toHaveLength(1); expect(art(card())).toBeNull();
    await click(card()); await fill("운동 시간(분)", "20"); await fill("메모", "강가"); await click(btn("저장"));
    const before = day()[0]; expect(before).toMatchObject({ duration: 20, memo: "강가" }); expect("route" in before).toBe(false);

    await send(run({ route: line })); await open();
    const { route, splits, ...rest } = day()[0];
    expect(rest).toEqual(before); expect(route).toBeTruthy(); expect(splits).toHaveLength(3);
    expect(art(card())).toBeTruthy();
    await click(card()); expect(document.querySelector('[role="dialog"]').textContent).toContain("1km마다 걸린 시간");

    const after = JSON.stringify(day()), acks = () => h.sent.filter((b) => b.action === "ack").length, n = acks();
    await send(run({ route: line })); await open();
    expect(JSON.stringify(day())).toBe(after); expect(acks()).toBe(n);
  });

  it("지운 운동은 저녁 백업에 길이 와도 되살아나지 않고, 길은 사서함에서 지운다", async () => {
    await send(run()); await open();
    await click(card()); await click(btn("삭제"));
    if (day().length) await click(btn("삭제"));   // 한 번 더 묻는 창이 있으면
    expect(day()).toEqual([]);
    await send(run({ route: line })); await open();
    expect(day()).toEqual([]);
    expect([...h.kv.get("import:route-inbox:uid-1")]).toEqual([]);
  });

  it("다른 기기가 받은 운동을 이 기기가 아직 못 봤어도, 서버 기록의 그 운동에 길을 채운다", async () => {
    await send(run()); await open();
    h.server = new Map(h.stored); h.stored.set("day:" + T, { mode: "cut", meals: [], exercises: [] });   // 이 기기는 옛 기록을 보고 있다
    await send(run({ route: line })); await open();
    expect(h.server.get("day:" + T).exercises[0].route).toBeTruthy(); expect(art(card())).toBeTruthy();
    expect(h.kv.get("import:route-inbox:uid-1").size).toBe(0);
  });

  it("CSV 에는 길이 없고, JSON 전체 백업에는 있다", async () => {
    await send(run({ route: line })); await open();
    const files = []; vi.spyOn(URL, "createObjectURL").mockImplementation((b) => { files.push(b); return "blob:x"; }); vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    await click(btn("더 보기") || btn("메뉴"));
    await click([...document.querySelectorAll("button, [role=button], [role=menuitem]")].find((b) => b.textContent.includes("설정 / 데이터")));
    await click([...document.querySelectorAll("button, [role=button], div")].reverse().find((b) => b.textContent === "데이터"));
    const row = (name) => [...document.querySelectorAll("[role=button]")].find((b) => b.textContent.startsWith(name));
    expect(row("JSON 전체 백업").textContent).toContain("달린 길의 위치도");
    await click(row("CSV 내보내기")); await click(row("JSON 전체 백업"));
    const [csv, json] = await Promise.all(files.map((f) => f.text())), { route, splits } = day()[0];
    expect(csv).toContain("러닝"); expect(csv).not.toContain(route); expect(csv).not.toContain(splits.join(","));
    const saved = JSON.parse(json); expect(JSON.stringify(saved)).toContain(JSON.stringify(route));
  });
});
