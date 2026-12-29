// @vitest-environment happy-dom
// 계정이 바뀌면 앞사람 알림 끊기(4걸음 a) — 진짜 App·push.js 와 진짜 서버 함수(api/push-sync)를 잇고,
// 브라우저 구독과 서버 저장소만 흉내 낸다. 고치기 전에는 가 → 나로 바뀐 뒤에도 서버에 가의 알림 주소가 남았다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

vi.hoisted(() => { vi.stubEnv("VITE_VAPID_PUBLIC_KEY", "test-public-key"); }); // push.js 가 불러올 때 읽는다
const s = vi.hoisted(() => ({ expired: null, docs: new Map(), kv: new Map(), uids: new Set(), user: null, fire: null, sub: null, hold: null }));
vi.mock("../firebase.js", () => ({ db: {}, auth: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
  getDoc: async (path) => ({ exists: () => s.docs.has(path), data: () => JSON.parse(s.docs.get(path)) }),
  setDoc: async (path, v) => { s.docs.set(path, JSON.stringify(v)); }, deleteDoc: async (path) => { s.docs.delete(path); },
  getDocs: async () => ({ docs: [], forEach: () => {}, empty: true, size: 0 }),
}));
vi.mock("../auth.js", () => ({
  watchAuth: (cb) => { s.fire = (u) => { s.user = u; return cb(u); }; return () => {}; },
  signInWithGoogle: async () => {}, signOutUser: async () => { await s.fire(null); }, isOwnerEmail: () => false,
  getIdToken: async () => (s.user ? s.user.getIdToken() : null),
}));
vi.mock("../../api/_lib/kv.js", () => ({
  kvConfigured: () => true,
  kv: async (cmd, key, val) => {
    if (cmd === "SET") s.kv.set(key, val);
    if (cmd === "GET") return s.kv.get(key) ?? null;
    if (cmd === "DEL") s.kv.delete(key);
    if (cmd === "SADD") s.uids.add(val);
    if (cmd === "SREM") s.uids.delete(val);
    return null;
  },
}));
vi.mock("../../api/_lib/security.js", async (orig) => ({ ...(await orig()), checkOrigin: () => true, rateLimit: async () => true }));

import App from "../App.jsx";
import { logout, _resetStoreMemoryForTests } from "../store.js";
import handler from "../../api/push-sync.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const SUB = { endpoint: "https://web.push.apple.com/this-phone", keys: { p256dh: "p", auth: "a" } };
const OTHER = { endpoint: "https://web.push.apple.com/other-phone", keys: { p256dh: "p", auth: "a" } };
// Firebase user 는 계정이 바뀐 뒤에도 제 토큰을 낼 수 있다
const user = (uid) => ({ uid, email: uid + "@example.com", displayName: uid, getIdToken: async () => { if (s.expired === uid) throw new Error("expired"); return "tok-" + uid; } });
let phone = 0; // 시험마다 다른 알림 주소 — pushHandoff 가 앱을 켠 동안 주소를 기억한다
const makeSub = () => { const sub = { ...SUB, endpoint: SUB.endpoint + ++phone }; return { toJSON: () => sub, unsubscribe: vi.fn(async () => { s.sub = null; return true; }) }; };
const onServer = (uid) => s.kv.has("push:sub:" + uid) || s.uids.has(uid);
const tick = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const login = async (u) => { await act(async () => { s.fire(u); }); await tick(); };

let root;
const mount = async () => { const div = document.createElement("div"); document.body.appendChild(div); root = createRoot(div); await act(async () => { root.render(<App />); }); };
const unmount = async () => { if (root) await act(async () => { root.unmount(); }); root = null; };

