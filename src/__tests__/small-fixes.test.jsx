// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 4 "작은 것" — #14 복사한 워치 운동 · #15 "나중에" · #16 진행 사진 다시 불러오기
// · #17 사진 버튼 · #18 확대·키보드 · 글꼴 · 안 쓰는 코드
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
const ROOT = process.cwd(); // vitest 는 저장소 맨 위에서 돈다
const f = (rel) => resolve(ROOT, rel);

const { listMock } = vi.hoisted(() => ({ listMock: vi.fn() }));
vi.mock("../store.js", () => ({
  listProgressPhotos: (...a) => listMock(...a),
  saveProgressPhoto: vi.fn(async () => "id"),
  deleteProgressPhoto: vi.fn(async () => true),
}));

import { asManualCopy } from "../recordSafety.js";
import { isAutoExercise } from "../bulkDelete.js";
import { AdaptiveTdeeCard } from "../components/AdaptiveTdeeCard.jsx";
import { ProgressPhotos } from "../components/ProgressPhotos.jsx";
import { pressable } from "../components/ui/pressable.js";
import { THEME } from "../theme.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const mount = async (el) => {
  const div = document.createElement("div");
  document.body.innerHTML = ""; document.body.appendChild(div);
  await act(async () => { createRoot(div).render(el); });
  return div;
};
const byText = (root, t) => [...root.querySelectorAll("button, [role=button]")].find((b) => b.textContent.trim() === t);

describe("#14 복사한 워치 운동은 손 입력이 된다", () => {
  it("source·device·importKey 를 빼고 kcal·시간·강도는 그대로 → 자동 수신 일괄 삭제 대상 아님", () => {
    const w = { n: "달리기", m: 9.1, duration: 30, kcal: 320, ts: 1, hour: 7, importKey: "k1", source: "watch", device: "Watch" };
    const c = asManualCopy(w);
    expect(c).toEqual({ n: "달리기", m: 9.1, duration: 30, kcal: 320, ts: 1, hour: 7 });
    expect(isAutoExercise(w)).toBe(true);
    expect(isAutoExercise(c)).toBe(false);
    expect(w.source).toBe("watch"); // 원본은 그대로
  });
  it("손 입력 운동은 그대로", () => {
    const h = { n: "걷기", m: 3.5, duration: 30, kcal: 120 };
    expect(asManualCopy(h)).toBe(h);
  });
});

describe("#15 적응형 보정 제안 — '나중에'를 누르면 닫힌다", () => {
  const est = { valid: true, confident: true, measuredTDEE: 2090, formulaMaint: 1745, avgExercise: 400, delta: -55, loggedDays: 25, weighIns: 8, windowDays: 28 };
  const proposal = { delta: -55, current: { k: 1570, c: 119 }, proposed: { k: 1515, c: 105 } };
  it("나중에 → 제안이 사라지고 onSnooze(delta)", async () => {
    const onSnooze = vi.fn(); const onToggle = vi.fn();
    const div = await mount(<AdaptiveTdeeCard estimate={est} adaptiveOn={true} currentAdjust={0} proposal={proposal} onToggle={onToggle} onApply={() => {}} onRevert={() => {}} onSnooze={onSnooze} />);
    expect(div.textContent).toContain("조정할까요");
    await act(async () => { byText(div, "나중에").click(); });
    expect(div.textContent).not.toContain("조정할까요");
    expect(onSnooze).toHaveBeenCalledWith(-55);
    expect(onToggle).not.toHaveBeenCalled();
  });
});

describe("#16 진행 사진 — 불러오기 실패 뒤 다시 불러올 수 있다", () => {
  it("실패 → '다시 불러오기' → 성공하면 사진이 보인다", async () => {
    listMock.mockResolvedValueOnce(null).mockResolvedValueOnce([{ id: "a", date: "2026-12-01", ts: 1, image: "data:image/png;base64,AA" }]);
    const div = await mount(<ProgressPhotos date="2026-12-18" bodyLog={[]} />);
    await act(async () => { div.querySelector('[aria-expanded]').click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(div.textContent).toContain("불러오지 못했어요");
    expect(div.textContent).not.toContain("꾸준히 찍으면"); // 빈 목록 안내로 오인하지 않음
    await act(async () => { byText(div, "다시 불러오기").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(div.querySelectorAll("img")).toHaveLength(1);
  });
});

describe("#17·#18·글꼴·안 쓰는 코드 — 파일 확인", () => {
  const html = readFileSync(f("index.html"), "utf8");
  const app = readFileSync(f("src/App.jsx"), "utf8");
  const vite = readFileSync(f("vite.config.js"), "utf8");
  it("#17 음식 사진 입력에 capture 가 없다(앨범도 고를 수 있음)", () => {
    expect(app).toMatch(/id="photoInput"/);
    expect(app).not.toMatch(/capture="environment"/);
  });
  it("#18 기본 viewport 는 확대를 막지 않는다(아이폰만 입력 칸 자동 확대 방지용 maximum-scale)", () => {
    const meta = html.match(/<meta name="viewport" content="([^"]+)"/)[1];
    expect(meta).not.toMatch(/user-scalable=no/);
    expect(meta).not.toMatch(/maximum-scale/);
    expect(html).toMatch(/iPad\|iPhone\|iPod/);
  });
  it("#18 pressable — Enter·Space 로 누를 수 있다", () => {
    const fn = vi.fn();
    const p = pressable(fn);
    expect(p.role).toBe("button"); expect(p.tabIndex).toBe(0);
    p.onKeyDown({ key: "Enter", preventDefault() {} });
    const el = {};
    p.onKeyDown({ key: " ", currentTarget: el, preventDefault() {} });   // Space 는 떼는 순간(진짜 단추와 같음)
    p.onKeyUp({ key: " ", currentTarget: el, preventDefault() {} });
    // #134 재검수 2차 14 — 다른 곳에서 누른 Space 를 여기서 떼기만 하면 눌리지 않는다
    p.onKeyUp({ key: " ", currentTarget: {}, preventDefault() {} });
    p.onKeyDown({ key: "a", preventDefault() {} });
    expect(fn).toHaveBeenCalledTimes(2);
    // #134 교차 검수 3 — 누르고 있어 반복되는 keydown 은 무시
    p.onKeyDown({ key: "Enter", repeat: true, preventDefault() {} });
    p.onKeyDown({ key: "Enter", repeat: true, preventDefault() {} });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(pressable(fn, { role: "switch", checked: true })["aria-checked"]).toBe(true);
  });
  it("글꼴 — 'Pretendard Variable' 이름을 먼저 찾고, 글꼴 주소는 한 번만 부르며, 오프라인 캐시 규칙이 있다", () => {
    expect(THEME.font.startsWith("'Pretendard Variable'")).toBe(true);
    expect(html).toContain("'Pretendard Variable'");
    const theme = readFileSync(f("src/theme.jsx"), "utf8");
    expect(theme).not.toMatch(/@import url\('https:\/\/cdn\.jsdelivr/);
    expect(vite).toMatch(/orioncactus\\\/pretendard@/);
  });
  it("안 쓰는 코드 — recharts·MiniDonut 없음", () => {
    expect(app).not.toMatch(/from "recharts"/);
    expect(existsSync(f("src/components/MiniDonut.jsx"))).toBe(false);
    const pkg = JSON.parse(readFileSync(f("package.json"), "utf8"));
    expect(pkg.dependencies.recharts).toBeUndefined();
  });
});
