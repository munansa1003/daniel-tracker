// #134 재검수 3차 10·4차 4 — 알림 상태 보내기 문지기
import { describe, it, expect, vi } from "vitest";
import { createPushSyncGate } from "../pushSyncGate.js";

const flush = () => new Promise((r) => setTimeout(r, 0));
const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };

describe("pushSyncGate", () => {
  it("같은 내용은 성공한 뒤 다시 보내지 않는다, 실패하면 다음 update 에 다시 보낸다", async () => {
    const send = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const gate = createPushSyncGate({ send, retry: () => {} });
    gate.update("on", 1); await flush();
    gate.update("on", 1); await flush();
    gate.update("on", 1); await flush();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("켬(성공) → 끔(응답 느림) → 켬: 끔이 늦게 끝나면 retry 로 켬을 다시 보낸다", async () => {
    const slow = deferred();
    const sent = [];
    const send = vi.fn((p) => { sent.push(p); return p === "off" ? slow.p : Promise.resolve(true); });
    let gate;
    const retry = vi.fn(() => gate.update("on", "on"));
    gate = createPushSyncGate({ send, retry });
    gate.update("on", "on"); await flush();
    gate.update("off", "off"); await flush();
    expect(gate.update("on", "on")).toBe(false); // 보낸 내용이 켬이라 바로는 안 보냄
    slow.resolve(true); await flush(); await flush();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(["on", "off", "on"]); // 예전: ["on", "off"]에서 멈춤 → 서버는 꺼짐
  });
});
