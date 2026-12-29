// @vitest-environment happy-dom
// 같은 기기에서 계정이 바뀔 때 — 앞사람 기록이 새 계정 화면·서버에 섞이지 않고, 이 기기에 남지 않으며,
// 못 올린 앞사람 기록은 지워지지 않는다. 진짜 store.js + 가짜 Firestore 로 화면까지 본다.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const s = vi.hoisted(() => ({ docs: new Map(), auth: null, fire: null, failSet: false, gate: null }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("firebase/firestore", () => {
  const mine = (path) => path.startsWith("members/") || path.startsWith("users/_shared/") || path.startsWith(`users/${s.auth}/`);
  const guard = (path) => { if (!mine(path)) throw Object.assign(new Error("permission-denied " + path), { code: "permission-denied" }); };
  return {
    doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
    getDoc: async (path) => { guard(path); return { exists: () => s.docs.has(path), data: () => JSON.parse(s.docs.get(path)) }; },
    setDoc: async (path, v) => { guard(path); if (s.failSet) throw new Error("offline"); s.docs.set(path, JSON.stringify(v)); },
    deleteDoc: async (path) => { guard(path); s.docs.delete(path); },
    getDocs: async (path) => {
      guard(path + "/");
      const docs = [...s.docs.keys()].filter((k) => k.startsWith(path + "/")).map((k) => ({ id: k.slice(path.length + 1), data: () => JSON.parse(s.docs.get(k)) }));
      return { docs, forEach: (fn) => docs.forEach(fn), empty: !docs.length, size: docs.length };
    },
  };
});
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { s.fire = (uid) => { s.auth = uid; return cb(uid ? { uid, email: uid + "@example.com", displayName: uid } : null); }; return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => {}, isOwnerEmail: () => false, getIdToken: async () => "tok-" + s.auth,
}));
vi.mock("../push.js", () => ({
  pushConfigured: () => false, enablePush: async () => {}, disablePush: async () => {}, syncPushState: async () => {},
}));

import App from "../App.jsx";
import store, { setUserId, logout, clearLocalUserData, _resetStoreMemoryForTests } from "../store.js";
import { getPending } from "../syncQueue.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const put = (uid, key, value) => s.docs.set(`users/${uid}/data/${key}`, JSON.stringify({ value }));
const server = (uid, key) => { const v = s.docs.get(`users/${uid}/data/${key}`); return v === undefined ? undefined : JSON.parse(v).value; };
const phoneKeys = (uid) => Object.keys(localStorage).filter((k) => k.includes(uid)).sort();
const tick = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const login = async (uid) => { await act(async () => { s.fire(uid); }); await tick(); };
const T = (() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
const text = () => document.body.textContent;

let root;
const mount = async () => {
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<App />); });
};

