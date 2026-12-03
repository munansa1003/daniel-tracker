// @vitest-environment happy-dom
// 식단 탭 "4 끼니 칸"(2026-12 R2) — 음식 넣기 시트가 여는 식사 시간 (감사 #114 F1).
// 끼니 칸 + 는 그 칸 대표 시각(아침 8 · 저녁 19)으로 열고, 맨 위 검색 알약은 "지금" 시각으로 연다.
// 고치기 전에는 칸 + 로 바뀐 시각이 남아, 그 뒤 맨 위 알약으로 넣은 저녁 음식이 08:00 아침 칸에 저장됐다.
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
const hourSelect = (div) => div.querySelector('select[aria-label="식사 시간"]');
const closeSheet = async (div) => {
  const x = div.querySelector('[role="dialog"] button[aria-label="닫기"]');
  expect(x, "시트 닫기 버튼").toBeTruthy();
  await click(x);
  expect(hourSelect(div)).toBeNull();
};
const emptySlot = (div, name) => [...div.querySelectorAll('[role="button"]')].find((el) => el.textContent.startsWith(name) && el.textContent.includes("아직 기록 없음"));
const topPill = (div) => [...div.querySelectorAll("button")].find((b) => b.textContent.includes("음식 검색 · 사진 · 직접 입력"));

async function openDiet() {
  const div = document.createElement("div");
  document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<App />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const nav = [...div.querySelectorAll("nav button")].find((b) => b.textContent === "식단");
  expect(nav, "아래 탭 메뉴의 '식단'").toBeTruthy();
  await click(nav);
  expect(topPill(div), "맨 위 검색 알약").toBeTruthy();
  return div;
}

describe("식단 — 음식 넣기 시트의 식사 시간 (감사 #114 F1)", () => {
  beforeEach(() => {
    document.body.innerHTML = ""; stored.clear();
    vi.useFakeTimers({ toFake: ["Date"] });               // Date만 가짜 — act 대기용 setTimeout은 실제
    vi.setSystemTime(new Date(2026, 11, 3, 19, 30));      // 지역 시각 19:30 (CI 시간대와 무관)
  });
  afterEach(() => { vi.useRealTimers(); });

  it("끼니 칸 + 는 그 칸 대표 시각으로 연다: 아침 8 · 저녁 19", async () => {
    const div = await openDiet();
    await click(emptySlot(div, "아침"));
    expect(hourSelect(div).value).toBe("8");
    await closeSheet(div);
    await click(emptySlot(div, "저녁"));
    expect(hourSelect(div).value).toBe("19");
  });

  it("아침 + 를 쓴 뒤 맨 위 알약으로 열면 08:00이 남지 않고 지금 시각(19)", async () => {
    const div = await openDiet();
    await click(emptySlot(div, "아침"));
    expect(hourSelect(div).value).toBe("8");
    await closeSheet(div);
    await click(topPill(div));
    expect(hourSelect(div).value).toBe("19");
  });
});
