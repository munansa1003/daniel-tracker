import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { HomeAfter } from "./HomeAfter.jsx";
// 시연 페이지는 어떤 API도 부르지 않는다.
const realFetch = window.fetch.bind(window);
window.fetch = (u, o) => { const s = String(u && u.url ? u.url : u); if (s.includes("/api/")) return Promise.reject(new Error("demo: api blocked")); return realFetch(u, o); };

function Shell({ App }) {
  const [v, setV] = useState("after");
  const seg = (k, label) => (
    <button onClick={() => { setV(k); window.scrollTo(0, 0); }} style={{ flex: 1, height: 36, fontSize: 13, fontWeight: 500, border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit",
      background: v === k ? "#ededed" : "transparent", color: v === k ? "#141414" : "#a1a1a6" }}>{label}</button>
  );
  return (
    <div>
      <div style={{ position: "sticky", top: 0, zIndex: 9999, background: "#0f0f10", borderBottom: "1px solid rgba(237,237,237,0.08)" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "8px 16px 12px" }}>
          <div style={{ fontSize: 11, color: "#85858b", marginBottom: 8 }}>시연 · 지어낸 샘플 숫자 · 로그인 없음 · 저장 안 됨</div>
          <div style={{ display: "flex", gap: 4, background: "#19191b", borderRadius: 12, padding: 4 }}>
            {seg("before", "전 · 지금 앱")}{seg("after", "후 · 홈 다듬기")}
          </div>
        </div>
      </div>
      {v === "before" ? <App /> : <HomeAfter />}
    </div>
  );
}
import("../src/App.jsx").then(({ default: App }) => createRoot(document.getElementById("root")).render(<Shell App={App} />));
