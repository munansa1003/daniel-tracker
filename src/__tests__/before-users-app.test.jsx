// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 5 — 화면 쪽: #19 계정이 바뀌면 받던 워치 기록을 새 계정에 적지 않는다
// · #21 로그아웃 순서(올려 보기 → 남으면 묻기 → 로그아웃 → 기기 기록 지우기)
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const h = vi.hoisted(() => ({
  uid: "uid-1", member: { owner: true }, stored: new Map(), calls: [], unsent: 0,
  signOut: vi.fn(async () => {}),
}));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { cb({ uid: "uid-1", email: "tester@example.com", displayName: "Tester" }); return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: (...a) => { h.calls.push("signOut"); return h.signOut(...a); },
  isOwnerEmail: () => false, getIdToken: async () => "tok",
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => { h.calls.push("disablePush"); if (h.onDisable) h.onDisable(); }, syncPushState: async () => {},
}));
const LOCAL = {
  profile: { name: "Tester", height: 178, age: 42, targetFat: 15 },
  bodylog: [{ date: "2026-12-01", weight: 74.8, muscle: 39, fatPct: 19.8 }],
  goals: { mode: "cut" },
};
vi.mock("../store.js", () => ({
  default: {
    getLocalAll: () => ({ ...LOCAL, ...Object.fromEntries(h.stored) }),
    get: async (k) => (h.stored.has(k) ? h.stored.get(k) : LOCAL[k] ?? null),
    set: async (k, v) => { h.stored.set(k, v); return true; },
    delete: async () => true,
    getAllData: async () => ({ ...LOCAL }),
    flushPendingSync: async () => { h.calls.push("flush"); return 0; },
    list: async () => [],
    isLocalStale: () => false,
    unsentCount: () => h.unsent,
    clearLocalUserData: (u) => { h.calls.push("clear:" + u); return 1; },
  },
  getCurrentUserId: () => h.uid,
  setUserId: () => {}, logout: () => {},
  getMembership: async () => h.member,
  joinWithInvite: async () => ({ ok: false }),
  getMigratedMark: async () => null,
  getSharedFoods: async () => [], addSharedFood: async () => null,
  getSharedExercises: async () => [], addSharedExercise: async () => null,
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import App from "../App.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const mount = async () => {
  const div = document.createElement("div");
  document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<App />); });
  await tick();
  return div;
};

beforeEach(() => {
  document.body.innerHTML = "";
  h.uid = "uid-1"; h.member = { owner: true }; h.stored.clear(); h.calls.length = 0; h.unsent = 0; h.onDisable = null;
  h.signOut.mockReset(); h.signOut.mockImplementation(async () => {});
  vi.unstubAllGlobals();
});

describe("#19 워치 기록을 받는 사이 계정이 바뀌면", () => {
  it("새 계정 저장소에 적지 않고, 수신함 지우기(ack)도 보내지 않는다", async () => {
    let release;
    const bodies = [];
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      if (body.action === "pull") {
        await new Promise((r) => { release = r; });
        return { ok: true, json: async () => ({ entries: [{ importKey: "k1", date: "2026-12-03", n: "걷기", kcal: 100, duration: 30 }] }) };
      }
      return { ok: true, json: async () => ({}) };
    }));
    await mount();
    await tick();
    expect(typeof release).toBe("function"); // 받아 오는 중
    h.uid = "uid-2"; // 그사이 다른 계정으로 바뀜
    await act(async () => { release(); });
    await tick();
    expect(h.stored.has("day:2026-12-03")).toBe(false);
    expect(bodies.some((b) => b.action === "ack")).toBe(false);
  });

  it("같은 계정이면 예전처럼 적고 ack한다", async () => {
    const bodies = [];
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      if (body.action === "pull") return { ok: true, json: async () => ({ entries: [{ importKey: "k1", date: "2026-12-03", n: "걷기", kcal: 100, duration: 30 }] }) };
      return { ok: true, json: async () => ({}) };
    }));
    await mount();
    await tick(); await tick();
    expect(h.stored.get("day:2026-12-03").exercises).toHaveLength(1);
    expect(bodies.some((b) => b.action === "ack")).toBe(true);
  });
});

describe("#21 로그아웃 순서", () => {
  const signOutFromInvite = async () => {
    h.member = null; // 초대 화면 → "다른 계정으로 로그인"이 같은 로그아웃 함수를 쓴다
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    const div = await mount();
    const link = [...div.querySelectorAll("div")].reverse().find((el) => el.textContent === "다른 계정으로 로그인");
    await act(async () => { link.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await tick(); await tick();
  };

  it("못 올린 기록이 없으면 묻지 않고: 올려 보기 → 알림 끄기 → 로그아웃 → 기기 기록 지우기", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    await signOutFromInvite();
    expect(confirm).not.toHaveBeenCalled();
    expect(h.calls).toEqual(["flush", "disablePush", "signOut", "clear:uid-1"]);
  });

  it("못 올린 기록이 남아 있고 취소하면 로그아웃도, 지우기도 안 한다", async () => {
    h.unsent = 3;
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await signOutFromInvite();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toContain("3건");
    expect(h.calls).toEqual(["flush"]);
  });

  it("로그아웃이 실패하면 기기 기록을 지우지 않는다", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    h.signOut.mockImplementation(async () => { throw new Error("net"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await signOutFromInvite();
    expect(h.calls).toEqual(["flush", "disablePush", "signOut"]);
  });
  it("#135 검수 1 — 확인한 뒤(알림 끄기를 기다리는 사이) 새 대기분이 생기면 기기 기록을 지우지 않는다", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    h.onDisable = () => { h.unsent = 1; };
    await signOutFromInvite();
    expect(h.calls).toEqual(["flush", "disablePush", "signOut"]);
  });

  it("#135 검수 4 — 기다리는 사이 다른 계정으로 바뀌면 그 계정을 로그아웃시키지 않는다", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    h.onDisable = () => { h.uid = "uid-2"; };
    await signOutFromInvite();
    expect(h.calls).toEqual(["flush", "disablePush"]);
  });
});
