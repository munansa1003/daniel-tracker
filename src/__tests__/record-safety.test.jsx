// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 1 "기록 지키기" — #1 저장 겹침 · #2 되돌리기 · #3 체성분 다시 적기
// · #4 저장 공간 부족 · #5 날짜 넘김 · #6 공용 목록 동시 추가
import { describe, it, expect, vi, beforeEach } from "vitest";

const { setDocMock, getDocMock } = vi.hoisted(() => ({ setDocMock: vi.fn(), getDocMock: vi.fn() }));
vi.mock("../firebase.js", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => path.join("/"),
  getDoc: (...a) => getDocMock(...a),
  setDoc: (...a) => setDocMock(...a),
  deleteDoc: vi.fn(),
  collection: vi.fn(),
  getDocs: vi.fn(),
}));

import store, { setUserId, addSharedFood, STORE_WARNING_EVENT } from "../store.js";
import { getPending } from "../syncQueue.js";
import { removeCopied, copyKey, buildBodyEntry, rolloverDate } from "../recordSafety.js";
import { kstDateOf, importSilencePush } from "../reminders.js";

const deferred = () => { let resolve, reject; const p = new Promise((res, rej) => { resolve = res; reject = rej; }); return { p, resolve, reject }; };

beforeEach(() => {
  localStorage.clear();
  setUserId("t1");
  setDocMock.mockReset();
  getDocMock.mockReset();
  getDocMock.mockResolvedValue({ exists: () => false });
});

describe("#1 같은 키 연속 저장 — 앞의 성공이 뒤의 대기분을 지우지 않는다", () => {
  it("밥 저장 성공 → 국 저장 실패여도 재전송 목록에 남고, 로컬은 국까지 든 값", async () => {
    const rice = deferred(), soup = deferred();
    setDocMock.mockReturnValueOnce(rice.p).mockReturnValueOnce(soup.p);
    const a = store.set("day:2026-12-17", { meals: ["밥"] });
    const b = store.set("day:2026-12-17", { meals: ["밥", "국"] });
    rice.resolve();
    expect(await a).toBe(true);
    expect(getPending("t1")).toEqual(["day:2026-12-17"]); // 예전에는 여기서 비었다
    soup.reject(new Error("offline"));
    expect(await b).toBe(false);
    expect(getPending("t1")).toEqual(["day:2026-12-17"]);
    expect(JSON.parse(localStorage.getItem("dt_t1_day:2026-12-17"))).toEqual({ meals: ["밥", "국"] });
    // 다음 재전송은 최신 로컬 값(국 포함)을 보낸다
    setDocMock.mockResolvedValue();
    await store.flushPendingSync();
    expect(setDocMock.mock.calls.at(-1)[1].value).toEqual({ meals: ["밥", "국"] });
    expect(getPending("t1")).toEqual([]);
  });

  it("마지막 쓰기가 성공하면 대기분이 해소된다(예전 동작 유지)", async () => {
    setDocMock.mockResolvedValue();
    await Promise.all([store.set("goals", { a: 1 }), store.set("goals", { a: 2 })]);
    expect(getPending("t1")).toEqual([]);
  });

  it("재전송 중 같은 키에 새 저장이 끼어들고 실패하면, 재전송 성공이 대기분을 지우지 않는다", async () => {
    localStorage.setItem("dt_t1_goals", JSON.stringify({ a: 1 }));
    localStorage.setItem("dt_pendingSync_t1", JSON.stringify(["goals"]));
    const flushWrite = deferred();
    setDocMock.mockReturnValueOnce(flushWrite.p).mockRejectedValueOnce(new Error("offline"));
    const f = store.flushPendingSync();
    await Promise.resolve();
    const s = store.set("goals", { a: 2 });
    expect(await s).toBe(false);
    flushWrite.resolve();
    await f;
    expect(getPending("t1")).toEqual(["goals"]);
  });
});

describe("#4 폰 저장 공간 부족", () => {
  it("로컬 적기가 실패해도 서버 저장은 하고, 화면 알림 이벤트를 보낸다 · 낡은 로컬 값은 남기지 않는다", async () => {
    localStorage.setItem("dt_t1_goals", JSON.stringify({ old: true }));
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation((k, v) => {
      if (k === "dt_t1_goals") throw new DOMException("full", "QuotaExceededError");
      return orig(k, v);
    });
    const seen = [];
    const onWarn = (e) => seen.push(e.detail);
    window.addEventListener(STORE_WARNING_EVENT, onWarn);
    setDocMock.mockResolvedValue();
    try {
      const ok = await store.set("goals", { neu: true });
      expect(ok).toBe(true);
      expect(setDocMock).toHaveBeenCalledTimes(1);
      expect(setDocMock.mock.calls[0][1].value).toEqual({ neu: true });
      expect(seen).toEqual([{ kind: "local-full", key: "goals" }]);
      expect(localStorage.getItem("dt_t1_goals")).toBe(null);
    } finally {
      spy.mockRestore();
      window.removeEventListener(STORE_WARNING_EVENT, onWarn);
    }
  });
});

