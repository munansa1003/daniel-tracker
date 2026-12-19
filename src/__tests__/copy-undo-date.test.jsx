// @vitest-environment happy-dom
// 코드 검수 2026-12-17 #2 — 날짜 복사 뒤 6초 안에 날짜를 바꾸고 "되돌리기"를 누르면
// 예전에는 지금 보는 날(다른 날)을 복사 전 목록으로 덮었다. 이제는 복사한 날에서 복사 항목만 뺀다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const stored = new Map();
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {},
  isOwnerEmail: () => true, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {},
}));

const LOCAL = {
  profile: { name: "Tester", height: 178, age: 42, targetFat: 15 },
  bodylog: [{ date: "2026-12-01", weight: 74.8, muscle: 39, fatPct: 19.8 }],
  goals: { mode: "cut" },
  "day:2026-12-01": { meals: [{ n: "첫날밥", k: 300, p: 10, c: 50, f: 5, serving: 1, hour: 8, ts: 1 }], exercises: [] },
  "day:2026-12-02": { meals: [{ n: "어제국", k: 200, p: 10, c: 20, f: 5, serving: 1, hour: 12, ts: 2 }], exercises: [] },
  "day:2026-12-03": { meals: [{ n: "셋째날밥", k: 300, p: 10, c: 50, f: 5, serving: 1, hour: 8, ts: 3 }], exercises: [] },
  "day:2026-12-04": { meals: [{ n: "넷째날밥", k: 300, p: 10, c: 50, f: 5, serving: 1, hour: 8, ts: 4 }], exercises: [] },
};

vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => ({ ...LOCAL, ...Object.fromEntries(stored) }),
    get: async (k) => (stored.has(k) ? stored.get(k) : LOCAL[k] ?? null),
    set: async (k, v) => { stored.set(k, v); },
    delete: async () => true,
    getAllData: async () => ({ ...LOCAL }),
    flushPendingSync: async () => 0,
    list: async () => [],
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
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const byText = (root, sel, t) => [...root.querySelectorAll(sel)].find((el) => el.textContent.includes(t));

describe("날짜 복사 되돌리기 (코드 검수 #2)", () => {
  beforeEach(() => {
    document.body.innerHTML = ""; stored.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 19, 30));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("복사 → 다른 날로 이동 → 되돌리기: 다른 날은 그대로, 복사한 날에서 복사 항목만 빠진다", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<App />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await click([...div.querySelectorAll("nav button")].find((b) => b.textContent === "식단"));

    await click(byText(div, "button", "음식 검색 · 사진 · 직접 입력"));
    await click(byText(document.body, "button", "날짜 골라 가져오기"));
    await click([...document.body.querySelectorAll("div")].reverse().find((el) => el.textContent.startsWith("그날 전체 복사")));
    expect(stored.get("day:2026-12-03").meals.map((m) => m.n)).toEqual(["셋째날밥", "어제국"]);
    for (let i = 0; i < 3; i++) {
      const close = document.querySelector('[role="dialog"] button[aria-label="닫기"]');
      if (close) await click(close);
    }

    // 6초 안에 12월 1일로 이동
    await click(div.querySelector('button[aria-haspopup="dialog"]'));
    await click(document.querySelector('[data-day="2026-12-01"]'));
    expect(div.querySelector('button[aria-haspopup="dialog"]').textContent).toContain("12월 1일");

    const undo = byText(document.body, "span", "되돌리기");
    expect(undo, "되돌리기 스낵바").toBeTruthy();
    await click(undo);

    expect(stored.has("day:2026-12-01"), "다른 날(12/1)은 저장되지 않는다").toBe(false);
    expect(stored.get("day:2026-12-03").meals.map((m) => m.n)).toEqual(["셋째날밥"]);
    expect(byText(div, "*", "첫날밥"), "12/1 화면의 기존 음식은 그대로").toBeTruthy();
  });

  it("교차 검수 #131 C: 수정 창을 연 채 밤을 넘기면 창을 닫고 오늘로 — 오늘 음식이 바뀌지 않는다", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 23, 59));
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<App />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await click([...div.querySelectorAll("nav button")].find((b) => b.textContent === "식단"));
    const row = [...div.querySelectorAll(".dbp-lp-item")].find((el) => el.textContent.includes("셋째날밥"));
    expect(row, "12/3 음식 줄").toBeTruthy();
    await click(row);
    expect(document.querySelector('[role="dialog"]')?.textContent || "").toContain("식단 수정");

    vi.setSystemTime(new Date(2026, 11, 4, 0, 1));
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(div.querySelector('button[aria-haspopup="dialog"]').textContent).toContain("오늘 · 12월 4일");
    expect(document.body.textContent).not.toContain("식단 수정");
    expect(stored.has("day:2026-12-04"), "오늘(12/4) 기록은 건드리지 않는다").toBe(false);
  });
});
