// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 5 "사용자 늘리기 전" — #20 초대받지 않은 계정의 공유 링크 · #21 로그아웃 뒤 남는 기록
// · #23 서비스워커 없을 때 로그아웃 멈춤 (#19·#22 화면 쪽은 before-users-app.test.jsx)
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => path.join("/"), getDoc: vi.fn(), setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(), collection: vi.fn(), getDocs: vi.fn(),
}));
vi.mock("../auth.js", () => ({ getIdToken: async () => "tok" }));

import store, { setUserId, clearLocalUserData, unsentCount, _resetStoreMemoryForTests } from "../store.js";
import { addPending } from "../syncQueue.js";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });

describe("#21 로그아웃 때 이 기기의 내 기록 지우기", () => {
  beforeEach(() => { localStorage.clear(); _resetStoreMemoryForTests(); setUserId("u1"); });

  it("내 기록·대기열·삭제 흔적·이전 표시·미룸 키를 지우고, 남의 기록과 공용 캐시는 남긴다", () => {
    localStorage.setItem("dt_u1_bodylog", "[]");
    localStorage.setItem("dt_u1_day:2026-12-18", "{}");
    localStorage.setItem("dt_u1_member", "1");
    localStorage.setItem("dt_pendingSync_u1", "[]");
    localStorage.setItem("dt_tombstones_u1", "{}");
    localStorage.setItem("dt_migrated_u1", "1");
    localStorage.setItem("dt_tdeeSnooze_u1", "x");
    localStorage.setItem("dt_u2_bodylog", "[1]");
    localStorage.setItem("dt_u10_bodylog", "[2]"); // 앞부분이 같은 다른 계정
    localStorage.setItem("dt_shared_foods", "[]");
    expect(clearLocalUserData("u1")).toBe(7);
    expect(Object.keys(localStorage).sort()).toEqual(["dt_currentUser", "dt_shared_foods", "dt_u10_bodylog", "dt_u2_bodylog"]);
  });

  it("못 올린 기록 수 = 대기열 + 폰에 못 적고 메모리에만 있는 값(같은 키는 한 번)", async () => {
    expect(unsentCount("u1")).toBe(0);
    addPending("u1", "goals");
    addPending("u1", "day:2026-12-18");
    expect(unsentCount("u1")).toBe(2);
    expect(store.unsentCount("u1")).toBe(2);
    expect(unsentCount("u2")).toBe(0);
    clearLocalUserData("u1");
    expect(unsentCount("u1")).toBe(0);
  });

  it("#135 재검수 2차 17 — 못 올린 기록 지문: 새로 생기거나 다시 적힌 것만 '새 기록'", async () => {
    localStorage.setItem("dt_u1_day:2026-12-17", "{}"); // 평소 상태(빈 기기 규칙 밖)
    addPending("u1", "goals");
    const before = store.unsentSnapshot("u1");
    expect(store.hasNewUnsent(before, "u1")).toBe(false);
    await store.set("day:2026-12-18", { meals: [] }); // 서버 저장 성공 — 대기열에서 빠짐
    expect(store.hasNewUnsent(before, "u1")).toBe(false);
    addPending("u1", "bodylog");
    expect(store.hasNewUnsent(before, "u1")).toBe(true);
  });

  it("옛 바탕 표시(dt_rebase_)도 기기 기록 지우기에 들어간다", () => {
    localStorage.setItem("dt_rebase_u1", "[]");
    clearLocalUserData("u1");
    expect(localStorage.getItem("dt_rebase_u1")).toBe(null);
  });

  it("uid가 없으면 아무것도 지우지 않는다", () => {
    localStorage.setItem("dt_u1_bodylog", "[]");
    expect(clearLocalUserData("")).toBe(0);
    expect(clearLocalUserData(null)).toBe(0);
    expect(localStorage.getItem("dt_u1_bodylog")).toBe("[]");
  });
});

