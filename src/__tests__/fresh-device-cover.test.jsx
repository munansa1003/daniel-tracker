// @vitest-environment happy-dom
// #135 Codex 1 재확인 — 이 계정의 기록이 하나도 없는 기기는 서버 기록이 화면에 들어올 때까지 입력을 막는다.
// (조회는 끝났지만 공용 목록을 기다리는 사이 체중을 적으면 서버의 1~3일이 지워지고 4일만 남았다)
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({ fresh: false, synced: false, fail: false, releaseFoods: null }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {},
  isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {},
}));
const REMOTE = {
  profile: { name: "Tester", height: 178, age: 42, targetFat: 15 },
  bodylog: [{ date: "2026-12-01", weight: 74.8, muscle: 39, fatPct: 19.8 }],
};
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => ({}),
    get: async (k) => REMOTE[k] ?? null,
    set: async () => false,
    delete: async () => true,
    getAllData: async () => { if (h.fail) return {}; h.synced = true; return { ...REMOTE }; },
    flushPendingSync: async () => 0,
    list: async () => [],
    isLocalStale: () => false,
    isDurable: () => true,
    isFreshBeforeSync: () => h.fresh && !h.synced,
  },
  getCurrentUserId: () => "uid-1",
  setUserId: () => {}, logout: () => {},
  getMembership: async () => ({ owner: true }),
  joinWithInvite: async () => ({ ok: true }),
  getMigratedMark: async () => null,
  getSharedFoods: () => new Promise((r) => { h.releaseFoods = () => r([]); }),
  addSharedFood: async () => null,
  getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import App from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const cover = () => document.querySelector('[aria-label="기록 불러오는 중"]');

beforeEach(() => {
  document.body.innerHTML = "";
  Object.assign(h, { fresh: false, synced: false, fail: false, releaseFoods: null });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ entries: [] }) })));
});

const mount = async () => {
  const div = document.createElement("div");
  document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<App />); });
  await tick(); await tick();
};

describe("#135 Codex 1 재확인 — 빈 기기 입력 막기", () => {
  it("조회가 끝나도 화면에 값이 들어가기 전(공용 목록 기다리는 중)에는 덮개가 그대로다", async () => {
    h.fresh = true;
    await mount();
    expect(h.synced).toBe(true); // 내 기록 조회는 끝남
    expect(cover()).not.toBeNull(); // 예전: 이 틈에 저장하면 서버 기록이 덮였다
    await act(async () => { h.releaseFoods(); });
    await tick();
    expect(cover()).toBeNull();
  });

  it("조회가 실패하면 '다시 시도'를 보여 주고, 다시 성공하면 풀린다", async () => {
    h.fresh = true; h.fail = true;
    await mount();
    await act(async () => { h.releaseFoods(); });
    await tick();
    const btn = [...cover().querySelectorAll("button")].find((b) => b.textContent === "다시 시도");
    expect(btn).toBeTruthy();
    // 서버 기록을 받기 전에는 워치·인바디 자동 수신도 하지 않는다(#135 Codex 최종 2)
    const pulls = () => fetch.mock.calls.filter(([, o]) => o && o.body && JSON.parse(o.body).action === "pull").length;
    expect(pulls()).toBe(0);
    h.fail = false;
    await act(async () => { btn.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await tick();
    await act(async () => { h.releaseFoods(); });
    await tick();
    expect(cover()).toBeNull();
    expect(pulls()).toBeGreaterThan(0); // 받은 뒤에는 평소처럼
  });

  it("기록이 있는 평소 기기는 덮개가 없다", async () => {
    await mount();
    expect(cover()).toBeNull();
  });
});