beforeEach(async () => {
  if (root) { await act(async () => { root.unmount(); }); root = null; }
  document.body.innerHTML = ""; localStorage.clear(); s.docs.clear(); s.auth = null; s.failSet = false;
  _resetStoreMemoryForTests(); logout();
  for (const u of ["userA", "userB"]) {
    s.docs.set("members/" + u, JSON.stringify({ ok: 1 }));
    put(u, "profile", { name: u === "userA" ? "에이" : "비이", height: 178, age: 42, targetFat: 15, consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } });
  }
  put("userA", "bodylog", [{ date: "2026-12-01", weight: 77.7, muscle: 39, fatPct: 19.8 }]);
  put("userA", "day:" + T, { meals: [{ n: "에이의밥", u: "1공기", p: 5, c: 60, f: 1, k: 311, serving: 1, ts: 1, hour: 8 }], exercises: [] });
  put("userB", "day:" + T, { meals: [{ n: "비이의빵", u: "1개", p: 5, c: 30, f: 1, k: 150, serving: 1, ts: 2, hour: 8 }], exercises: [] });
  put("userB", "bodylog", [{ date: "2026-12-02", weight: 55.5, muscle: 22, fatPct: 25 }]);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ entries: [] }) })));
  window.alert = vi.fn(); window.confirm = vi.fn(() => true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("화면 — 로그아웃을 거치지 않고 A → B 로 바뀌면", () => {
  it("A 화면을 내리고 B 기록으로 새로 만든다", async () => {
    await mount(); await login("userA");
    expect(text()).toContain("에이의밥");
    await login("userB");
    expect(text()).not.toContain("에이"); // 예전: A 의 이름은 바뀌어도 식단은 그대로 보였다
    expect(text()).toContain("비이의빵");
  });

  it("B 가 저장해도 A 의 기록이 B 서버에 들어가지 않는다", async () => {
    await mount(); await login("userA"); await login("userB");
    // 홈의 "감량" 뱃지 = 휴식일 도장 — 그날 기록(화면이 가진 식단 포함)을 통째로 저장한다
    const btn = [...document.querySelectorAll('button,[role="button"],[role="switch"]')].find((b) => b.textContent.trim() === "감량");
    expect(btn).toBeTruthy();
    await act(async () => { btn.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await tick();
    expect(server("userB", "day:" + T).dayType).toBe("rest");
    expect(server("userB", "day:" + T).meals.map((m) => m.n)).toEqual(["비이의빵"]); // 예전: [에이의밥]
    expect(server("userA", "day:" + T).meals).toHaveLength(1);
  });

  it("같은 계정으로 신호가 다시 와도 화면을 새로 만들지 않는다", async () => {
    await mount(); await login("userA");
    const el = document.body.querySelector("#root, div").firstElementChild;
    await login("userA");
    expect(document.body.querySelector("#root, div").firstElementChild).toBe(el);
    expect(text()).toContain("에이의밥");
    expect(window.alert).not.toHaveBeenCalled();
  });
});

describe("이 기기에 남는 기록", () => {
  it("로그인이 저절로 풀린 뒤 B 가 들어오면, 모두 올라간 A 기록은 이 기기에서 지운다(서버는 그대로)", async () => {
    await mount(); await login("userA");
    expect(phoneKeys("userA").length).toBeGreaterThan(2);
    await login(null);
    expect(phoneKeys("userA").length).toBeGreaterThan(2); // 풀린 것만으로는 안 지운다
    await login("userB");
    expect(phoneKeys("userA")).toEqual([]); // 예전: 그대로 남음
    expect(server("userA", "bodylog")).toHaveLength(1);
    expect(window.alert).not.toHaveBeenCalled();
  });

  it("못 올린 A 기록이 있으면 하나도 지우지 않고 알리며, A 가 돌아오면 올라간다", async () => {
    await mount(); await login("userA");
    s.failSet = true;
    await act(async () => { await store.set("day:2026-12-20", { meals: [{ n: "못올린국", ts: 9 }], exercises: [] }); });
    await login(null);
    const before = phoneKeys("userA");
    s.failSet = false;
    await login("userB");
    expect(phoneKeys("userA")).toEqual(before);
    expect(window.alert.mock.calls.flat().join()).toMatch(/못 올린 기록이 1건/);
    expect(server("userB", "day:2026-12-20")).toBeUndefined();
    await login("userA");
    expect(server("userA", "day:2026-12-20").meals[0].n).toBe("못올린국");
    window.alert.mockClear();
    await login("userB"); // 이제 다 올라갔으니 정리
    expect(phoneKeys("userA")).toEqual([]);
    expect(window.alert).not.toHaveBeenCalled();
  });

  it("같은 계정으로 다시 로그인하면 아무것도 지우지 않는다", async () => {
    await mount(); await login("userA");
    const before = phoneKeys("userA");
    await login(null); await login("userA");
    expect(phoneKeys("userA")).toEqual(before);
    expect(text()).toContain("에이의밥");
  });

  it("초대받지 않은 계정으로 잘못 로그인한 것만으로는 A 기록을 지우지 않는다", async () => {
    await mount(); await login("userA");
    s.docs.delete("members/userB");
    await login("userB");
    expect(phoneKeys("userA").length).toBeGreaterThan(2);
  });

  it("이 기능 전에 남은 계정·옛 프로필 기록은 건드리지 않는다(못 올린 것이 있는지 모름)", async () => {
    localStorage.setItem("dt_daniel_bodylog", "[1]");
    await mount(); await login("userA"); await login("userB");
    expect(localStorage.getItem("dt_daniel_bodylog")).toBe("[1]");
  });

  it("재전송 목록이 깨져 읽을 수 없으면 '못 올린 것이 있다'로 보고 지우지 않는다", () => {
    setUserId("userA"); store.enterAccount();
    localStorage.setItem("dt_userA_goals", "{}"); localStorage.setItem("dt_pendingSync_userA", '["day:20');
    setUserId("userB");
    expect(store.enterAccount().kept).toBe(1);
    expect(localStorage.getItem("dt_userA_goals")).toBe("{}");
  });

  it("보내지 않은 복원 값만 남은 계정도 지우지 않는다", async () => {
    setUserId("userA"); s.auth = "userA"; store.enterAccount();
    s.failSet = true;
    store.stage("day:2026-12-10", { meals: [], exercises: [] }, { replace: true });
    _resetStoreMemoryForTests(); setUserId("userA");
    await store.flushPendingSync(); // 대기열에서는 빠지고 "남은 복원"만 남음
    expect(getPending("userA")).toEqual([]);
    setUserId("userB");
    expect(store.enterAccount()).toEqual({ switched: true, kept: 1 });
    expect(localStorage.getItem("dt_userA_day:2026-12-10")).not.toBeNull();
  });
});

describe("묶인 저장소 — 계정이 바뀐 뒤 늦게 끝난 앞사람 화면의 저장", () => {
  beforeEach(() => { setUserId("userA"); s.auth = "userA"; store.enterAccount(); localStorage.setItem("dt_userA_day:2026-12-01", "{}"); });
  const toB = () => { setUserId("userB"); s.auth = "userB"; };

  it("새 계정이 아니라 앞사람 쪽에 남고, 앞사람이 돌아오면 올라간다", async () => {
    const mine = store.forUser("userA");
    toB();
    expect(await mine.set("goals", { weight: 72 })).toBe(false);
    expect(server("userB", "goals")).toBeUndefined();
    expect(getPending("userB")).toEqual([]);
    expect(getPending("userA")).toEqual(["goals"]);
    setUserId("userA"); s.auth = "userA";
    await store.flushPendingSync();
    expect(server("userA", "goals")).toEqual({ weight: 72 });
  });

  it("앞사람 기록을 이미 정리한 뒤의 늦은 저장도 잃지 않고, 돌아왔을 때 서버 이력을 덮지 않는다", async () => {
    const mine = store.forUser("userA");
    toB();
    store.enterAccount();
    expect(phoneKeys("userA")).toEqual([]);
    await mine.set("bodylog", [{ date: "2026-12-21", weight: 70 }]);
    setUserId("userA"); s.auth = "userA";
    await store.flushPendingSync();
    expect(server("userA", "bodylog").map((r) => r.date)).toEqual(["2026-12-01", "2026-12-21"]);
  });

  it("본인이 로그아웃해 지운 뒤에는 늦은 저장도 다시 적지 않는다", async () => {
    const mine = store.forUser("userA");
    logout(); clearLocalUserData("userA");
    await mine.set("goals", { weight: 1 });
    expect(phoneKeys("userA")).toEqual([]);
  });

  it("로그인이 풀린 직후의 저장도 앞사람 쪽 대기열에 남는다", async () => {
    const mine = store.forUser("userA");
    logout();
    await mine.set("day:2026-12-21", { meals: [{ n: "국", ts: 1 }], exercises: [] });
    expect(getPending("userA")).toEqual(["day:2026-12-21"]);
  });

  it("조회·지우기·재전송은 새 계정에 하지 않는다", async () => {
    const mine = store.forUser("userA");
    toB();
    expect(await mine.delete("bodylog")).toBe(false);
    expect(await mine.getAllData()).toEqual({});
    expect(await mine.get("profile")).toBeNull();
    expect(server("userB", "bodylog")).toHaveLength(1);
    expect(Object.keys(mine.getLocalAll())).toEqual(["day:2026-12-01"]);
  });
});
