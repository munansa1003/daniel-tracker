// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 2 — #7 복원 실패를 그대로 알리기 · #8 알림 다시 켜기·테스트 알림
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { restoreSend } from "../restoreSend.js";
import { ReminderSettings } from "../components/ReminderSettings.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("#7 restoreSend — 실패·시간 초과를 센다", () => {
  it("모두 성공이면 0, 0", async () => {
    const store = { set: vi.fn(async () => true), delete: vi.fn(async () => true) };
    expect(await restoreSend(store, [["a", 1], ["b", 2]], ["2026-01-01"])).toMatchObject({ setFail: 0, delFail: 0, skipped: 0, unsent: 0 });
    expect(store.set).toHaveBeenCalledTimes(2);
    expect(store.delete).toHaveBeenCalledWith("day:2026-01-01");
  });
  it("false·throw·끝나지 않는 쓰기는 실패로 센다(예전에는 모두 '복원 완료')", async () => {
    const store = {
      set: vi.fn(async (k) => (k === "a" ? false : k === "b" ? Promise.reject(new Error("x")) : k === "c" ? new Promise(() => {}) : true)),
      delete: vi.fn(async () => false),
    };
    const r = await restoreSend(store, [["a"], ["b"], ["c"], ["d"]], ["2026-01-01", "2026-01-02"], { timeoutMs: 30 });
    expect(r).toMatchObject({ setFail: 3, delFail: 2 });
  });
  it("가짜 store 처럼 아무것도 돌려주지 않아도 성공", async () => {
    const store = { set: async () => {}, delete: async () => {} };
    expect(await restoreSend(store, [["a"]], [])).toMatchObject({ setFail: 0, delFail: 0 });
  });
});

describe("#8 알림 설정 — 끈 뒤 다시 켤 수 있다", () => {
  const mount = async (props) => {
    Object.defineProperty(window, "Notification", { configurable: true, value: Object.assign(function () {}, { permission: "granted", requestPermission: async () => "granted" }) });
    const div = document.createElement("div");
    document.body.innerHTML = ""; document.body.appendChild(div);
    await act(async () => { createRoot(div).render(<ReminderSettings reminders={{}} onChange={() => {}} pushReady={true} {...props} />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return div;
  };
  const btn = (div, t) => [...div.querySelectorAll("button, div")].reverse().find((el) => el.textContent === t);

  it("구독이 있으면 '켜짐' → 끄기 → '꺼짐' + '알림 켜기' 버튼(권한은 granted 그대로)", async () => {
    const onDisablePush = vi.fn(async () => {});
    const onEnablePush = vi.fn(async () => true);
    const div = await mount({ checkSubscribed: async () => true, onDisablePush, onEnablePush });
    expect(div.textContent).toContain("알림 켜짐 ✓");
    await act(async () => { btn(div, "알림 끄기(구독 해제)").click(); });
    expect(onDisablePush).toHaveBeenCalled();
    expect(div.textContent).toContain("알림 꺼짐");
    const on = btn(div, "알림 켜기");
    expect(on, "다시 켜기 버튼").toBeTruthy();
    await act(async () => { on.click(); });
    expect(onEnablePush).toHaveBeenCalled();
    expect(div.textContent).toContain("알림 켜짐 ✓");
  });

  it("권한은 있는데 이 기기에 구독이 없으면 처음부터 '알림 켜기'", async () => {
    const div = await mount({ checkSubscribed: async () => false, onEnablePush: async () => true });
    expect(div.textContent).toContain("알림 꺼짐");
    expect(btn(div, "알림 켜기")).toBeTruthy();
  });

  it("구독 유무를 모르면(null) 예전처럼 권한만으로 '켜짐'", async () => {
    const div = await mount({ checkSubscribed: async () => null });
    expect(div.textContent).toContain("알림 켜짐 ✓");
  });

  it("테스트 버튼은 onTest(서비스워커 알림)로 보낸다 — 아이폰 홈 화면 앱 대응", async () => {
    const onTest = vi.fn(async () => true);
    const div = await mount({ checkSubscribed: async () => true, onTest });
    await act(async () => { btn(div, "테스트").click(); });
    expect(onTest).toHaveBeenCalledWith("Daniel Body Plan", "테스트 알림이에요 🔔");
  });
});

describe("swReady — 서비스워커가 안 생겨도 끝없이 기다리지 않는다", () => {
  it("ready 가 끝나지 않으면 정해진 시간 뒤 null", async () => {
    const { swReady } = await import("../pushStatus.js");
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: new Promise(() => {}) } });
    expect(await swReady(20)).toBe(null);
  });
});