describe("#20 초대받은 계정만 공유 링크 발급", () => {
  const res = () => {
    const r = { statusCode: 0, body: "", status(c) { r.statusCode = c; return r; }, json(o) { r.body = JSON.stringify(o); return r; }, end() { return r; }, setHeader() { return r; } };
    return r;
  };
  const req = (body) => ({ method: "POST", body, query: {}, headers: { origin: "http://localhost:5173" } });
  const kvStore = new Map();
  const load = async (memberAnswer) => {
    vi.resetModules();
    kvStore.clear();
    vi.doMock("../../api/_lib/kv.js", () => ({
      kvConfigured: () => true,
      kv: async (cmd, key, value) => { if (cmd === "SET") { kvStore.set(key, value); return "OK"; } if (cmd === "GET") return kvStore.get(key) ?? null; return null; },
    }));
    vi.doMock("../../api/_lib/verify-auth.js", () => ({ verifyIdToken: async (t) => (t === "good" ? "uid-1" : null) }));
    vi.doMock("../../api/_lib/membership.js", () => ({ isMember: async () => memberAnswer }));
    return (await import("../../api/share-create.js")).default;
  };
  afterEach(() => { vi.doUnmock("../../api/_lib/kv.js"); vi.doUnmock("../../api/_lib/verify-auth.js"); vi.doUnmock("../../api/_lib/membership.js"); });

  it("확실히 멤버가 아니면 403, 아무것도 저장하지 않는다", async () => {
    const h = await load(false);
    const r = res();
    await h(req({ idToken: "good", pkg: "x".repeat(200) }), r);
    expect(r.statusCode).toBe(403);
    expect(JSON.parse(r.body).code).toBe("not_member");
    expect(kvStore.size).toBe(0);
  });

  it("#135 재검수 2차 15 — SHARE_MEMBER_CHECK=strict 면 확인 못 함(null)도 503, 저장 안 함 · 멤버는 그대로 발급", async () => {
    vi.stubEnv("SHARE_MEMBER_CHECK", "strict");
    try {
      let h = await load(null);
      let r = res();
      await h(req({ idToken: "good", pkg: "x".repeat(200) }), r);
      expect(r.statusCode).toBe(503);
      expect(JSON.parse(r.body).code).toBe("member_check_failed");
      expect(kvStore.size).toBe(0);
      h = await load(true);
      r = res();
      await h(req({ idToken: "good", pkg: "x".repeat(200) }), r);
      expect(r.statusCode).toBe(200);
    } finally { vi.unstubAllEnvs(); }
  });

  it("멤버면 발급, 확인 못 함(null)이어도 발급(스위치 꺼짐 = 기본) — 운영 앱을 끊지 않는다", async () => {
    for (const ans of [true, null]) {
      const h = await load(ans);
      const r = res();
      await h(req({ idToken: "good", pkg: "x".repeat(200) }), r);
      expect(r.statusCode).toBe(200);
      expect(kvStore.size).toBe(1);
    }
  });
});

