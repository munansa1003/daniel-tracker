// @vitest-environment happy-dom
// #132 재검수 2차 지적 — 4 남은 통째 교체 표시 · 5 멈춘 뒤의 지우기 집계 · 6 멈춘 뒤 더 기다림
import { describe, it, expect, vi, beforeEach } from "vitest";

const { setDocMock, getDocMock, getDocsMock, deleteDocMock } = vi.hoisted(() => ({
  setDocMock: vi.fn(), getDocMock: vi.fn(), getDocsMock: vi.fn(), deleteDocMock: vi.fn(),
}));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => path.join("/"),
  getDoc: (...a) => getDocMock(...a), setDoc: (...a) => setDocMock(...a),
  deleteDoc: (...a) => deleteDocMock(...a), collection: vi.fn(), getDocs: (...a) => getDocsMock(...a),
}));

import store, { setUserId, _resetStoreMemoryForTests } from "../store.js";
import { restoreSend } from "../restoreSend.js";
import { getPending } from "../syncQueue.js";

const mon = { date: "2026-12-15", weight: 73 }, tue = { date: "2026-12-16", weight: 72.9 }, wed = { date: "2026-12-17", weight: 72.8 };

beforeEach(() => {
  localStorage.clear(); _resetStoreMemoryForTests(); setUserId("t1");
  for (const m of [setDocMock, getDocMock, getDocsMock, deleteDocMock]) m.mockReset();
  setDocMock.mockResolvedValue(); deleteDocMock.mockResolvedValue();
  getDocMock.mockResolvedValue({ exists: () => false });
});

describe("4 통째 교체 표시는 보낼 값이 사라지면 함께 사라진다", () => {
  it("공간 부족으로 복원 → 재시작 → 며칠 뒤 저장 실패 → 재전송은 다른 기기 기록과 합친다", async () => {
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
      if (k === "dt_t1_bodylog") throw new DOMException("full", "QuotaExceededError");
      return orig(k, v);
    });
    try { store.stage("bodylog", [mon], { replace: true }); } finally { spy.mockRestore(); }
    _resetStoreMemoryForTests(); // 앱 재시작 — 복원 값은 메모리에만 있었다
    await store.flushPendingSync(); // 폰 값이 낡았으니 보내지 않고 정리
    expect(JSON.parse(localStorage.getItem("dt_replace_t1") || "[]")).toEqual([]);
    // 며칠 뒤: 전체 조회로 폰이 맞춰지고, 이 기기 저장 한 번이 실패
    getDocsMock.mockResolvedValueOnce({ forEach: (fn) => fn({ id: "bodylog", data: () => ({ value: [mon] }) }) });
    await store.getAllData();
    setDocMock.mockRejectedValueOnce(new Error("offline"));
    await store.set("bodylog", [mon, wed]);
    // 그 사이 다른 기기가 화요일을 적음
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [mon, tue] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
  });

  it("전체 조회가 보낼 것 없는 키의 서버 값을 받으면 남은 표시를 지운다", async () => {
    localStorage.setItem("dt_replace_t1", JSON.stringify(["bodylog"]));
    getDocsMock.mockResolvedValueOnce({ forEach: (fn) => fn({ id: "bodylog", data: () => ({ value: [mon] }) }) });
    await store.getAllData();
    expect(JSON.parse(localStorage.getItem("dt_replace_t1"))).toEqual([]);
  });
});

describe("5·6 통신이 끊겨 멈추면", () => {
  it("시도도 못 한 지우기는 '지우기 실패'로 센다(자동 재전송 대상이 아님)", async () => {
    const fake = { set: () => new Promise(() => {}), delete: async () => true };
    const writes = Array.from({ length: 10 }, (_, i) => [`k${i}`, i]);
    const r = await restoreSend(fake, writes, ["2026-12-01", "2026-12-02"], { timeoutMs: 20 });
    expect(r.stopped).toBe(true);
    expect(r.delFail).toBe(2);              // 예전: 0 → "자동으로 다시 보냅니다"
    expect(r.setFail + r.unsent).toBe(10);
  });

  it("멈춘 순간 기다리던 요청도 더 기다리지 않는다 — 시간 초과 한 번 길이로 끝난다", async () => {
    const fake = { set: () => new Promise(() => {}), delete: async () => true };
    const writes = Array.from({ length: 30 }, (_, i) => [`k${i}`, i]);
    const t0 = Date.now();
    const r = await restoreSend(fake, writes, [], { timeoutMs: 200 });
    expect(Date.now() - t0).toBeLessThan(380); // 예전: 약 400ms(두 번)
    expect(r.setFail).toBeLessThanOrEqual(8);
  });
});

