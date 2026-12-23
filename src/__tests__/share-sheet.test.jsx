// @vitest-environment happy-dom
// 친구에게 보내기 창 — 공유창(navigator.share) 성공·취소·실패·지원 안 함·두 번 누름, 복사 실패, 내 문구.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { ShareSheet } from "../components/ShareSheet.jsx";
import { NUDGES } from "../dayCard.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = "2026-12-23";
const meals = [{ n: "우유", k: 130, p: 7, serving: 1, hour: 7 }];
const exercises = [{ n: "러닝", duration: 31, kcal: 312, hour: 6 }];
const setNav = (key, value) => Object.defineProperty(navigator, key, { value, configurable: true, writable: true });

let root, writeText;
beforeEach(() => { document.body.innerHTML = ""; writeText = vi.fn(async () => {}); setNav("clipboard", { writeText }); setNav("share", vi.fn(async () => {})); });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; delete navigator.share; delete navigator.clipboard; });

async function show(over = {}) {
  const p = { date: D, todayStr: D, meals, exercises, exOnly: false, startTab: "card", mine: [], onClose: vi.fn(), onCardOut: vi.fn(), onSaveMine: vi.fn(), ...over };
  function Host() {
    const [tab, setTab] = useState(p.startTab);
    const [mine, setMine] = useState(p.mine);
    return <ShareSheet open {...p} tab={tab} setTab={setTab} mine={mine} onSaveMine={(l) => { p.onSaveMine(l); setMine(l); }} />;
  }
  const div = document.createElement("div");
  document.body.appendChild(div);
  root = createRoot(div);
  await act(async () => { root.render(<Host />); });
  return p;
}
const btn = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);
const click = async (el) => { await act(async () => { el.click(); }); };
const preview = () => document.querySelector("[data-share-preview]").textContent;
const status = () => document.querySelector('[role="status"]').textContent;
const type = async (v) => {
  const el = document.querySelector('input[aria-label="내 문구 적기"]');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("오늘 카드 — 공유창", () => {
  it("누른 그 순간(기다림 없이) 미리보기와 같은 글만 넘기고, 넘긴 뒤 닫는다", async () => {
    const p = await show();
    const text = preview();
    let during = 0;
    await act(async () => { btn("톡방에 보내기").click(); during = navigator.share.mock.calls.length; });
    expect(during).toBe(1);
    expect(navigator.share).toHaveBeenCalledWith({ text });
    expect(p.onCardOut).toHaveBeenCalledTimes(1);
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("보냈어요");
  });

  it("그냥 닫으면(AbortError) 아무 말 없이 고르던 화면이 그대로 남는다", async () => {
    navigator.share = vi.fn(async () => { throw new DOMException("취소", "AbortError"); });
    const p = await show();
    await click(btn("식단"));
    await click(btn("톡방에 보내기"));
    expect(status()).toBe("");
    expect(preview()).not.toContain("우유");
    expect(p.onClose).not.toHaveBeenCalled();
    expect(p.onCardOut).not.toHaveBeenCalled();
  });

  it("안 열리면 글 복사를 권한다", async () => {
    navigator.share = vi.fn(async () => { throw new DOMException("막힘", "NotAllowedError"); });
    const p = await show();
    await click(btn("톡방에 보내기"));
    expect(status()).toContain("글 복사를 눌러 톡에 붙여 넣어 주세요");
    expect(p.onClose).not.toHaveBeenCalled();
    await click(btn("글 복사"));
    expect(writeText).toHaveBeenCalledWith(preview());
  });

  it("공유창이 열려 있는 동안 또 누른 것은 무시하고, 닫힌 뒤에는 다시 된다", async () => {
    let fail;
    navigator.share = vi.fn(() => new Promise((_, rej) => { fail = rej; }));
    await show();
    await click(btn("톡방에 보내기"));
    await click(btn("톡방에 보내기"));
    expect(navigator.share).toHaveBeenCalledTimes(1);
    await act(async () => { fail(new DOMException("취소", "AbortError")); });
    await click(btn("톡방에 보내기"));
    expect(navigator.share).toHaveBeenCalledTimes(2);
  });

  it("공유창이 없는 브라우저: 보내기 대신 '글 복사'가 큰 버튼", async () => {
    delete navigator.share; setNav("share", undefined);
    const p = await show();
    expect(btn("톡방에 보내기")).toBeUndefined();
    expect(btn("글 복사").textContent).toBe("글 복사"); // 아이콘만이 아니라 글자 버튼
    await click(btn("글 복사"));
    expect(writeText).toHaveBeenCalledWith(preview());
    expect(status()).toContain("복사했어요");
    expect(p.onCardOut).toHaveBeenCalledTimes(1);
  });

  it("복사도 안 되면 직접 복사하라고 알리고, 내보낸 것으로 치지 않는다", async () => {
    writeText.mockRejectedValue(new Error("막힘"));
    const p = await show();
    await click(btn("글 복사"));
    expect(status()).toContain("길게 눌러 직접 복사");
    expect(p.onCardOut).not.toHaveBeenCalled();
  });

  it("창을 닫은 뒤 늦게 끝난 공유는 창을 또 닫지 않는다(내보낸 표시는 남긴다)", async () => {
    let done;
    navigator.share = vi.fn(() => new Promise((res) => { done = res; }));
    const p = await show();
    await click(btn("톡방에 보내기"));
    await act(async () => { root.unmount(); });
    await act(async () => { done(); });
    expect(p.onClose).not.toHaveBeenCalled();
    expect(p.onCardOut).toHaveBeenCalledTimes(1);
  });

  it("인터넷이 끊겨도 글과 버튼은 그대로", async () => {
    setNav("onLine", false);
    try {
      await show();
      expect(btn("톡방에 보내기").disabled).toBe(false);
      await click(btn("톡방에 보내기"));
      expect(navigator.share).toHaveBeenCalledTimes(1);
    } finally { delete navigator.onLine; }
  });
});

describe("오늘 카드 — 무엇을 보낼지", () => {
  it("운동만 한 날: 식단 버튼은 흐리고 못 누른다 / 밥만 적은 날은 반대", async () => {
    await show({ meals: [] });
    expect(btn("식단").disabled).toBe(true);
    expect(btn("식단").getAttribute("aria-pressed")).toBe("false");
    expect(preview()).toBe("12월 23일 (수)\n💪 러닝 31분 312kcal");
    await act(async () => { root.unmount(); });
    await show({ exercises: [] });
    expect(btn("운동").disabled).toBe(true);
    expect(preview()).toContain("🍚 아침 우유");
  });

  it("아무 기록도 없는 날: 보내기·복사는 잠기고 재촉은 보낼 수 있다", async () => {
    await show({ meals: [], exercises: [] });
    expect(btn("톡방에 보내기").disabled).toBe(true);
    expect(btn("글 복사").disabled).toBe(true);
    expect(preview()).toContain("아직 적은 기록이 없어요");
    await click(btn("재촉"));
    await click(btn(NUDGES[0]));
    expect(navigator.share).toHaveBeenCalledWith({ text: NUDGES[0] });
  });

  it("둘 다 끄면 보내기가 잠긴다", async () => {
    await show();
    await click(btn("운동")); await click(btn("식단"));
    expect(btn("톡방에 보내기").disabled).toBe(true);
    expect(preview()).toContain("골라 주세요");
  });

  it("알림 띠로 열면 운동만 켜진 채 시작한다", async () => {
    await show({ exOnly: true });
    expect(btn("식단").getAttribute("aria-pressed")).toBe("false");
    expect(preview()).not.toContain("우유");
  });

  it("지난 날짜를 보고 있으면 그 날짜의 카드", async () => {
    await show({ date: "2026-12-20" });
    expect(btn("이날 카드")).toBeTruthy();
    expect(preview()).toContain("12월 20일 (일)");
  });
});

describe("재촉", () => {
  it("문구만 넘기고, 카드를 내보낸 것으로 치지 않는다", async () => {
    const p = await show({ startTab: "nudge", mine: ["나가자"] });
    await click(btn("나가자"));
    expect(navigator.share).toHaveBeenCalledWith({ text: "나가자" });
    expect(p.onCardOut).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it("공유창이 안 열리면 그 문구와 글 복사 버튼을 보여 준다", async () => {
    navigator.share = vi.fn(async () => { throw new Error("막힘"); });
    await show({ startTab: "nudge" });
    await click(btn(NUDGES[1]));
    expect(status()).toContain(NUDGES[1]);
    await click(btn("글 복사"));
    expect(writeText).toHaveBeenCalledWith(NUDGES[1]);
  });

  it("공유창이 없으면 누를 때 복사된다", async () => {
    delete navigator.share; setNav("share", undefined);
    await show({ startTab: "nudge" });
    await click(btn(NUDGES[2]));
    expect(writeText).toHaveBeenCalledWith(NUDGES[2]);
  });

  it("내 문구 더하기·지우기, 같은 문구 안내, 10개면 적는 칸 대신 안내", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => `문구${i}`);
    const p = await show({ startTab: "nudge", mine: nine });
    await type("문구3");
    await click(btn("내 문구 저장"));
    expect(document.querySelector('[role="alert"]').textContent).toContain("이미");
    expect(p.onSaveMine).not.toHaveBeenCalled();
    await type("  새 문구 ");
    await click(btn("내 문구 저장"));
    expect(p.onSaveMine).toHaveBeenLastCalledWith([...nine, "새 문구"]);
    expect(document.querySelector("input")).toBeNull();
    expect(document.body.textContent).toContain("10개를 모두 채웠어요");
    await click(btn("문구 지우기: 문구0"));
    expect(p.onSaveMine).toHaveBeenLastCalledWith([...nine.slice(1), "새 문구"]);
    expect(document.querySelector("input")).toBeTruthy();
  });

  it("빈칸만 적으면 저장 버튼이 잠긴다", async () => {
    await show({ startTab: "nudge" });
    await type("   ");
    expect(btn("내 문구 저장").disabled).toBe(true);
  });
});
