// 베타 안전 묶음 — 푸시 구독 주소 검사·발송 시간 제한(보안 감사 P0-4) · 크론 한 명 오류 격리(P1-12).
//
// 여기서 고정하는 계약:
//   ① 실제 브라우저 푸시 서비스(구글·애플·MS·모질라, https)의 구독은 예전처럼 저장된다.
//   ② 그 밖의 주소(http, 모르는 호스트, 포트 지정, keys 없음)는 400 — KV에 아무것도 쓰지 않는다.
//   ③ 크론은 푸시 1건마다 10초 시간 제한을 넘긴다.
//   ④ 크론에서 한 명의 깨진 데이터·KV 오류는 그 사람만 건너뛰고, 다른 사람은 그대로 받는다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { checkSubscription } from "../../api/_lib/push-subscription.js";

// ── 공용 목: KV(사람별 데이터 표) · web-push ──
let kvData = {};
let kvCalls = [];
let kvThrowFor = null; // 이 키를 GET 하면 예외(일시 오류 흉내)
vi.mock("../../api/_lib/kv.js", () => ({
  kvConfigured: () => true,
  kv: async (cmd, key, ...rest) => {
    kvCalls.push([cmd, key, ...rest]);
    if (cmd === "GET" && key === kvThrowFor) throw new Error("KV 일시 오류");
    if (cmd === "SMEMBERS") return kvData[key] || [];
    if (cmd === "GET") return kvData[key] ?? null;
    if (cmd === "LRANGE") return [];
    return null;
  },
}));
const sendNotification = vi.fn();
const setVapidDetails = vi.fn();
vi.mock("web-push", () => ({
  default: { setVapidDetails: (...a) => setVapidDetails(...a), sendNotification: (...a) => sendNotification(...a) },
}));
vi.mock("../../api/_lib/security.js", async (orig) => ({
  ...(await orig()),
  checkOrigin: () => true,
  rateLimit: async () => true,
}));

const makeRes = () => {
  const res = { statusCode: 0, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  res.setHeader = () => res;
  res.end = () => res;
  return res;
};
const KEYS = { p256dh: "BFakeP256dhPublicKeyForTestsOnly_abc-123", auth: "fakeAuthForTests_9" }; // 가짜 값
const sub = (endpoint, keys = KEYS) => ({ endpoint, expirationTime: null, keys });

beforeEach(() => {
  vi.resetModules();
  kvData = {}; kvCalls = []; kvThrowFor = null;
  sendNotification.mockReset().mockResolvedValue({});
  setVapidDetails.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("checkSubscription — 실제 푸시 서비스만", () => {
  it("구글(크롬·안드로이드)·애플(아이폰)·MS(엣지)·모질라(파이어폭스) 통과", () => {
    for (const e of [
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://web.push.apple.com/QGx-abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
    ]) expect(checkSubscription(sub(e))).toEqual({ ok: true });
  });
  it("http·모르는 호스트·비슷한 가짜 호스트·포트·계정 정보는 거절", () => {
    for (const e of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://push.example/x",
      "https://evilgoogleapis.com/x",
      "https://fcm.googleapis.com.evil.example/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "not a url",
      "https://fcm.googleapis.com/" + "a".repeat(3000),
    ]) expect(checkSubscription(sub(e)).ok).toBe(false);
  });
  it("keys 없음·이상한 keys는 거절", () => {
    const e = "https://fcm.googleapis.com/fcm/send/x";
    expect(checkSubscription(sub(e, null)).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: "a b", auth: "c" })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: "a".repeat(300), auth: "c" })).ok).toBe(false);
  });
});