describe("#132 재검수 3차", () => {
  it("5 남은 교체 표시 + 낡은 폰 값 상태에서 체중 저장 → 합쳐서 보낸다(화요일 유지)", async () => {
    localStorage.setItem("dt_t1_bodylog", JSON.stringify([mon]));
    localStorage.setItem("dt_stale_t1", JSON.stringify(["bodylog"]));
    localStorage.setItem("dt_replace_t1", JSON.stringify(["bodylog"]));
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [mon, tue] }) });
    await store.set("bodylog", [mon, wed]);
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
  });
  it("6 서버에 문서가 없는 키의 남은 교체 표시도 전체 조회가 지운다", async () => {
    localStorage.setItem("dt_replace_t1", JSON.stringify(["body-drafts"]));
    getDocsMock.mockResolvedValueOnce({ forEach: () => {} });
    await store.getAllData();
    expect(JSON.parse(localStorage.getItem("dt_replace_t1"))).toEqual([]);
  });
});

describe("#132 Codex 2 — 끊긴 복원 뒤 다른 기기에서 새로 잰 체성분은 남는다", () => {
  it("백업 [월] 복원(알던 날 월·화) 끊김 → 다른 기기 수 측정 → 같은 세션 재전송은 [월, 수] (화는 백업대로 지움)", async () => {
    store.stage("bodylog", [mon], { replace: true, known: ["2026-12-15", "2026-12-16"] });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [mon, tue, wed] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-17"]); // 예전: [월] — 수가 사라짐
    expect(JSON.parse(localStorage.getItem("dt_replace_t1") || "[]")).toEqual([]);
    expect(JSON.parse(localStorage.getItem("dt_replaceKnown_t1") || "{}")).toEqual({});
  });

  it("#132 Codex 최종 1·2 — 끊긴 복원을 남긴 채 앱을 다시 켜면 남은 부분을 자동으로 보내지 않고 '다시 복원'을 알린다", async () => {
    setDocMock.mockRejectedValue(new Error("offline"));
    store.stage("bodylog", [mon], { replace: true, known: ["2026-12-15", "2026-12-16"] });
    store.stage("day:2026-12-15", { meals: [{ n: "밥", ts: 1 }] }, { replace: true });
    _resetStoreMemoryForTests(); // 앱 재시작 — 그 사이 다른 기기가 월요일 체성분을 다시 재고 식사를 추가
    setDocMock.mockReset(); setDocMock.mockResolvedValue();
    await store.flushPendingSync();
    expect(setDocMock).not.toHaveBeenCalled(); // 예전: 남은 복원 값을 보내 다른 기기의 새 기록을 덮었다
    expect(getPending("t1")).toEqual([]);
    expect(JSON.parse(localStorage.getItem("dt_replace_t1") || "[]")).toEqual([]);
    expect(store.takeRestoreIncomplete()).toBe(true);
    expect(store.takeRestoreIncomplete()).toBe(false); // 한 번만 알린다
  });

  it("알던 날짜 목록이 없으면(옛 방식) 예전처럼 통째로 보낸다", async () => {
    store.stage("bodylog", [mon], { replace: true });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [mon, wed] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15"]);
  });

  it("초안도 같다 — 알던 날 아닌 새 초안만 더한다", async () => {
    store.stage("body-drafts", { "2026-12-15": { w: 1 } }, { replace: true, known: ["2026-12-15", "2026-12-16"] });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: { "2026-12-16": { w: 2 }, "2026-12-17": { w: 3 } } }) });
    await store.flushPendingSync();
    expect(Object.keys(setDocMock.mock.calls.at(-1)[1].value).sort()).toEqual(["2026-12-15", "2026-12-17"]);
  });
});

describe("#132 Codex 2차 1 — 복원이 두 번 끊겨도 첫 복원이 지운 날은 되살아나지 않는다", () => {
  it("알던 날 [월·화] 복원 끊김 → 같은 백업 다시(알던 날 [월]) 끊김 → 재전송은 화를 지운 채 [월, 수]", async () => {
    store.stage("bodylog", [mon], { replace: true, known: ["2026-12-15", "2026-12-16"] });
    store.stage("bodylog", [mon], { replace: true, known: ["2026-12-15"] }); // 두 번째: 화면엔 이미 화가 없음
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [mon, tue, wed] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((r) => r.date)).toEqual(["2026-12-15", "2026-12-17"]); // 예전: 화가 되살아남
  });
});
