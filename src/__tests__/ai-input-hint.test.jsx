// @vitest-environment happy-dom
// 감사 #124 F7 — AI 분석 글 500자 한도를 화면에서 미리 알려 준다(서버는 501자부터 "입력이 너무 길어요"로 거절).
// 감사 #124 F8 — 체성분 AI 코칭이 실패하면 한 줄 안내(예전에는 아무 말 없이 버튼만 다시 보였다).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { aiQueryHint, AI_QUERY_MAX, coachErrorText } from "../aiInput.js";
import { MAX_QUERY_LEN, checkQuery } from "../../api/_lib/ai-input.js";

const stored = new Map();
const postAI = vi.fn();
vi.mock("../aiApi.js", () => ({ postAI: (...a) => postAI(...a) }));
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
import { BodyTab } from "../components/BodyTab.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  await act(async () => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function mountApp() {
  const div = document.createElement("div");
  document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<App />); });
  await tick();
  return div;
}
const navTo = async (div, name) => { const b = [...div.querySelectorAll("nav button")].find((x) => x.textContent === name); expect(b, name).toBeTruthy(); await click(b); };

beforeEach(() => { document.body.innerHTML = ""; stored.clear(); postAI.mockReset(); });

describe("aiQueryHint — 서버 한도와 같은 숫자", () => {
  it("화면 한도 = 서버 한도(500)", () => {
    expect(AI_QUERY_MAX).toBe(MAX_QUERY_LEN);
  });
  it("서버가 통과시키는 글에는 안내 없음, 거절하는 글에만 안내", () => {
    for (const q of ["닭가슴살 200g", "가".repeat(500), `  ${"가".repeat(500)}  `]) {
      expect(checkQuery(q).ok).toBe(true);
      expect(aiQueryHint(q)).toBe("");
    }
    const long = "가".repeat(501);
    expect(checkQuery(long).ok).toBe(false);
    expect(aiQueryHint(long)).toBe("AI 분석은 500자까지예요 (지금 501자)");
    expect(aiQueryHint(undefined)).toBe("");
  });
});

describe("음식·운동 넣기 시트 — 500자 넘으면 칸 아래 안내", () => {
  it("음식 검색 칸", async () => {
    const div = await mountApp();
    await navTo(div, "식단");
    const pill = [...div.querySelectorAll("button")].find((b) => b.textContent.includes("음식 검색 · 사진 · 직접 입력"));
    await click(pill);
    const input = div.querySelector('input[aria-label="음식 검색"]');
    await type(input, "사과");
    expect(div.querySelector('[data-ai-hint="food"]')).toBeNull();
    await type(input, "가".repeat(620));
    expect(div.querySelector('[data-ai-hint="food"]').textContent).toBe("AI 분석은 500자까지예요 (지금 620자)");
  });
  it("운동 검색 칸", async () => {
    const div = await mountApp();
    await navTo(div, "운동");
    const pill = [...div.querySelectorAll("button")].find((b) => b.textContent === "운동 넣기");
    await click(pill);
    const input = div.querySelector('input[aria-label="운동 검색"]');
    await type(input, "걷기");
    expect(div.querySelector('[data-ai-hint="exercise"]')).toBeNull();
    await type(input, "a".repeat(501));
    expect(div.querySelector('[data-ai-hint="exercise"]').textContent).toBe("AI 분석은 500자까지예요 (지금 501자)");
  });
});

describe("체성분 AI 코칭 실패 안내", () => {
  it("coachErrorText — 400은 기록 확인 안내, 그 밖은 서버 문구 + 다시 해 보기", () => {
    expect(coachErrorText(400, "잘못된 입력이에요")).toBe("체성분 기록에 숫자가 아닌 값이 있어 분석할 수 없어요. 최근 기록을 확인해 주세요.");
    expect(coachErrorText(429, "요청이 너무 많아요")).toBe("요청이 너무 많아요 — 잠시 뒤 다시 해 주세요.");
    expect(coachErrorText(500, undefined)).toBe("분석 실패 — 잠시 뒤 다시 해 주세요.");
    expect(coachErrorText(500, "x".repeat(200)).length).toBeLessThan(80);
  });

  const props = {
    bodyLog: [
      { date: "2026-07-01", weight: 78.0, muscle: 39.1, fatPct: 21.6, score: 86 },
      { date: "2026-07-05", weight: 77.9, muscle: 39.2, fatPct: 21.5, score: true },
    ],
    addBody: () => {}, date: "2026-07-05", onEditBody: () => {}, onDeleteBody: () => {},
    user: { height: 175, age: 35 }, goals: { mode: "cut" }, onSaveGoals: () => {},
    allDays: { "2026-07-05": { meals: [], exercises: [] } },
  };
  async function mountBody() {
    localStorage.clear();
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<BodyTab {...props} />); });
    return div;
  }
  const coachBtn = (div) => [...div.querySelectorAll("button")].find((b) => b.textContent === "AI 체성분 분석");

  it("서버가 400(칸에 참·거짓 값) → 버튼 아래 안내 한 줄", async () => {
    postAI.mockResolvedValue({ status: 400, json: async () => ({ error: "잘못된 입력이에요" }) });
    const div = await mountBody();
    expect(div.querySelector("[data-coach-error]")).toBeNull();
    await click(coachBtn(div));
    await tick();
    expect(postAI).toHaveBeenCalledWith("/api/analyze-body", expect.any(Object));
    expect(div.querySelector("[data-coach-error]").textContent).toContain("체성분 기록에 숫자가 아닌 값");
    expect(coachBtn(div), "다시 누를 수 있게 버튼은 그대로").toBeTruthy();
  });
  it("네트워크 오류 → 안내, 다음 성공 때 안내가 사라진다", async () => {
    postAI.mockRejectedValueOnce(new Error("offline"));
    const div = await mountBody();
    await click(coachBtn(div));
    await tick();
    expect(div.querySelector("[data-coach-error]").textContent).toBe("네트워크 오류 — 온라인 상태를 확인하세요");
    postAI.mockResolvedValueOnce({ status: 200, json: async () => ({ success: true, coaching: "좋아요" }) });
    await click(coachBtn(div));
    await tick();
    expect(div.querySelector("[data-coach-error]")).toBeNull();
    expect(div.textContent).toContain("좋아요");
  });
});