describe("#20 membership.isMember — Firestore 응답 읽기", () => {
  const load = async () => (await import("../../api/_lib/membership.js")).isMember;
  it("200 → true · 404 → false · 그 밖·오류 → null, 본인 토큰을 Bearer로 보낸다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const isMember = await load();
    fetchMock.mockResolvedValueOnce({ status: 200 });
    expect(await isMember("abcUID_1", "tok")).toBe(true);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/documents\/members\/abcUID_1$/);
    expect(opts.headers.Authorization).toBe("Bearer tok");
    fetchMock.mockResolvedValueOnce({ status: 404 });
    expect(await isMember("abcUID_1", "tok")).toBe(false);
    fetchMock.mockResolvedValueOnce({ status: 403 });
    expect(await isMember("abcUID_1", "tok")).toBe(null);
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await isMember("abcUID_1", "tok")).toBe(null);
  });
  it("이상한 uid·빈 토큰은 묻지 않고 null", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const isMember = await load();
    expect(await isMember("../x", "tok")).toBe(null);
    expect(await isMember("u1", "")).toBe(null);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("#23 서비스워커가 준비되지 않아도 알림 끄기(로그아웃 전 단계)가 끝난다", () => {
  it("serviceWorker.ready가 영원히 안 끝나도 4초 뒤 진행하고 서버에 끔을 알린다", async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: new Promise(() => {}) }, configurable: true });
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const { disablePush } = await import("../push.js");
    let done = false;
    const p = disablePush().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(4100);
    await p;
    expect(done).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ uid: "u1", enabled: false });
    expect(body).not.toHaveProperty("purge"); // 상태 값까지 지우는 것은 탈퇴뿐
    delete navigator.serviceWorker;
  });

  it("#135 재검수 3차 12 — 서비스워커를 기다리는 사이 계정이 바뀌면 새 계정의 구독을 끄지 않는다", async () => {
    const st = await import("../store.js");
    st.setUserId("u1");
    let resolveReady;
    const unsubscribe = vi.fn(async () => true);
    Object.defineProperty(navigator, "serviceWorker", {
      value: { ready: new Promise((r) => { resolveReady = r; }) }, configurable: true,
    });
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const { disablePush } = await import("../push.js");
    const p = disablePush("u1");
    st.setUserId("u2"); // 다른 탭에서 새 계정으로 로그인
    resolveReady({ pushManager: { getSubscription: async () => ({ unsubscribe }) } });
    await p;
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    delete navigator.serviceWorker;
  });
});

describe("#135 교차 검수 — 로그아웃 정리 보완", () => {
  beforeEach(() => { localStorage.clear(); _resetStoreMemoryForTests(); setUserId("u1"); });

  it("검수 6 — 폰에만 못 적고 서버에는 간 값은 '못 올린 기록'으로 세지 않는다", async () => {
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => { if (k === "dt_u1_goals") throw new DOMException("full", "QuotaExceededError"); return orig(k, v); });
    try { expect(await store.set("goals", { a: 1 })).toBe(true); } finally { spy.mockRestore(); }
    expect(unsentCount("u1")).toBe(0);
  });

  it("검수 2 — 지운 뒤 늦게 끝난 서버 조회가 폰에 기록을 다시 적지 않는다(다시 로그인하면 풀림)", async () => {
    localStorage.setItem("dt_u1_bodylog", "[1]");
    clearLocalUserData("u1");
    // 늦게 도착한 응답이 쓰는 길(writeLocalMirror)을 단건 조회로 흉내 낸다
    const { getDoc } = await import("firebase/firestore");
    vi.mocked(getDoc).mockResolvedValueOnce({ exists: () => true, data: () => ({ value: [9] }) });
    await store.get("bodylog");
    expect(localStorage.getItem("dt_u1_bodylog")).toBe(null);
    setUserId("u1");
    vi.mocked(getDoc).mockResolvedValueOnce({ exists: () => true, data: () => ({ value: [9] }) });
    await store.get("bodylog");
    expect(localStorage.getItem("dt_u1_bodylog")).toBe("[9]");
  });
});

describe("#135 검수 3 — 초대 확인에 App Check 토큰을 함께 보낸다", () => {
  it("토큰이 있으면 X-Firebase-AppCheck 헤더, 없으면 헤더 없음", async () => {
    const fetchMock = vi.fn(async () => ({ status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { isMember } = await import("../../api/_lib/membership.js");
    expect(await isMember("u1", "tok", "ac-token")).toBe(false);
    expect(fetchMock.mock.calls[0][1].headers["X-Firebase-AppCheck"]).toBe("ac-token");
    await isMember("u1", "tok");
    expect(fetchMock.mock.calls[1][1].headers["X-Firebase-AppCheck"]).toBeUndefined();
  });
});