describe("#6 공용 음식 목록 — 여러 개를 한꺼번에 넣어도 하나도 안 빠진다", () => {
  it("동시에 3개 추가 → 마지막 저장 목록에 3개 모두", async () => {
    let server = [];
    getDocMock.mockImplementation(async () => ({ exists: () => true, data: () => ({ list: server }) }));
    setDocMock.mockImplementation(async (_ref, data) => { await new Promise(r => setTimeout(r, 1)); server = data.list; });
    await Promise.all(["김밥", "라면", "만두"].map(n => addSharedFood({ n, p: 1, c: 1, f: 1, k: 10 })));
    expect(server.map(f => f.n)).toEqual(["김밥", "라면", "만두"]);
  });
});

describe("#2 복사 되돌리기 — 복사로 넣은 항목만 뺀다", () => {
  const a = { n: "밥", ts: 1 }, b = { n: "국", ts: 2 }, c1 = { n: "김치", ts: 9 }, c2 = { n: "김치", ts: 9 };
  it("복사 항목만 빠지고, 그 뒤 손으로 넣은 항목은 남는다", () => {
    const added = [c1];
    const later = { n: "사과", ts: 10 };
    expect(removeCopied([a, c1, b, later], added.map(copyKey))).toEqual([a, b, later]);
  });
  it("같은 이름·ts 가 둘이면 복사한 개수만큼만 뺀다", () => {
    expect(removeCopied([c1, c2], [copyKey(c1)])).toEqual([c2]);
  });
  it("다른 날 목록에는 해당 항목이 없으므로 아무것도 안 바뀐다(덮어쓰기 없음)", () => {
    expect(removeCopied([a, b], [copyKey(c1)])).toEqual([a, b]);
  });
});

describe("#3 체성분 다시 적기 — 빈 칸은 그날 값 유지", () => {
  const ex = { date: "2026-12-17", weight: 73, muscle: 34.1, fatPct: 18.2, score: 82, auto: true, sampleTs: 1 };
  it("체중만 다시 적으면 골격근·체지방·점수는 그대로", () => {
    expect(buildBodyEntry("2026-12-17", ex, "72.6", "", "", "")).toEqual({ date: "2026-12-17", weight: 72.6, muscle: 34.1, fatPct: 18.2, score: 82 });
  });
  it("적은 칸은 새 값으로", () => {
    expect(buildBodyEntry("2026-12-17", ex, "72.6", "34.5", "", "84")).toEqual({ date: "2026-12-17", weight: 72.6, muscle: 34.5, fatPct: 18.2, score: 84 });
  });
  it("그날 기록이 없으면 예전과 같다(빈 칸 = 0)", () => {
    expect(buildBodyEntry("2026-12-18", undefined, "72.6", "", "", "")).toEqual({ date: "2026-12-18", weight: 72.6, muscle: 0, fatPct: 0, score: 0 });
  });
  it("자동 표시(auto·sampleTs)는 넘어가지 않는다 — 손으로 고친 값은 잠긴다(예전과 같음)", () => {
    const r = buildBodyEntry("2026-12-17", ex, "72", "", "", "");
    expect(r.auto).toBeUndefined();
    expect(r.sampleTs).toBeUndefined();
  });
});

describe("#5 날짜 넘김", () => {
  it("어제의 오늘을 보고 있었으면 새 오늘로", () => {
    expect(rolloverDate("2026-12-17", "2026-12-17", "2026-12-18")).toBe("2026-12-18");
  });
  it("일부러 지난 날을 열어 두었으면 그대로", () => {
    expect(rolloverDate("2026-12-10", "2026-12-17", "2026-12-18")).toBe("2026-12-10");
  });
  it("날이 안 바뀌었으면 그대로", () => {
    expect(rolloverDate("2026-12-17", "2026-12-17", "2026-12-17")).toBe("2026-12-17");
  });
  it("수신 시각은 KST 날짜로 센다 — KST 아침 6시(UTC 전날 21시)는 그날", () => {
    expect(kstDateOf("2026-12-16T21:00:00.000Z")).toBe("2026-12-17");
    expect(kstDateOf("2026-12-17T08:00:00.000Z")).toBe("2026-12-17");
    expect(kstDateOf("2026-12-17")).toBe("2026-12-17");
    expect(kstDateOf("not-a-date")).toBe("not-a-date");
    // 12-17 KST 아침에 들어왔으면 12-22 는 5일째 — 예전에는 6일로 셌다
    const p = importSilencePush({ lastExerciseAt: "2026-12-16T21:30:00.000Z", lastBodyAt: null, todayStr: "2026-12-22" });
    expect(p.body).toContain("워치 운동 5일");
  });
});
