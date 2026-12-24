// @vitest-environment happy-dom
// 기기 두 대와 늦게 온 길 — 진짜 store.js 와 App, 가짜 Firestore(감사 #140 F1·F2). 길은 지어낸 것(바다 한가운데).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { encodeLine } from "../../api/_lib/route-rules.js";

const s = vi.hoisted(() => ({ docs: new Map(), fire: null, failRead: false, failAll: false, failSet: false, duringTx: null, afterTx: null, inbox: [], sent: [] }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("firebase/firestore", () => {
  const isDay = (path) => path.includes("/data/day:");
  const snap = (raw) => ({ exists: () => raw !== undefined, data: () => JSON.parse(raw) });
  return {
    doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
    getDoc: async (path) => { if (s.failRead && isDay(path)) throw new Error("unavailable"); return snap(s.docs.get(path)); },
    setDoc: async (path, v) => { if (s.failSet && isDay(path)) throw new Error("unavailable"); s.docs.set(path, JSON.stringify(v)); },
    deleteDoc: async (path) => { s.docs.delete(path); },
    getDocs: async (path) => {
      if (s.failAll) throw new Error("unavailable");
      const docs = [...s.docs.keys()].filter((k) => k.startsWith(path + "/")).map((k) => ({ id: k.slice(path.length + 1), data: () => JSON.parse(s.docs.get(k)) }));
      return { docs, forEach: (fn) => docs.forEach(fn), empty: !docs.length, size: docs.length };
    },
    // 진짜처럼: 읽은 뒤 누가 바꿨으면 처음부터 다시 한다
    runTransaction: async (_db, fn) => {
      for (let i = 0; i < 5; i++) {
        if (s.failRead) throw new Error("unavailable");
        const seen = new Map(), writes = [];
        const out = await fn({ get: async (p) => { seen.set(p, s.docs.get(p)); return snap(s.docs.get(p)); }, set: (p, v) => writes.push([p, JSON.stringify(v)]) });
        const meddle = s.duringTx; s.duringTx = null; await meddle?.();
        if ([...seen].some(([p, raw]) => s.docs.get(p) !== raw)) continue;
        writes.forEach(([p, raw]) => s.docs.set(p, raw));
        const after = s.afterTx; s.afterTx = null; await after?.();
        return out;
      }
      throw new Error("aborted");
    },
  };
});
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { s.fire = (uid) => cb({ uid, email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => false, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({ pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {} }));

import App from "../App.jsx";
import store, { logout, setUserId, _resetStoreMemoryForTests } from "../store.js";
import { getPending, removePending } from "../syncQueue.js";
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const U = "userA", T = "2026-12-24", DAY = "day:" + T;
const path = (key) => `users/${U}/data/${key}`;
const put = (key, value) => s.docs.set(path(key), JSON.stringify({ value }));
const server = () => JSON.parse(s.docs.get(path(DAY))).value;
const phone = () => JSON.parse(localStorage.getItem(`dt_${U}_${DAY}`));
const rice = { n: "밥", u: "1공기", p: 5, c: 60, f: 1, k: 311, serving: 1, ts: 1, hour: 8 }, soup = { ...rice, n: "국", ts: 2 };
const run = { n: "러닝", m: 8, memo: "", duration: 31, kcal: 312, hour: 6, ts: 600, source: "watch", importKey: "run", km: 5.12, pace: 365, hr: 148 };
const edited = { ...run, duration: 20, kcal: 201, pace: 235, memo: "강가" };   // 다른 기기에서 고친 값
const part = { route: encodeLine([[36, 125], [36.01, 125.004], [36.012, 125.012]].map(([lat, lng]) => ({ lat, lng }))), splits: [378, 369] };
const old = { mode: "cut", dayType: "rest", meals: [rice], exercises: [run] };
const newer = { ...old, meals: [rice, soup], exercises: [edited] };
const filled = { ...newer, exercises: [{ ...edited, ...part }] };

let root;
const tick = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const click = async (el) => { await act(async () => { el.click(); }); await tick(); };
const find = (sel, ok) => [...document.querySelectorAll(sel)].reverse().find(ok);
const mount = async () => {
  if (root) await act(async () => { root.unmount(); });
  const div = document.createElement("div"); document.body.replaceChildren(div); root = createRoot(div);
  await act(async () => { root.render(<App />); }); await act(async () => { s.fire(U); }); await tick();
};
const checkNow = async () => {
  if (!find("div", (b) => b.textContent === "지금 확인")) {
    await click(find("button, [role=button]", (b) => ["더 보기", "메뉴"].includes(b.getAttribute("aria-label") || b.textContent)));
    await click(find("button, [role=button], [role=menuitem]", (b) => b.textContent.includes("설정 / 데이터")));
    await click(find("button, [role=button], div", (b) => b.textContent === "데이터"));
  }
  await click(find("div", (b) => b.textContent === "지금 확인"));
};
const arrive = () => { s.inbox = [{ importKey: "run", date: T, ...part }]; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 24, 22, 0, 0));
  localStorage.clear(); root = null;
  Object.assign(s, { failRead: false, failAll: false, failSet: false, duringTx: null, afterTx: null, inbox: [], sent: [] }); s.docs.clear();
  _resetStoreMemoryForTests(); logout();
  s.docs.set("members/" + U, JSON.stringify({ ok: 1 }));
  const profile = { name: "Tester", height: 178, age: 42, targetFat: 15 };
  put("profile", profile); localStorage.setItem(`dt_${U}_profile`, JSON.stringify(profile));
  vi.stubGlobal("fetch", vi.fn(async (url, o) => {
    if (url !== "/api/import-inbox") return { ok: false, json: async () => ({}) };
    const body = JSON.parse(o.body); s.sent.push(body);
    if (body.action === "ack") s.inbox = s.inbox.filter((r) => !(body.routeKeys || []).includes(r.importKey));
    return { ok: true, json: async () => (body.action === "pull" ? { entries: [], enabled: true, log: [], routes: s.inbox } : { ok: true }) };
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { if (root) await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("F1 — 길을 채워도 다른 기기에서 고친 값이 그대로다", () => {
  it("오래 켜 둔 기기에서 '지금 확인'을 눌렀을 때", async () => {
    put(DAY, old); await mount();
    put(DAY, newer); arrive(); await checkNow();
    expect(server()).toEqual(filled); expect(phone()).toEqual(filled); expect(s.inbox).toEqual([]);
  });

  it("앱을 켤 때 전체 조회가 실패해 폰 값이 옛것일 때", async () => {
    localStorage.setItem(`dt_${U}_${DAY}`, JSON.stringify(old));
    put(DAY, newer); s.failAll = true; arrive(); await mount();
    expect(server()).toEqual(filled); expect(s.inbox).toEqual([]);
  });

  it("길을 채우는 바로 그 순간에 다른 기기가 저장했을 때", async () => {
    put(DAY, old); await mount();
    arrive(); s.duringTx = () => put(DAY, newer); await checkNow();
    expect(server()).toEqual(filled); expect(s.inbox).toEqual([]);
  });

  it("그 순간에 이 기기에서 새로 저장했으면 그 값을 두고, 길은 다음에 채운다", async () => {
    put(DAY, old); await mount();
    arrive(); s.afterTx = () => store.set(DAY, newer); await checkNow();
    expect(server()).toEqual(newer); expect(phone()).toEqual(newer); expect(s.inbox).toHaveLength(1);
    await checkNow();
    expect(server()).toEqual(filled); expect(s.inbox).toEqual([]);
  });
});

describe("F2 — 서버를 못 읽었으면 길을 버리지 않는다", () => {
  it("다른 기기가 받은 운동인데 읽기가 실패하면 사서함에 두고, 다음에 채운다", async () => {
    put(DAY, { ...old, exercises: [] }); await mount();
    put(DAY, old); s.failRead = true; arrive(); await checkNow();
    expect(s.inbox).toHaveLength(1); expect(server()).toEqual(old); expect(getPending(U)).toEqual([]);
    s.failRead = false; await checkNow();
    expect(server()).toEqual({ ...old, exercises: [{ ...run, ...part }] }); expect(s.inbox).toEqual([]);
  });

  it("이 기기의 그날 저장이 아직 서버에 못 갔으면 기다렸다가, 보낸 뒤에 채운다", async () => {
    put(DAY, old); await mount();
    s.failSet = true; await store.set(DAY, newer);
    arrive(); await checkNow();
    expect(server()).toEqual(old); expect(phone()).toEqual(newer); expect(s.inbox).toHaveLength(1);
    s.failSet = false; await mount();
    expect(server()).toEqual(filled); expect(s.inbox).toEqual([]);
  });

  it("서버에 그날 기록 자체가 없으면 아직 안 올라온 것으로 보고 둔다", async () => {
    await mount(); arrive(); await checkNow();
    expect(s.inbox).toHaveLength(1); expect(s.docs.has(path(DAY))).toBe(false);
  });

  it("서버 기록을 읽었는데 그 운동이 없으면 지운 운동이라, 되살리지 않고 길도 지운다", async () => {
    put(DAY, old); await mount();
    const gone = { ...old, exercises: [] }; put(DAY, gone); arrive(); await checkNow();
    expect(server()).toEqual(gone); expect(phone()).toEqual(gone); expect(s.inbox).toEqual([]);
  });
});

it("끊긴 복원이 남은 날은 건드리지 않고 미룬다", async () => {
  setUserId(U); put(DAY, old);
  store.stage(DAY, newer, { replace: true }); removePending(U, DAY); _resetStoreMemoryForTests();
  const change = vi.fn();
  expect(await store.changeOnServer(DAY, change)).toBeNull();
  expect(change).not.toHaveBeenCalled(); expect(server()).toEqual(old); expect(phone()).toEqual(newer);
});
