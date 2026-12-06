// @vitest-environment happy-dom
// 감사 #120 F7 — App 이 달력 창과 제대로 이어졌는지(부품 시험만으로는 못 잡던 줄):
// 날짜 누름 → 그 날로 이동·창 닫힘 · "오늘" → 오늘로 · App 이 달력에 그 날 자료를 넘김.
// 시각은 Date 만 2025-02-05 정오로 고정(표본 자료 2025-02-03 이 같은 달에 오게).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

// Firebase Auth 대체 — 로그인된 사용자를 즉시 발화시켜 MainApp까지 진입 (firebase/auth 미로딩)
vi.mock("../auth.js", () => ({
  OWNER_EMAIL: "owner@example.com",
  isOwnerEmail: (e) => e === "owner@example.com",
  watchAuth: (cb) => { cb({ uid: "auth-uid-1", email: "owner@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
  getIdToken: async () => null,
}));

// 세로(portrait) 고정 — happy-dom 기본 창(1024×768)은 가로로 판정되므로,
// 이 스모크는 기존 세로 레이아웃(하단 탭바) 경로를 결정적으로 검증한다.
// 가로 레이아웃 경로는 landscape.smoke.test.jsx가 담당.
vi.mock("../hooks/useOrientation.js", () => ({ useOrientation: () => false }));

vi.mock("../store.js", () => {
  const profile = { name: "Tester", height: 175, age: 42, targetFat: 15, color: "#4a8fc9", createdAt: "2025-01-01T00:00:00.000Z" };
  return {
    default: {
      getLocalAll: () => ({}),
      getAllData: async () => ({
        "day:2025-02-03": { meals: [{ n: "스모크밥", k: 520, serving: 1, p: 30, c: 60, f: 10, hour: 13 }], exercises: [{ n: "스모크런", kcal: 300, duration: 30, m: 6, hour: 18 }] },
        // 오늘(2/5): 탄단지 0 · kcal 만 있는 음식 하나(감사 #114 F4 — 식단 탭 "오늘 구성" 머리말만 뜨던 경우)
        "day:2025-02-05": { meals: [{ n: "맥주", k: 150, serving: 1, p: 0, c: 0, f: 0, hour: 20 }] },
      }),
      get: async (key) => (key === "profile" ? profile : null),
      set: async () => {},
      flushPendingSync: async () => 0,
    },
    getCurrentUserId: () => "auth-uid-1",
    setUserId: () => {},
    logout: () => {},
    getMembership: async () => ({ email: "owner@example.com", joinedAt: "2026-07-01T00:00:00.000Z" }),
    joinWithInvite: async () => ({ ok: true }),
    getMigratedMark: () => null,
    getSharedFoods: async () => [],
    addSharedFood: async () => [],
    getSharedExercises: async () => [],
    addSharedExercise: async () => [],
  };
});

import App from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const titleBtn = (div) => div.querySelector('button[aria-haspopup="dialog"]');
const dialog = () => document.querySelector('[role="dialog"][aria-label="날짜 고르기"]');

describe("App ↔ 달력 창 연결", () => {
  beforeEach(() => { document.body.innerHTML = ""; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2025, 1, 5, 12, 0, 0)); });
  afterEach(() => { vi.useRealTimers(); });

  it("날짜를 누르면 제목이 그 날로 바뀌고 창이 닫힌다 · '오늘'을 누르면 오늘로 돌아온다", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => { root.render(<App />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    expect(titleBtn(div).textContent).toContain("오늘 · 2월 5일 수요일");
    await act(async () => { titleBtn(div).click(); });
    expect(dialog()).toBeTruthy();
    // App 이 그 날 자료를 달력에 넘긴다: 표본의 2월 3일은 먹은 기록이 있어 빈 칸이 아니다, 2월 4일은 빈 칸
    expect(document.querySelector('[data-day="2025-02-03"]').dataset.state).not.toBe("empty");
    expect(document.querySelector('[data-day="2025-02-04"]').dataset.state).toBe("empty");

    await act(async () => { document.querySelector('[data-day="2025-02-03"]').click(); });
    expect(dialog(), "날짜를 고르면 창이 닫힌다").toBeNull();
    expect(titleBtn(div).textContent).toContain("2월 3일 월요일");
    expect(titleBtn(div).textContent).not.toContain("오늘 ·");

    await act(async () => { titleBtn(div).click(); });
    const chip = [...dialog().querySelectorAll("button")].find((b) => b.textContent === "오늘");
    expect(chip, "다른 날을 보고 있으면 '오늘' 칩").toBeTruthy();
    await act(async () => { chip.click(); });
    expect(dialog()).toBeNull();
    expect(titleBtn(div).textContent).toContain("오늘 · 2월 5일 수요일");

    await act(async () => { root.unmount(); });
  });

  it("감사 #114 F4: kcal 만 있는 음식만 적은 날 식단 탭에 '오늘 구성' 머리말이 혼자 뜨지 않는다", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => { root.render(<App />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { [...div.querySelectorAll("button")].find((b) => b.textContent === "식단").click(); });
    expect(div.textContent).toContain("맥주");
    expect(div.textContent).not.toContain("오늘 구성");
    expect(div.textContent).not.toContain("열량 비율 / 목표");
    await act(async () => { root.unmount(); });
  });
});