describe("push-sync — 구독 저장 전 검사", () => {
  const call = async (body) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ users: [{ localId: "uid-1" }] }) })));
    const { default: handler } = await import("../../api/push-sync.js");
    const res = makeRes();
    await handler({ method: "POST", headers: {}, body: { uid: "uid-1", idToken: "tok", state: {}, reminders: {}, ...body } }, res);
    return res;
  };

  it("아이폰 구독 → 예전처럼 저장 + 등록", async () => {
    const s = sub("https://web.push.apple.com/QGx-abc");
    const res = await call({ subscription: s });
    expect(res.statusCode).toBe(200);
    expect(kvCalls).toContainEqual(["SET", "push:sub:uid-1", JSON.stringify(s)]);
    expect(kvCalls).toContainEqual(["SADD", "push:uids", "uid-1"]);
  });

  it("모르는 주소 → 400, KV에 아무것도 쓰지 않는다", async () => {
    const res = await call({ subscription: sub("https://slow.attacker.example/hold") });
    expect(res.statusCode).toBe(400);
    expect(kvCalls.filter(c => c[0] === "SET" || c[0] === "SADD")).toEqual([]);
  });

  it("구독 없이 상태만 → 예전처럼 상태 저장", async () => {
    const res = await call({ state: { lastRecordDate: "2026-12-06" } });
    expect(res.statusCode).toBe(200);
    expect(kvCalls.some(c => c[0] === "SET" && c[1] === "push:state:uid-1")).toBe(true);
  });

  it("알림 끄기(enabled:false) → 예전처럼 삭제", async () => {
    const res = await call({ enabled: false });
    expect(res.statusCode).toBe(200);
    expect(kvCalls).toEqual([["DEL", "push:sub:uid-1"], ["SREM", "push:uids", "uid-1"]]); // 상태 값은 남긴다
    expect(res.body).toEqual({ ok: true, enabled: false });
  });

  it("탈퇴(purge) → 상태 값도 지운다. 알림을 끄는 요청이 아니거나 true 가 아니면 지우지 않는다", async () => {
    const res = await call({ enabled: false, purge: true });
    expect(res.statusCode).toBe(200); expect(res.body).toEqual({ ok: true, enabled: false });
    expect(kvCalls).toEqual([["DEL", "push:sub:uid-1"], ["SREM", "push:uids", "uid-1"], ["DEL", "push:state:uid-1"]]);
    for (const body of [{ purge: true }, { enabled: true, purge: true }, { enabled: false, purge: "true" }, { enabled: false, purge: 1 }]) {
      kvCalls = []; await call(body);
      expect(kvCalls.filter((c) => c[0] === "DEL" && c[1].startsWith("push:state"))).toEqual([]);
    }
  });

  it("남의 uid 로는 아무것도 못 지운다", async () => {
    const res = await call({ uid: "uid-2", enabled: false, purge: true }); // 토큰은 uid-1 의 것
    expect(res.statusCode).toBe(401); expect(kvCalls).toEqual([]);
  });

  // 감사 #124 F9 — 경계 시험 보강
  it("16KB 경계: 딱 16,384자는 저장, 1자 넘으면 400", async () => {
    const wrap = (n) => ({ state: null, reminders: { junk: "x".repeat(n) } });
    const base = JSON.stringify({ state: null, reminders: { junk: "" } }).length;
    let res = await call(wrap(16 * 1024 - base));
    expect(res.statusCode).toBe(200);
    kvCalls = [];
    res = await call(wrap(16 * 1024 - base + 1));
    expect(res.statusCode).toBe(400);
    expect(kvCalls.filter(c => c[0] === "SET")).toEqual([]);
  });

  it("auth 키도 검사한다: 없음·빈 값·이상한 글자·257자 → 거절, 256자 → 통과", () => {
    const e = "https://fcm.googleapis.com/fcm/send/x";
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh, auth: "" })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh, auth: "a b" })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh, auth: "a".repeat(257) })).ok).toBe(false);
    expect(checkSubscription(sub(e, { p256dh: KEYS.p256dh, auth: "a".repeat(256) })).ok).toBe(true);
  });

  it("state·reminders가 16KB를 넘으면 400 (쓰기 없음)", async () => {
    const res = await call({ reminders: { junk: "x".repeat(17 * 1024) } });
    expect(res.statusCode).toBe(400);
    expect(kvCalls.filter(c => c[0] === "SET")).toEqual([]);
  });
});

