// @vitest-environment happy-dom
// #134 재검수 2차 12 — 못 보낸 알림 상태는 온라인 복귀 때 다시 보낸다
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ stored: new Map(), durable: true, sync: [], ok: false }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {},
  isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async (...a) => { h.sync.push(a); return h.ok; },
}));
const WATCH = { n: "걷기", kcal: 100, duration: 30, importKey: "k1", source: "watch" };
const LOCAL = {
  profile: { name: "Tester", height: 178, age: 42, targetFat: 15 },
  bodylog: [{ date: "2026-12-01", weight: 74.8, muscle: 39, fatPct: 19.8 }],
  goals: { mode: "cut" },
  "day:2026-12-03": { meals: [], exercises: [WATCH] },
};
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => ({ ...LOCAL, ...Object.fromEntries(h.stored) }),
    get: async (k) => (h.stored.has(k) ? h.stored.get(k) : LOCAL[k] ?? null),
    set: async (k, v) => { h.stored.set(k, v); return false; },
    delete: async () => true,
    getAllData: async () => ({ ...LOCAL }),
    flushPendingSync: async () => 0,
    list: async () => [],
    isLocalStale: () => !h.durable,
    isDurable: () => h.durable,
  },
  getCurrentUserId: () => "uid-1",
  setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }),
  joinWithInvite: async () => ({ ok: true }),
  getMigratedMark: async () => null,
  getSharedFoods: async () => [], addSharedFood: async () => null,
  getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import App from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => { document.body.innerHTML = ""; h.stored.clear(); h.sync.length = 0; h.ok = false; vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({}) }))); });

describe("#134 재검수 2차 12 — 알림 상태 재전송", () => {
  it("첫 전송 실패 → 온라인 복귀에 다시 보냄 → 성공 뒤 같은 내용은 더 보내지 않음", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<App />); });
    await tick(); await tick();
    const first = h.sync.length;
    expect(first).toBeGreaterThanOrEqual(1); // 오프라인 — 모두 실패
    h.ok = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await tick();
    expect(h.sync.length).toBe(first + 1); // 예전: 다음 기록이 생길 때까지 다시 안 보냄
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await tick();
    expect(h.sync.length).toBe(first + 1);
  });
});
