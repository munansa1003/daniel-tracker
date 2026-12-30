// @vitest-environment happy-dom
// 친구의 동의·안내·탈퇴(4걸음 d). 진짜 App·store·auth·push·shareLink 와 진짜 서버 함수(push-sync·share-revoke)를 잇고,
// Firestore·Firebase Auth·서버 저장소(KV)만 흉내 낸다. 가짜 Firestore 는 규칙대로 거절한다 — memberDelete 가 새 규칙(4걸음 e) 게시 전/후.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

const s = vi.hoisted(() => ({
  docs: new Map(), kv: new Map(), uids: new Set(), auth: { currentUser: null }, fire: null, log: [],
  memberDelete: false,  // true = 규칙 정리(4e) 뒤
  netDown: false, failDelete: null, needLogin: 0, popup: null, kvDown: false,
  cached: false,        // true = 읽기가 기기 캐시로만 답한다
  stuck: false, unsent: new Set(), // stuck = 지우기 요청이 서버에 못 가고 밀린다(읽기는 된다)
}));
const denied = (what) => Object.assign(new Error("permission-denied " + what), { code: "permission-denied" });
vi.mock("../firebase.js", () => ({ db: {}, auth: s.auth }));
vi.mock("firebase/firestore", () => {
  const guard = (path, op) => {
    if (s.netDown) throw new Error("offline");
    const uid = s.auth.currentUser?.uid;
    if (path.startsWith("members/")) { if (path !== "members/" + uid || (op === "delete" && !s.memberDelete)) throw denied(path); return; }
    if (path.startsWith("users/_shared/")) { if (op !== "read") throw denied(path); return; }
    if (!uid || !path.startsWith(`users/${uid}/data`) || !s.docs.has("members/" + uid)) throw denied(path);
  };
  // 진짜 SDK 처럼: 지우기가 밀려 있으면 그 문서를 뺀 채 "서버의 답, 밀린 쓰기 없음"이라고 돌려준다(에뮬레이터로 확인)
  const has = (path) => !s.cached && s.docs.has(path) && !s.unsent.has(path);
  const metadata = () => ({ fromCache: s.cached, hasPendingWrites: false });
  const getDoc = async (path) => { guard(path, "read"); return { exists: () => has(path), data: () => JSON.parse(s.docs.get(path)), metadata: metadata() }; };
  // 바로 아래 문서만 준다 — 사진(photos/items)은 따로 읽어야 나온다
  const getDocs = async (path) => {
    guard(path, "read"); s.log.push("read " + path);
    const docs = [...s.docs.keys()].filter((k) => has(k) && k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")).map((k) => ({ id: k.slice(path.length + 1), data: () => JSON.parse(s.docs.get(k)) }));
    return { docs, forEach: (fn) => docs.forEach(fn), empty: !docs.length, size: docs.length, metadata: metadata() };
  };
  const serverOnly = (read) => async (path) => { if (s.cached) throw new Error("unavailable"); return read(path); };
  return {
    getDoc, getDocs, getDocFromServer: serverOnly(getDoc), getDocsFromServer: serverOnly(getDocs),
    waitForPendingWrites: () => (s.unsent.size ? new Promise(() => {}) : Promise.resolve()),
    doc: (_db, ...p) => p.join("/"), collection: (_db, ...p) => p.join("/"),
    setDoc: async (path, v) => { guard(path, "write"); s.docs.set(path, JSON.stringify(v)); s.log.push("set " + path); },
    deleteDoc: async (path) => { guard(path, "delete"); if (s.failDelete?.(path)) throw new Error("unavailable"); if (s.stuck) { s.unsent.add(path); return new Promise(() => {}); } s.docs.delete(path); s.log.push("del " + path); },
  };
});
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class { setCustomParameters() {} },
  onAuthStateChanged: (_a, cb) => { s.fire = async (u) => { s.auth.currentUser = u; await cb(u); }; return () => {}; },
  getRedirectResult: async () => null, signInWithPopup: async () => {}, signInWithRedirect: async () => {},
  signOut: async () => { s.log.push("signOut"); await s.fire(null); },
  deleteUser: async (u) => {
    if (s.needLogin > 0) { s.needLogin--; throw Object.assign(new Error("old"), { code: "auth/requires-recent-login" }); }
    s.log.push("deleteUser " + u.uid); await s.fire(null);
  },
  reauthenticateWithPopup: async () => { s.log.push("reauth"); if (s.popup) throw Object.assign(new Error("p"), { code: s.popup }); },
  reauthenticateWithRedirect: async () => { s.log.push("redirect"); return new Promise(() => {}); }, // 페이지가 넘어가므로 끝나지 않는다
}));
vi.mock("../../api/_lib/kv.js", () => ({
  kvConfigured: () => true,
  kv: async (cmd, key, val) => {
    if (s.kvDown) throw new Error("kv");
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
import store, { saveProgressPhoto, logout, clearLocalUserData, eraseServerRecords, eraseRevivedRecords, _resetStoreMemoryForTests } from "../store.js";
import { OWNER_EMAIL } from "../auth.js";
import { CONSENT_CHECKS, CONSENT_BRIEF, PRIVACY_NOTICE, CONSENT_VERSION, needsConsent } from "../consentText.js";
import { readWithdraw } from "../withdraw.js";
import { today } from "../utils.js";
import pushSync from "../../api/push-sync.js";
import shareRevoke from "../../api/share-revoke.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const TOKEN = "a".repeat(32);
const CONSENT = { v: 1, at: "2026-12-01T00:00:00.000Z" };
const PROFILE = { name: "예시", plan: "std", sex: "f", startWeight: 55, height: 160, age: 30, color: "#4a8fc9", consent: CONSENT };
const user = (uid, email = uid + "@example.com") => ({ uid, email, displayName: "", getIdToken: async () => "tok-" + uid });
const put = (uid, key, value) => s.docs.set(`users/${uid}/data/${key}`, JSON.stringify({ value }));
const value = (uid, key) => { const v = s.docs.get(`users/${uid}/data/${key}`); return v && JSON.parse(v).value; };
const records = (uid) => [...s.docs.keys()].filter((k) => k.startsWith(`users/${uid}/`));
const phone = (uid) => Object.keys(localStorage).filter((k) => k.includes(uid));
const text = () => document.body.textContent;
const btn = (t) => [...document.querySelectorAll("button, [role=button]")].reverse().find((b) => b.textContent === t || b.getAttribute("aria-label") === t);
const tick = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const press = async (t) => { const b = btn(t); expect(b, `버튼 "${t}"`).toBeTruthy(); await act(async () => { b.click(); }); await tick(); };
const login = async (u) => { await act(async () => { s.fire(u); }); await tick(); };
const boxes = () => [...document.querySelectorAll("input[type=checkbox]")];
const type = (sel, v) => act(async () => {
  const i = document.querySelector(sel);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(i, v);
  i.dispatchEvent(new Event("input", { bubbles: true }));
});

let root;
const close = async () => { if (root) await act(async () => { root.unmount(); }); root = null; };
// 앱을 (다시) 켠다. 다시 켜면 메모리는 비고 폰 저장소만 남는다
const open = async (u) => {
  await close(); _resetStoreMemoryForTests();
  const div = document.createElement("div"); document.body.replaceChildren(div); root = createRoot(div);
  await act(async () => { root.render(<App />); });
  if (u !== undefined) await login(u);
};

beforeEach(() => {
  localStorage.clear(); s.docs.clear(); s.kv.clear(); s.uids.clear(); s.log.length = 0;
  Object.assign(s, { memberDelete: false, netDown: false, failDelete: null, needLogin: 0, popup: null, kvDown: false, cached: false, stuck: false });
  s.unsent.clear();
  s.auth.currentUser = null; _resetStoreMemoryForTests(); logout();
  s.docs.set("members/friend", JSON.stringify({ code: "x", email: "friend@example.com" }));
  s.docs.set("members/other", JSON.stringify({ code: "y", email: "other@example.com" }));
  vi.stubGlobal("fetch", vi.fn(async (url, init) => {
    if (String(url).includes("identitytoolkit")) return { ok: true, json: async () => ({ users: [{ localId: JSON.parse(init.body).idToken.replace("tok-", "") }] }) };
    const handler = { "/api/push-sync": pushSync, "/api/share-revoke": shareRevoke }[url];
    if (!handler) return { ok: true, json: async () => ({ entries: [] }) };
    if (s.netDown) throw new Error("offline");
    s.log.push(url);
    const res = { code: 0, setHeader() {}, status(c) { this.code = c; return this; }, json() { return this; }, end() { return this; } };
    await handler({ method: "POST", headers: {}, body: JSON.parse(init.body) }, res);
    return { ok: res.code === 200 };
  }));
  window.alert = vi.fn(); window.confirm = vi.fn(() => true);
  URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = () => {};
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { await close(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("동의 화면", () => {
  it("새 친구: 두 칸을 다 눌러야 넘어가고, 동의는 가입 화면이 저장할 때 프로필에 함께 들어간다", async () => {
    await open(user("friend"));
    for (const line of CONSENT_BRIEF) expect(text()).toContain(line);
    expect(CONSENT_BRIEF.length).toBeLessThanOrEqual(5);
    expect(text()).not.toContain("프로필 설정");
    expect(text()).not.toContain("모두 동의");
    expect(boxes().map((b) => b.checked)).toEqual([false, false]);
    const go = () => btn("동의하고 시작").disabled;
    expect(go()).toBe(true);
    await act(async () => { boxes()[0].click(); }); expect(go()).toBe(true);
    await act(async () => { boxes()[0].click(); boxes()[1].click(); }); expect(go()).toBe(true); // 하나만은 어느 쪽이든 안 된다
    await act(async () => { boxes()[0].click(); }); expect(go()).toBe(false);
    await press("동의하고 시작");
    expect(text()).toContain("프로필 설정");
    expect(value("friend", "profile")).toBeUndefined(); // 아직 프로필이 없다

    await type("#setup-name", "예시"); await press("여성");
    await type("#setup-height", "160"); await type("#setup-age", "30"); await type("#setup-startWeight", "55");
    await press("시작하기");
    expect(value("friend", "profile")).toMatchObject({ name: "예시", plan: "std", consent: { v: CONSENT_VERSION } });
    expect(Number.isNaN(Date.parse(value("friend", "profile").consent.at))).toBe(false);
    expect(text()).toContain("목표 1,435 kcal");
    await open(user("friend"));
    expect(text()).toContain("목표 1,435 kcal"); // 다시 묻지 않는다
  });

  it("이미 가입한 친구: 한 번 묻고, 나머지 프로필은 그대로 둔 채 저장한다", async () => {
    const { consent: _c, ...old } = PROFILE;
    put("friend", "profile", old);
    await open(user("friend"));
    expect(btn("메뉴")).toBeUndefined();
    for (const b of boxes()) await act(async () => { b.click(); });
    await press("동의하고 시작");
    expect(btn("메뉴")).toBeTruthy();
    expect(value("friend", "profile")).toEqual({ ...old, consent: { v: 1, at: expect.any(String) } });
  });

  it("안내가 바뀌면(번호가 오르면) 다시 묻는다. 운영자와 지금 안내에 동의한 사람에게는 안 묻는다", () => {
    expect(needsConsent(PROFILE, false)).toBe(false);
    expect(needsConsent({ ...PROFILE, consent: { v: CONSENT_VERSION - 1 } }, false)).toBe(true);
    for (const p of [null, {}, { consent: true }, { consent: { v: "?" } }]) { expect(needsConsent(p, false)).toBe(true); expect(needsConsent(p, true)).toBe(false); }
  });

  it("동의한 친구는 바로 앱이 열린다", async () => {
    put("friend", "profile", PROFILE);
    await open(user("friend"));
    expect(btn("메뉴")).toBeTruthy();
    expect(s.log.filter((l) => l.startsWith("set ") && l.endsWith("/profile"))).toEqual([]);
  });

  it("자세히 보기는 같은 화면에서 안내 글 전체를 펼친다", async () => {
    await open(user("friend"));
    expect(text()).not.toContain(PRIVACY_NOTICE[0].body);
    await press("자세히 보기");
    for (const p of PRIVACY_NOTICE) { expect(text()).toContain(p.title); expect(text()).toContain(p.body); }
    expect(text()).toContain(CONSENT_CHECKS[0].text);
  });

  it("동의하지 않으면 로그아웃만 된다", async () => {
    await open(user("friend"));
    expect(text()).toContain("동의하지 않으면 앱을 쓸 수 없어요");
    await press("로그아웃");
    expect(text()).toContain("Google로 계속하기");
    expect(records("friend")).toEqual([]);
  });

  it("앞사람의 동의가 다음 사람에게 넘어가지 않는다", async () => {
    await open(user("friend"));
    for (const b of boxes()) await act(async () => { b.click(); });
    await press("동의하고 시작");
    await login(user("other"));
    expect(boxes().map((b) => b.checked)).toEqual([false, false]);
  });
});

describe("운영자에게는 없다", () => {
  it("동의를 묻지 않고, 설정에 안내·탈퇴 줄이 없고, 탈퇴 표시가 있어도 앱이 열린다", async () => {
    s.docs.set("members/owner", "{}"); put("owner", "profile", { name: "운영", height: 178, age: 42, targetFat: 15 });
    localStorage.setItem("dt_withdraw_owner", '{"left":[]}');
    await open(user("owner", OWNER_EMAIL));
    await press("메뉴"); await press("설정 / 데이터");
    for (const t of ["목표", "자주 사용", "내 DB", "데이터", "알림"]) { await press(t); expect(btn("탈퇴하기")).toBeUndefined(); expect(btn("개인정보 안내 다시 보기")).toBeUndefined(); }
    expect(value("owner", "profile")).not.toHaveProperty("consent");
  });
});

// 친구 한 사람의 기록을 채운다. 옆 사람(other) 것은 하나도 건드리면 안 된다
const fill = () => {
  put("friend", "profile", PROFILE);
  put("friend", "goals", { mode: "cut", shareLink: { token: TOKEN, expiresAt: Date.now() + 3600e3 } });
  put("friend", "bodylog", [{ date: today(), weight: 55, muscle: 20, fatPct: 28 }]);
  put("friend", "custom-foods", [{ n: "내음식", k: 1 }]);
  for (let i = 0; i < 45; i++) put("friend", "day:2026-10-" + String(i).padStart(2, "0"), { meals: [], exercises: [] });
  for (const id of ["p1", "p2"]) s.docs.set("users/friend/data/photos/items/" + id, JSON.stringify({ date: today(), img: "x" }));
  put("other", "profile", { ...PROFILE, name: "옆사람" }); s.docs.set("users/other/data/photos/items/q", "{}");
  for (const u of ["friend", "other"]) { s.kv.set("push:sub:" + u, "{}"); s.kv.set("push:state:" + u, '{"lastRecordDate":"2026-12-01"}'); s.uids.add(u); }
  s.kv.set("share:" + TOKEN, JSON.stringify({ uid: "friend", pkg: "글" }));
};
const startWithdraw = async () => {
  await press("메뉴"); await press("설정 / 데이터"); await press("탈퇴하기");
  await type("#withdraw-word", " 탈퇴 "); await press("모두 지우고 탈퇴");
};
const untouched = () => { expect(records("other")).toHaveLength(2); expect(s.kv.has("push:sub:other")).toBe(true); expect(s.kv.has("push:state:other")).toBe(true); expect(s.docs.has("members/other")).toBe(true); };

describe("설정의 안내와 탈퇴 창", () => {
  it("안내를 다시 볼 수 있고, '탈퇴'라고 적기 전에는 지우기가 켜지지 않는다. 내려받기는 지금 백업과 같다", async () => {
    fill(); await open(user("friend"));
    await press("메뉴"); await press("설정 / 데이터"); await press("개인정보 안내 다시 보기");
    expect(text()).toContain(PRIVACY_NOTICE[2].body);
    await press("닫기"); await press("탈퇴하기");
    expect(text()).toContain("되돌릴 수 없어요");
    expect(btn("모두 지우고 탈퇴").disabled).toBe(true);
    await type("#withdraw-word", "탈"); expect(btn("모두 지우고 탈퇴").disabled).toBe(true);
    await press("내 기록 내려받기");
    const backup = JSON.parse(await URL.createObjectURL.mock.calls[0][0].text());
    expect(backup.data.bodylog).toHaveLength(1);
    await type("#withdraw-word", "탈퇴".normalize("NFD")); // 맥 자판에서 나뉜 글자로 들어와도
    expect(btn("모두 지우고 탈퇴").disabled).toBe(false);
    await press("닫기"); await press("탈퇴하기");
    expect(btn("모두 지우고 탈퇴").disabled).toBe(true); // 닫았다 열면 처음부터
    expect(records("friend").length).toBeGreaterThan(40);
  });
});

describe("탈퇴", () => {
  it("새 규칙 게시 전: 차례대로 모두 지운다. 회원 표시는 규칙이 막아 남고, 끝 화면이 운영자가 지운다고 알린다", async () => {
    fill(); await open(user("friend"));
    s.log.length = 0;
    await startWithdraw();
    expect(records("friend")).toEqual([]);
    expect(s.kv.has("push:sub:friend")).toBe(false); expect(s.kv.has("push:state:friend")).toBe(false); expect(s.uids.has("friend")).toBe(false);
    expect(JSON.parse(s.kv.get("share:" + TOKEN))).toMatchObject({ revoked: true });
    expect(phone("friend")).toEqual([]);
    expect(localStorage.getItem("dt_currentUser")).toBeNull();
    expect(text()).toContain("탈퇴가 끝났어요"); expect(text()).toContain("로그인 계정도 지웠어요");
    expect(text()).toContain("회원 표시(가입한 메일 주소와 초대 코드)는 못 지웠어요. 운영자가 지웁니다");
    expect(text()).not.toContain("알림용 기록은 못"); expect(text()).not.toContain("공유 링크는 못");
    const at = (x) => s.log.findIndex((l) => l.startsWith(x));
    expect(at("/api/push-sync")).toBeLessThan(at("/api/share-revoke"));
    expect(at("/api/share-revoke")).toBeLessThan(at("del users/friend"));
    expect(at("deleteUser friend")).toBe(s.log.length - 1);
    untouched();
    await press("처음 화면으로");
    expect(text()).toContain("Google로 계속하기");
  });

  it("새 규칙 게시 뒤: 기록 다음에 회원 표시도 지우고, 그 뒤로는 기록을 읽으러 가지 않고, 남은 것이 없다고 끝낸다", async () => {
    fill(); s.memberDelete = true; await open(user("friend")); s.log.length = 0; await startWithdraw();
    expect(s.docs.has("members/friend")).toBe(false); expect(records("friend")).toEqual([]);
    const at = s.log.indexOf("del members/friend");
    expect(s.log.slice(0, at).at(-1)).toMatch(/^read users\/friend/); // 빈 것을 본 바로 다음에
    expect(s.log.slice(at + 1)).toEqual(["deleteUser friend"]);
    expect(text()).toContain("탈퇴가 끝났어요"); expect(text()).not.toContain("운영자가 지웁니다");
    untouched();
  });

  it("알림 주소와 공유 링크를 못 지워도 끝까지 가고 알린다", async () => {
    fill(); await open(user("friend")); s.kvDown = true; await startWithdraw();
    expect(text()).toContain("알림 주소와 알림용 기록은 못 지웠어요"); expect(text()).toContain("AI 공유 링크는 못 지웠어요");
    expect(records("friend")).toEqual([]);
  });

  it("서버에 닿지 못하면 시작하지 않고 앱으로 돌아온다", async () => {
    fill(); await open(user("friend")); const n = records("friend").length;
    s.netDown = true; await startWithdraw();
    expect(text()).toContain("아직 지운 것은 없어요"); expect(readWithdraw("friend")).toBeNull();
    s.netDown = false; await press("앱으로 돌아가기");
    expect(btn("메뉴")).toBeTruthy(); expect(records("friend")).toHaveLength(n); expect(s.kv.has("push:sub:friend")).toBe(true);
  });

  it("기록을 다 못 지우면 멈춘다 — 이 기기의 사본과 로그인 계정은 그대로. 다시 시도하면 끝난다", async () => {
    fill(); await open(user("friend"));
    s.failDelete = (p) => p.endsWith("day:2026-10-30"); await startWithdraw();
    expect(text()).toContain("다 지우지 못했어요");
    expect(s.log.some((l) => l.startsWith("deleteUser") || l === "signOut")).toBe(false);
    expect(localStorage.getItem("dt_friend_bodylog")).not.toBeNull();
    s.failDelete = null; await press("다시 시도");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]);
  });

  it("사진을 못 지워도 멈춘다", async () => {
    fill(); await open(user("friend")); s.failDelete = (p) => p.includes("/photos/"); await startWithdraw();
    expect(text()).toContain("다 지우지 못했어요"); expect(phone("friend").length).toBeGreaterThan(1);
  });

  it("도중에 닫았다 열면 이어서 지우는 화면이 뜨고, 누르기 전에는 지우지도 되살리지도 않는다", async () => {
    fill(); await open(user("friend"));
    s.failDelete = (p) => p.endsWith("day:2026-10-30"); await startWithdraw();
    s.docs.delete("users/friend/data/profile"); // 서버의 프로필은 이미 지워졌고 폰에는 남아 있다
    s.failDelete = null; const n = records("friend").length; s.log.length = 0;
    await open(user("friend"));
    expect(text()).toContain("탈퇴가 끝나지 않았어요");
    expect(records("friend")).toHaveLength(n); expect(s.log).toEqual([]);
    await press("이어서 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]); expect(phone("friend")).toEqual([]);
  });

  it("나중에 하기로 로그아웃했다가 들어와도 이어진다", async () => {
    fill(); await open(user("friend")); s.failDelete = () => true; await startWithdraw();
    await press("나중에 하기(로그아웃)");
    expect(text()).toContain("Google로 계속하기");
    await login(user("friend"));
    expect(text()).toContain("탈퇴가 끝나지 않았어요");
  });

  it("하다 만 탈퇴가 있는 기기에 다른 사람이 들어오면 그 사람의 앱이 열린다", async () => {
    fill(); await open(user("friend")); s.failDelete = () => true; await startWithdraw();
    await login(user("other"));
    expect(btn("메뉴")).toBeTruthy(); expect(text()).toContain("옆사람"); untouched();
  });

  it("지우는 사이 늦게 온 저장이 기록을 되살리지 않는다", async () => {
    fill(); await open(user("friend"));
    const mine = store.forUser("friend");
    localStorage.setItem("dt_pendingSync_friend", '["bodylog"]');
    await act(async () => { await eraseServerRecords("friend"); });
    expect(await mine.set("day:" + today(), { meals: [], exercises: [] })).toBe(false);
    await mine.flushPendingSync(); await mine.get("profile");
    expect(await saveProgressPhoto({ date: today(), ts: 1, img: "x" })).toBeNull();
    expect(records("friend")).toEqual([]);
  });
});

// "다 지웠다"는 서버가 직접 준 답으로만 본다(감사 #146 U1)
describe("서버의 답만 믿는다", () => {
  // 기다림의 끝(10초·20초·60초)을 앞당긴다
  const hurry = () => { const real = globalThis.setTimeout; vi.spyOn(globalThis, "setTimeout").mockImplementation((f, ms, ...a) => real(f, ms >= 1000 ? 5 : ms, ...a)); };
  const wait = async () => { for (let i = 0; i < 6; i++) { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); } };
  const arrive = () => { s.stuck = false; for (const p of s.unsent) s.docs.delete(p); s.unsent.clear(); };

  it("지우기 요청이 밀려 있으면, 다시 시도해도 끝났다고 하지 않고 계정도 지우지 않는다. 서버에 닿은 뒤에야 끝난다", async () => {
    fill(); await open(user("friend")); hurry();
    s.stuck = true; await startWithdraw(); await wait();
    expect(text()).toContain("다 지우지 못했어요");
    for (const k of records("friend")) s.unsent.add(k); // 모든 지우기가 밀려, 읽으면 빈 목록으로 보인다
    await press("다시 시도"); await wait();
    expect(text()).toContain("다 지우지 못했어요"); expect(records("friend").length).toBeGreaterThan(40);
    expect(s.log.some((l) => l.startsWith("deleteUser"))).toBe(false); expect(localStorage.getItem("dt_friend_bodylog")).not.toBeNull();
    arrive(); await press("다시 시도"); await wait();
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]);
  });

  it("회원 표시 지우기가 밀려 있으면 '이미 없다'고 보지 않는다", async () => {
    fill(); await open(user("friend")); hurry();
    s.unsent.add("members/friend");
    expect(await eraseRevivedRecords("friend")).toBe(false);
    expect(records("friend").length).toBeGreaterThan(40);
  });

  it("기기 캐시의 빈 답은 '다 지움'도 '회원 표시 없음'도 아니다", async () => {
    fill(); await open(user("friend")); s.cached = true;
    expect(await eraseServerRecords("friend")).toBe(false);
    expect(await eraseRevivedRecords("friend")).toBe(false);
    await startWithdraw();
    expect(text()).toContain("아직 지운 것은 없어요"); expect(readWithdraw("friend")).toBeNull();
  });
});

// 다른 기기가 앱을 열면 그 기기의 사본이 서버로 다시 올라온다(감사 #146 F1) — 회원 표시가 남아 규칙이 받아 준다
describe("다른 기기가 되살린 기록", () => {
  const revive = () => { put("friend", "profile", PROFILE); put("friend", "bodylog", [{ date: today(), weight: 55 }]); s.docs.set("users/friend/data/photos/items/p9", "{}"); };

  it("다른 기기는 앱을 열기만 해도 기록을 다시 올린다(이 문제가 생기는 길)", async () => {
    fill(); await open(user("friend")); await close();
    for (const k of records("friend")) s.docs.delete(k);
    await open(user("friend"));
    expect(records("friend")).toContain("users/friend/data/profile");
  });

  it("새 규칙 게시 뒤: 탈퇴가 끝나면 다른 기기의 쓰기를 규칙이 거절해 아무것도 되살아나지 않는다", async () => {
    fill(); s.memberDelete = true; await open(user("friend"));
    const copy = Object.entries({ ...localStorage }); // 다른 기기에 남은 사본
    await startWithdraw(); expect(text()).toContain("탈퇴가 끝났어요");
    for (const [k, v] of copy) localStorage.setItem(k, v);
    localStorage.setItem("dt_pendingSync_friend", '["bodylog"]');
    await open(user("friend"));
    expect(btn("메뉴")).toBeUndefined(); // 초대 코드 화면
    await store.set("bodylog", [{ date: today(), weight: 55 }]); await store.flushPendingSync(); await store.get("profile");
    expect(records("friend")).toEqual([]);
  });

  it("계정만 남긴 뒤 되살아난 기록은 '계정 지우기' 때 다시 지우고 나서 계정을 지운다", async () => {
    fill(); await open(user("friend")); s.needLogin = 9; await startWithdraw(); await press("그냥 로그아웃");
    revive(); s.needLogin = 0; s.log.length = 0;
    await press("처음 화면으로"); await login(user("friend")); await press("계정 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]);
    expect(s.log.filter((l) => l.startsWith("del users/friend"))).toHaveLength(3);
    expect(s.log.at(-1)).toBe("deleteUser friend");
    untouched();
  });

  it("다시 로그인하는 사이 되살아나도 지운다", async () => {
    fill(); await open(user("friend")); s.needLogin = 1; await startWithdraw();
    revive(); await press("다시 로그인하고 계정 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]);
  });

  it("되살아난 기록을 못 지우면 계정을 지우지 않는다. 다시 시도하면 끝난다", async () => {
    fill(); await open(user("friend")); s.needLogin = 1; await startWithdraw();
    revive(); s.failDelete = (p) => p.endsWith("bodylog"); await press("다시 로그인하고 계정 지우기");
    expect(text()).toContain("다 지우지 못했어요"); expect(s.log.some((l) => l.startsWith("deleteUser"))).toBe(false);
    s.failDelete = null; await press("다시 시도");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]);
  });

  it("회원 표시도 지울 수 있는 규칙에서는, 이어서 할 때 표시보다 되살아난 기록을 먼저 지운다", async () => {
    fill(); s.memberDelete = true; localStorage.setItem("dt_withdraw_friend", '{"left":[],"records":true}');
    await open(user("friend")); await press("이어서 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(records("friend")).toEqual([]); expect(s.docs.has("members/friend")).toBe(false);
  });

  it("회원 표시를 지운 뒤 닫혔어도(기록을 읽을 수 없다) 막히지 않고 끝난다", async () => {
    s.docs.delete("members/friend"); localStorage.setItem("dt_withdraw_friend", '{"left":[],"records":true}');
    await open(user("friend")); await press("이어서 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(s.log.at(-1)).toBe("deleteUser friend");
  });
});

describe("로그인 계정 지우기", () => {
  it("로그인한 지 오래됐으면 다시 로그인한 뒤 지운다. 창을 닫으면 그대로 기다린다", async () => {
    fill(); await open(user("friend")); s.needLogin = 1; await startWithdraw();
    expect(text()).toContain("로그인 계정만 남았어요"); expect(records("friend")).toEqual([]);
    expect(phone("friend")).toEqual(["dt_withdraw_friend"]);
    s.popup = "auth/popup-closed-by-user"; await press("다시 로그인하고 계정 지우기");
    expect(text()).toContain("로그인 창이 닫혔어요");
    s.popup = null; await press("다시 로그인하고 계정 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(s.log.at(-1)).toBe("deleteUser friend"); expect(phone("friend")).toEqual([]);
  });

  it("다시 로그인해도 안 되면 로그아웃하고 운영자가 지운다고 알린다", async () => {
    fill(); await open(user("friend")); s.needLogin = 9; await startWithdraw();
    await press("다시 로그인하고 계정 지우기");
    expect(text()).toContain("로그인 계정은 운영자가 지웁니다"); expect(s.auth.currentUser).toBeNull();
    // 같은 계정으로 다시 들어오면 새로 가입시키지 않고, 계정만 마저 지운다
    s.needLogin = 0; await press("처음 화면으로"); await login(user("friend"));
    expect(text()).toContain("지난번에 기록은 모두 지웠어요");
    await press("계정 지우기");
    expect(text()).toContain("탈퇴가 끝났어요"); expect(phone("friend")).toEqual([]);
  });

  it("팝업이 막힌 기기는 페이지를 옮겨 로그인하고, 돌아오면 이어진다", async () => {
    fill(); await open(user("friend")); s.needLogin = 1; s.popup = "auth/popup-blocked"; await startWithdraw();
    await press("다시 로그인하고 계정 지우기");
    expect(s.log.at(-1)).toBe("redirect"); expect(s.log).not.toContain("signOut");
    await open(user("friend")); await press("계정 지우기");
    expect(text()).toContain("탈퇴가 끝났어요");
  });
});

it("로그아웃 때 지우는 목록에 탈퇴 표시가 들어 있다", () => {
  localStorage.setItem("dt_withdraw_friend", "{}"); clearLocalUserData("friend");
  expect(phone("friend")).toEqual([]);
});