beforeEach(() => {
  document.body.innerHTML = ""; localStorage.clear(); s.docs.clear(); s.kv.clear(); s.uids.clear(); s.user = null; s.expired = null; s.hold = null;
  _resetStoreMemoryForTests(); logout();
  for (const u of ["userA", "userB"]) {
    s.docs.set("members/" + u, JSON.stringify({ ok: 1 }));
    s.docs.set(`users/${u}/data/profile`, JSON.stringify({ value: { name: u, height: 170, age: 40, targetFat: 15, consent: { v: 1, at: "2026-12-01T00:00:00.000Z" } } }));
  }
  s.sub = makeSub();
  const reg = { pushManager: { getSubscription: async () => s.sub } };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve(reg), addEventListener() {}, removeEventListener() {} } });
  window.PushManager = function () {}; window.Notification = window.Notification || function () {};
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).includes("identitytoolkit")) return { ok: true, json: async () => ({ users: [{ localId: JSON.parse(init.body).idToken.replace("tok-", "") }] }) };
    if (url !== "/api/push-sync") return { ok: true, json: async () => ({ entries: [] }) };
    const body = JSON.parse(init.body);
    if (body.enabled === false && s.hold) await s.hold;
    const res = { code: 0, setHeader() {}, status(c) { this.code = c; return this; }, json() { return this; }, end() { return this; } };
    await handler({ method: "POST", headers: {}, body }, res);
    return { ok: res.code === 200 };
  }));
  window.alert = vi.fn(); window.confirm = vi.fn(() => true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { await unmount(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("로그아웃 버튼 없이 계정 가 → 나", () => {
  it("가의 알림 주소를 서버에서 지우고, 이 기기는 나의 것으로 올린다", async () => {
    await mount(); await login(user("userA"));
    expect(onServer("userA")).toBe(true);
    await login(user("userB"));
    expect(onServer("userA")).toBe(false);
    expect(onServer("userB")).toBe(true);
    expect(s.sub).not.toBeNull();
  });

  it("로그인이 저절로 풀렸다가 나로 들어와도 지운다", async () => {
    await mount(); await login(user("userA")); await login(null);
    expect(onServer("userA")).toBe(true); // 풀린 것만으로는 끊지 않는다 — 같은 사람이 돌아올 수 있다
    await login(user("userB"));
    expect(onServer("userA")).toBe(false);
  });

  it("같은 계정으로 신호가 다시 오면 끊지 않는다", async () => {
    await mount(); await login(user("userA")); await login(user("userA"));
    expect(onServer("userA")).toBe(true);
  });

  it("앞 계정의 로그인이 만료돼 서버에서 못 지우면 이 기기의 알림 주소를 없앤다", async () => {
    await mount(); await login(user("userA"));
    const old = s.sub; s.expired = "userA";
    await login(user("userB"));
    expect(old.unsubscribe).toHaveBeenCalledTimes(1); // 서버에 남은 주소는 죽은 주소 — 다음 발송 때 크론이 지운다
    expect(onServer("userB")).toBe(false);            // 죽은 주소를 나의 이름으로 올리지도 않는다
  });

  it("앱을 껐다 켠 사이에 바뀌었으면 이 기기의 알림 주소를 없앤다", async () => {
    await mount(); await login(user("userA")); await unmount();
    const old = s.sub;
    await mount(); await login(user("userB"));
    expect(old.unsubscribe).toHaveBeenCalledTimes(1);
    expect(onServer("userB")).toBe(false);
  });

  it("앱을 껐다 켜도 같은 계정이면 알림은 그대로다", async () => {
    await mount(); await login(user("userA")); await unmount();
    const old = s.sub;
    await mount(); await login(user("userA"));
    expect(old.unsubscribe).not.toHaveBeenCalled();
    expect(onServer("userA")).toBe(true);
  });

  it("이 기기에 알림이 없으면 앞 계정의 다른 기기 알림을 건드리지 않는다", async () => {
    s.sub = null;
    s.kv.set("push:sub:userA", JSON.stringify(OTHER)); s.uids.add("userA");
    await mount(); await login(user("userA")); await login(user("userB"));
    expect(onServer("userA")).toBe(true);
  });

  it("지우는 중에 앞 계정이 돌아오면, 늦게 끝난 지우기가 새로 올린 주소를 지우지 않는다", async () => {
    await mount(); await login(user("userA"));
    let release; s.hold = new Promise((r) => { release = r; });
    await login(user("userB")); await login(user("userA"));
    release(); await tick();
    expect(onServer("userA")).toBe(true);
    expect(s.sub).not.toBeNull();
  });

  // 독립 감사 F1 — 고치기 전에는 돌아온 가의 주소가 없어져, 안내 없이 가의 밤 8시 알림이 멈췄다
  it("가 → 나 → 가로 돌아왔는데 나를 서버에서 못 지워도, 가의 알림은 그대로 온다", async () => {
    await mount(); await login(user("userA"));
    const old = s.sub;
    await login(user("userB")); s.expired = "userB";
    await login(user("userA"));
    expect(old.unsubscribe).not.toHaveBeenCalled();
    expect(onServer("userA")).toBe(true);
  });

  it("지우는 중에 앞 계정이 돌아오고 그 지우기가 실패해도, 주소를 없애지 않는다", async () => {
    await mount(); await login(user("userA"));
    const old = s.sub;
    let fail; s.hold = new Promise((_, rej) => { fail = rej; });
    await login(user("userB")); await login(user("userA"));
    fail(new Error("offline")); await tick();
    expect(old.unsubscribe).not.toHaveBeenCalled();
    expect(onServer("userA")).toBe(true);
  });

  it("지우기를 시작하기 전에 앞 계정이 돌아왔으면, 지우기 요청을 보내지 않는다", async () => {
    await mount(); await login(user("userA"));
    await act(async () => { s.fire(user("userB")); s.fire(user("userA")); }); await tick();
    const dropped = fetch.mock.calls.filter(([url]) => url === "/api/push-sync").map(([, init]) => JSON.parse(init.body)).filter((b) => b.enabled === false).map((b) => b.uid);
    expect(dropped).not.toContain("userA");
    expect(onServer("userA")).toBe(true);
  });
});
