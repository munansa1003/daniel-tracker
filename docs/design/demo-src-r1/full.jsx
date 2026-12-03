// 시연 전용(병합 금지 브랜치) — R1~R6(홈·식단·운동·체성분·통계·관리) 전/후를 로그인 없이 눌러 본다.
// "전" = main의 실제 앱(pv/before/src), "후" = 이 브랜치의 실제 앱(src). 둘 다 가짜 인증·가짜 저장소·지어낸 샘플.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import BeforeApp from "./before/src/App.jsx";
import AfterApp from "../src/App.jsx";
// 시연 페이지는 어떤 API도 부르지 않는다.
const realFetch = window.fetch.bind(window);
window.fetch = (u, o) => { const s = String(u && u.url ? u.url : u); if (s.includes("/api/")) return Promise.reject(new Error("demo: api blocked")); return realFetch(u, o); };

function Shell() {
  const init = new URLSearchParams(location.search).get("v");
  const [v, setV] = useState(init === "before" ? "before" : "after");
  const seg = (k, label) => (
    <button key={k} onClick={() => { setV(k); window.scrollTo(0, 0); }} style={{ flex: 1, height: 32, fontSize: 12, fontWeight: 500, border: "none", borderRadius: 16, cursor: "pointer", fontFamily: "inherit", padding: 0,
      background: v === k ? "#efe9de" : "transparent", color: v === k ? "#161513" : "#b0a99b" }}>{label}</button>
  );
  const App = v === "before" ? BeforeApp : AfterApp;
  return (
    <div>
      <div style={{ position: "sticky", top: 0, zIndex: 9999, background: "#0f0e0d", borderBottom: "1px solid rgba(239,233,222,0.08)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 16px 10px" }}>
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 6 }}>R1~R6 전체 시연 · 지어낸 샘플 · 로그인 없음 · 새로고침하면 처음으로</div>
          <div style={{ display: "flex", gap: 4, background: "#211f1c", borderRadius: 20, padding: 4 }}>{seg("before", "전 (지금 앱)")}{seg("after", "후 (새 디자인)")}</div>
        </div>
      </div>
      <App key={v} />
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Shell />);