describe("cron-reminders — 시간 제한 · 한 명 오류 격리", () => {
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const person = (uid) => {
    kvData[`push:sub:${uid}`] = JSON.stringify(sub(`https://fcm.googleapis.com/fcm/send/${uid}`));
    kvData[`push:state:${uid}`] = JSON.stringify({ reminders: { record: true }, lastRecordDate: "1999-01-01" });
  };
  const run = async () => {
    vi.stubEnv("CRON_SECRET", "s");
    vi.stubEnv("VITE_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    const { default: handler } = await import("../../api/cron-reminders.js");
    const res = makeRes();
    await handler({ method: "GET", headers: { authorization: "Bearer s" } }, res);
    return res;
  };
  // 한 사람이 그날 여러 건(기록 리마인더·자동 수신 침묵 등)을 받을 수 있어 "받은 사람" 목록으로 본다
  const sentTo = () => [...new Set(sendNotification.mock.calls.map(c => c[0].endpoint.split("/").pop()))];

  it("푸시 1건마다 timeout 10초를 넘긴다", async () => {
    kvData["push:uids"] = ["uid-a"]; person("uid-a");
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(sendNotification).toHaveBeenCalled();
    expect(sendNotification.mock.calls[0][2]).toEqual({ timeout: 10000 });
    expect(res.body).toMatchObject({ ok: true, today, checked: 1, failed: 0 });
  });

  it("가운데 사람의 상태 JSON이 깨져도 앞뒤 사람은 받는다", async () => {
    kvData["push:uids"] = ["uid-a", "uid-bad", "uid-c"];
    person("uid-a"); person("uid-bad"); person("uid-c");
    kvData["push:state:uid-bad"] = "{깨진 json";
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(sentTo().sort()).toEqual(["uid-a", "uid-c"]);
    expect(res.body).toMatchObject({ checked: 3, failed: 1 });
  });

  it("한 사람의 KV 읽기 오류도 그 사람만 건너뛴다", async () => {
    kvData["push:uids"] = ["uid-a", "uid-b"];
    person("uid-a"); person("uid-b");
    kvThrowFor = "push:sub:uid-a";
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(sentTo()).toEqual(["uid-b"]);
    expect(res.body.failed).toBe(1);
  });

  it("죽은 구독(410) 정리는 예전 그대로", async () => {
    kvData["push:uids"] = ["uid-a"]; person("uid-a");
    sendNotification.mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    const res = await run();
    expect(res.body.cleaned).toBe(1);
    expect(kvCalls).toContainEqual(["DEL", "push:sub:uid-a"]);
    expect(kvCalls).toContainEqual(["SREM", "push:uids", "uid-a"]);
  });

  it("한 사람의 발송이 오래 걸려도 다른 사람 발송은 먼저 끝난다(동시 처리)", async () => {
    kvData["push:uids"] = ["uid-slow", "uid-b", "uid-c"];
    person("uid-slow"); person("uid-b"); person("uid-c");
    const order = [];
    sendNotification.mockImplementation(async (s) => {
      const who = s.endpoint.split("/").pop();
      if (who === "uid-slow") await new Promise(r => setTimeout(r, 30));
      order.push(who);
      return {};
    });
    await run();
    // 느린 사람의 첫 발송이 끝나기 전에 다른 두 사람은 이미 받았다
    const firstSlow = order.indexOf("uid-slow");
    expect(order.slice(0, firstSlow)).toEqual(expect.arrayContaining(["uid-b", "uid-c"]));
  });

  // 독립 감사 #124 F1 — web-push의 timeout은 "조용한 시간" 제한이라, 조금씩 답을 흘리는 서버는
  // 끊지 못한다. 그래서 1건 전체에 마감(withDeadline)을 건다. 여기서는 "끝내 답하지 않는" 발송으로 흉내 낸다.
  it("답을 끝내 안 주는 푸시 서비스도 10초 마감에 포기하고, 그 사람의 남은 알림은 건너뛴다 (F1)", async () => {
    vi.useFakeTimers();
    try {
      kvData["push:uids"] = ["uid-slow", "uid-b"];
      person("uid-slow"); person("uid-b");
      const tries = [];
      sendNotification.mockImplementation((s) => {
        const who = s.endpoint.split("/").pop();
        tries.push(who);
        if (who === "uid-slow") return new Promise(() => {}); // 영원히 안 끝남(조금씩 흘리는 서버와 같은 효과)
        return Promise.resolve({});
      });
      let res = null;
      const p = run().then(r => { res = r; });
      await vi.advanceTimersByTimeAsync(9_000);
      expect(res).toBeNull();                 // 9초에는 아직 기다리는 중
      await vi.advanceTimersByTimeAsync(1_100);
      expect(res).not.toBeNull();             // 10초 마감 뒤 크론이 끝났다(마감이 없으면 여기서 실패)
      await p;
      expect(res.statusCode).toBe(200);
      expect(tries.filter(w => w === "uid-slow")).toHaveLength(1); // 남은 알림은 보내지 않음
      expect(sentTo()).toContain("uid-b");    // 다른 사람은 받는다
      expect(res.body.sent).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("withDeadline", () => {
  it("마감 안에 끝나면 값 그대로, 넘으면 PUSH_DEADLINE", async () => {
    const { withDeadline } = await import("../../api/cron-reminders.js");
    await expect(withDeadline(Promise.resolve("ok"), 50)).resolves.toBe("ok");
    await expect(withDeadline(new Promise(() => {}), 10)).rejects.toMatchObject({ code: "PUSH_DEADLINE" });
    const boom = Object.assign(new Error("gone"), { statusCode: 410 });
    await expect(withDeadline(Promise.reject(boom), 50)).rejects.toBe(boom); // 원래 오류는 그대로 전달
  });
});

// 공개 저장소에서 실제 메일 주소를 뺀 변경 — 환경변수가 있으면 예전처럼 그 값, 없을 때만 새 기본값
describe("cron-reminders — VAPID subject", () => {
  const run = async () => {
    vi.stubEnv("CRON_SECRET", "s");
    vi.stubEnv("VITE_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    const { default: handler } = await import("../../api/cron-reminders.js");
    const res = makeRes();
    await handler({ method: "GET", headers: { authorization: "Bearer s" } }, res);
    return res;
  };
  it("VAPID_SUBJECT 환경변수가 있으면 그 값을 쓴다 (운영 무변경)", async () => {
    vi.stubEnv("VAPID_SUBJECT", "mailto:ops@example.com");
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(setVapidDetails).toHaveBeenCalledWith("mailto:ops@example.com", "pub", "priv");
  });
  it("환경변수가 없으면 운영 앱 https 주소를 쓴다", async () => {
    vi.stubEnv("VAPID_SUBJECT", "");
    const res = await run();
    expect(res.statusCode).toBe(200);
    expect(setVapidDetails).toHaveBeenCalledWith("https://daniel-tracker.vercel.app", "pub", "priv");
  });
});
