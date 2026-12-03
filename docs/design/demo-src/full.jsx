import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { HomeAfter } from "./HomeAfter.jsx";
import { HomeB } from "./HomeB.jsx";
import { HomeC } from "./HomeC.jsx";
import { HomeRing, HomeTape, HomeDialLog, HomeDialLogA, HomeSoftH, HomeSoftI, HomeSoftJ } from "./HomeDials.jsx";
// 시연 페이지는 어떤 API도 부르지 않는다.
const realFetch = window.fetch.bind(window);
window.fetch = (u, o) => { const s = String(u && u.url ? u.url : u); if (s.includes("/api/")) return Promise.reject(new Error("demo: api blocked")); return realFetch(u, o); };

const VIEWS = [["before", "지금"], ["a", "A 계기판"], ["b", "B 일지"], ["c", "C 다이얼"]];
const DIALS = [["c", "C 반원"], ["d", "D 큰 원"], ["e", "E 체중계 창"], ["f", "F 다이얼+일지"]];
const MIX = [["a", "A 계기판"], ["f", "F 다이얼+일지"], ["g", "G = F + A 탄단지"]];
const SOFT = [["g", "G"], ["h", "H 둥근 링"], ["i", "I 캡슐"], ["j", "J 기둥"]];
const ALL = [...VIEWS, ...DIALS, ...MIX, ...SOFT];
const VIEW = { a: HomeAfter, b: HomeB, c: HomeC, d: HomeRing, e: HomeTape, f: HomeDialLog, g: HomeDialLogA, h: HomeSoftH, i: HomeSoftI, j: HomeSoftJ };
function Shell({ App }) {
  const init = (new URLSearchParams(location.search).get("v") || "a");
  const [v, setV] = useState(ALL.some((x) => x[0] === init) ? init : "a");
  const seg = ([k, label]) => (
    <button key={k} onClick={() => { setV(k); window.scrollTo(0, 0); }} style={{ flex: 1, height: 36, fontSize: 12, fontWeight: 500, border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", padding: 0,
      background: v === k ? "#ededed" : "transparent", color: v === k ? "#141414" : "#a1a1a6" }}>{label}</button>
  );
  return (
    <div>
      <div style={{ position: "sticky", top: 0, zIndex: 9999, background: "#0f0f10", borderBottom: "1px solid rgba(237,237,237,0.08)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 16px 12px" }}>
          <div style={{ fontSize: 11, color: "#85858b", marginBottom: 8 }}>홈 화면 컨셉 비교 · 지어낸 샘플 숫자 · 로그인 없음</div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4 }}>{VIEWS.slice(0, 3).map(seg)}</div>
          <div style={{ fontSize: 11, color: "#85858b", margin: "8px 0 4px" }}>다이얼 계열</div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4 }}>{DIALS.map(seg)}</div>
          <div style={{ fontSize: 11, color: "#85858b", margin: "8px 0 4px" }}>G 계열 (다이얼+일지 뼈대)</div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4 }}>{SOFT.map(seg)}</div>
        </div>
      </div>
      {v === "before" ? <App /> : React.createElement(VIEW[v], { key: v })}
    </div>
  );
}
import("../src/App.jsx").then(({ default: App }) => createRoot(document.getElementById("root")).render(<Shell App={App} />));
