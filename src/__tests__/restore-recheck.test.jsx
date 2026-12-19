// @vitest-environment happy-dom
// #132 교차 검수 지적 — 1 복원 중 새로 적은 기록 · 2 끊긴 복원의 재전송이 지울 체성분을 되살림
// · 5 늦게 끝난 삭제가 새 값을 지움 · 6 시간 초과가 이어지면 멈춤 · 7 늦게 온 구독 확인 답
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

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
import { ReminderSettings } from "../components/ReminderSettings.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };

beforeEach(() => {
  localStorage.clear(); _resetStoreMemoryForTests(); setUserId("t1");
  for (const m of [setDocMock, getDocMock, getDocsMock, deleteDocMock]) m.mockReset();
  setDocMock.mockResolvedValue(); deleteDocMock.mockResolvedValue();
  getDocMock.mockResolvedValue({ exists: () => false });
});

describe("1 복원 중 새로 적은 기록은 백업 값으로 덮지 않는다", () => {
  it("폰에 백업을 적은 뒤 사용자가 같은 날에 음식을 넣으면, 그 날은 건너뛰고 새 음식이 서버·폰에 남는다", async () => {
    const writes = [["day:2026-12-18", { meals: ["백업밥"] }], ["day:2026-12-17", { meals: ["어제"] }]];
    for (const [k, v] of writes) store.stage(k, v, { replace: true });
    const send = writes.map(([k, v]) => [k, v, store.writeSeq(k)]);
    await store.set("day:2026-12-18", { meals: ["백업밥", "새 사과"] }); // 복원 도중 입력
    setDocMock.mockClear();
    const r = await restoreSend(store, send, []);
    expect(r.skipped).toBe(1);
    expect(setDocMock.mock.calls.map((c) => c[0])).toEqual(["users/t1/data/day:2026-12-17"]);
    expect(JSON.parse(localStorage.getItem("dt_t1_day:2026-12-18"))).toEqual({ meals: ["백업밥", "새 사과"] });
  });
});

describe("2 끊긴 복원의 재전송은 체성분을 서버와 합치지 않고 통째로 보낸다", () => {
  it("백업 [월] 복원(통째 교체 표시) → 서버 [월, 잘못된 화] 남음 → 재전송 결과 [월]", async () => {
    store.stage("bodylog", [{ date: "2026-12-15", weight: 73 }], { replace: true });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ value: [{ date: "2026-12-15", weight: 73 }, { date: "2026-12-16", weight: 7.29 }] }) });
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value.map((x) => x.date)).toEqual(["2026-12-15"]);
    // 보낸 뒤에는 표시가 풀려, 다음 재전송은 다시 합친다
    expect(JSON.parse(localStorage.getItem("dt_replace_t1") || "[]")).toEqual([]);
  });
  it("전체 조회도 통째 교체 표시가 있는 대기 키는 합치지 않는다", async () => {
    store.stage("bodylog", [{ date: "2026-12-15", weight: 73 }], { replace: true });
    getDocsMock.mockResolvedValueOnce({ forEach: (fn) => fn({ id: "bodylog", data: () => ({ value: [{ date: "2026-12-16", weight: 7.29 }] }) }) });
    const all = await store.getAllData();
    expect(all.bodylog.map((x) => x.date)).toEqual(["2026-12-15"]);
  });
});

describe("5 늦게 끝난 삭제가 그 사이 새로 적은 값의 폰 사본을 지우지 않는다", () => {
  it("삭제 대기 중 같은 날 저장 → 삭제가 끝나도 폰 값 유지", async () => {
    localStorage.setItem("dt_t1_day:2026-12-18", JSON.stringify({ meals: ["옛것"] }));
    const del = deferred();
    deleteDocMock.mockReturnValueOnce(del.p);
    const d = store.delete("day:2026-12-18");
    await store.set("day:2026-12-18", { meals: ["새것"] });
    del.resolve();
    await d;
    expect(JSON.parse(localStorage.getItem("dt_t1_day:2026-12-18"))).toEqual({ meals: ["새것"] });
  });
});

describe("6 시간 초과가 3번 이어지면 새로 보내기를 멈춘다", () => {
  it("끝나지 않는 쓰기 30건 → 실패 3 + 못 보냄 나머지, 진행 표시는 끝까지", async () => {
    const fake = { set: () => new Promise(() => {}), delete: async () => true };
    const progress = [];
    const writes = Array.from({ length: 30 }, (_, i) => [`k${i}`, i]);
    const r = await restoreSend(fake, writes, [], { timeoutMs: 20, onProgress: (d, t) => progress.push([d, t]) });
    expect(r.stopped).toBe(true);
    expect(r.setFail + r.unsent).toBe(30);
    expect(r.unsent).toBeGreaterThan(0);
    expect(progress.at(-1)).toEqual([30, 30]);
  });
});

describe("7 끈 뒤에 도착한 옛 구독 확인 답은 화면을 되돌리지 않는다", () => {
  it("확인 중에 '알림 끄기' → 늦게 온 '구독 있음'이 와도 '알림 켜기'가 남는다", async () => {
    Object.defineProperty(window, "Notification", { configurable: true, value: Object.assign(function () {}, { permission: "granted", requestPermission: async () => "granted" }) });
    const check = deferred();
    const div = document.createElement("div");
    document.body.innerHTML = ""; document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<ReminderSettings reminders={{}} onChange={() => {}} pushReady={true} checkSubscribed={() => check.p} onDisablePush={async () => {}} />); });
    const off = [...div.querySelectorAll("*")].reverse().find((el) => el.textContent === "알림 끄기(구독 해제)");
    expect(off).toBeTruthy();
    await act(async () => { off.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await act(async () => { check.resolve(true); await new Promise((r) => setTimeout(r, 0)); });
    expect([...div.querySelectorAll("*")].some((el) => el.textContent === "알림 켜기")).toBe(true);
  });
});
