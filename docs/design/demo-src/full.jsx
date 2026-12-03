import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { HomeAfter } from "./HomeAfter.jsx";
import { HomeB } from "./HomeB.jsx";
import { HomeC } from "./HomeC.jsx";
import { HomeRing, HomeTape, HomeDialLog, HomeDialLogA, HomeSoftH, HomeSoftI, HomeSoftJ } from "./HomeDials.jsx";
import { DietA, DietB, ExA, ExB, DietC, DietD, ExC, ExD } from "./DietEx.jsx";
import { DietLive, ExLive } from "./Live.jsx";
import { Body1, Body2, Body3 } from "./Body.jsx";
import { Stats1, Stats2, Stats3, Stats4 } from "./Stats.jsx";
// 시연 페이지는 어떤 API도 부르지 않는다.
const realFetch = window.fetch.bind(window);
window.fetch = (u, o) => { const s = String(u && u.url ? u.url : u); if (s.includes("/api/")) return Promise.reject(new Error("demo: api blocked")); return realFetch(u, o); };

const VIEWS = [["before", "지금"], ["a", "A"], ["b", "B"], ["c", "C 다이얼"]];
const DIALS = [["c", "C"], ["d", "D"], ["e", "E"], ["f", "F"]];
const MIX = [["a", "A 계기판"], ["f", "F 다이얼+일지"], ["g", "G = F + A 탄단지"]];
const SOFT = [["g", "G"], ["h", "H"], ["i", "I 캡슐"], ["j", "J 기둥"]];
const TOP = [["before", "지금 앱"], ["h", "홈"], ["s", "식단"], ["t", "운동"], ["u", "체성분"]];
const STAT = [["x", "통계 1 도장"], ["y", "2 변화"], ["z", "3 카드"], ["zz", "4 8주 링"]];
const BODY = [["u", "체성분 1 평균선"], ["v", "2 링 셋"], ["w", "3 측정표"]];
const DIET = [["k", "식단 1"], ["l", "식단 2"], ["o", "식단 3"], ["p", "식단 4"]];
const EXR = [["m", "운동 1"], ["n", "운동 2"], ["q", "운동 3"], ["r", "운동 4"]];
const NEXT = [["h", "홈"], ["s", "식단"], ["t", "운동"], ...BODY, ...STAT];
const ALL = [...NEXT, ...DIET, ...EXR, ...VIEWS, ...DIALS, ...MIX, ...SOFT];
const VIEW = { a: HomeAfter, b: HomeB, c: HomeC, d: HomeRing, e: HomeTape, f: HomeDialLog, g: HomeDialLogA, h: HomeSoftH, i: HomeSoftI, j: HomeSoftJ, k: DietA, l: DietB, m: ExA, n: ExB, o: DietC, p: DietD, q: ExC, r: ExD, s: DietLive, t: ExLive, u: Body1, v: Body2, w: Body3, x: Stats1, y: Stats2, z: Stats3, zz: Stats4 };
function Shell({ App }) {
  const init = (new URLSearchParams(location.search).get("v") || "h");
  const [v, setV] = useState(ALL.some((x) => x[0] === init) ? init : "h");
  const [more, setMore] = useState(!NEXT.some((x) => x[0] === init) && init !== "before" && ALL.some((x) => x[0] === init));
  const seg = ([k, label]) => (
    <button key={k} onClick={() => { setV(k); window.scrollTo(0, 0); }} style={{ flex: 1, height: 32, fontSize: 12, fontWeight: 500, border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", padding: 0,
      background: v === k ? "#ededed" : "transparent", color: v === k ? "#141414" : "#a1a1a6" }}>{label}</button>
  );
  return (
    <div>
      <div style={{ position: "sticky", top: 0, zIndex: 9999, background: "#0f0f10", borderBottom: "1px solid rgba(237,237,237,0.08)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 16px 12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#85858b", marginBottom: 8 }}>
            <span>화면 컨셉 · 지어낸 샘플 숫자 · 로그인 없음</span>
            <button onClick={() => setMore(!more)} style={{ border: "none", background: "none", color: "#a1a1a6", fontSize: 11, padding: 0, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>{more ? "지난 안 접기" : "지난 안 보기"}</button>
          </div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4 }}>{TOP.map(seg)}</div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 6 }}>{STAT.map(seg)}</div>

          {more && <>
            <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 8 }}>{BODY.slice(1).map(seg)}</div>
            <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 8 }}>{DIET.map(seg)}</div>
            <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 8 }}>{EXR.map(seg)}</div>
            <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 8 }}>{[...VIEWS.slice(1, 3), ...DIALS].map(seg)}</div>
            <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4, marginTop: 8 }}>{[SOFT[0], SOFT[2], SOFT[3]].map(seg)}</div>
          </>}
        </div>
      </div>
      {v === "before" ? <App /> : React.createElement(VIEW[v], { key: v })}
    </div>
  );
}
import("../src/App.jsx").then(({ default: App }) => createRoot(document.getElementById("root")).render(<Shell App={App} />));
