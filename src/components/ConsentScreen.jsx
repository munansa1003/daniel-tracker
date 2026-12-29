// 친구의 동의 화면(4걸음 d) — 짧은 안내와 체크 2개. 초대 코드 뒤, 가입 화면 앞에 한 번 나온다. 글은 consentText.js.
import { useState } from "react";
import { UI } from "../theme.jsx";
import { APP_NAME } from "../data.js";
import { Icon } from "./ui/Icon.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton } from "./ui/Pill.jsx";
import { CONSENT_BRIEF, CONSENT_CHECKS, PRIVACY_NOTICE } from "../consentText.js";

// 전체 안내 글 — 동의 화면의 "자세히 보기"와 설정의 "개인정보 안내 다시 보기"가 같이 쓴다
export function PrivacyText() {
  return (
    <dl style={{ margin: 0, wordBreak: "keep-all" }}>
      {PRIVACY_NOTICE.map((s, i) => (
        <div key={s.title} style={{ marginTop: i ? 16 : 0 }}>
          <dt style={{ fontSize: UI.fs.base, fontWeight: 600, color: UI.text }}>{s.title}</dt>
          <dd style={{ fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.7, margin: "4px 0 0" }}>{s.body}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ConsentScreen({ onAgree, onSignOut }) {
  const [checked, setChecked] = useState({});
  const [more, setMore] = useState(false);
  const ready = CONSENT_CHECKS.every((c) => checked[c.id]);

  return (
    <div style={{ background: UI.bg, color: UI.text, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "26px 24px 60px", wordBreak: "keep-all" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 48 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: UI.gold }} />
        <span style={{ fontSize: UI.fs.base, fontWeight: 500, letterSpacing: "-0.5px" }}>{APP_NAME}</span>
      </div>
      <h1 style={{ fontSize: UI.fs.h2, fontWeight: 600, letterSpacing: "-0.5px", margin: 0 }}>시작하기 전에</h1>

      <Tile padding={20} style={{ marginTop: 24 }}>
        <ul style={{ margin: 0, padding: "0 0 0 16px", fontSize: UI.fs.base, lineHeight: 1.7 }}>
          {CONSENT_BRIEF.map((line, i) => <li key={line} style={{ marginTop: i ? 8 : 0 }}>{line}</li>)}
        </ul>
        <PillButton tone="soft" aria-expanded={more} onClick={() => setMore((v) => !v)} style={{ width: "100%", marginTop: 16 }}>
          {more ? "접기" : "자세히 보기"}<Icon name={more ? "up" : "down"} size={16} />
        </PillButton>
        {more && <div style={{ marginTop: 20 }}><PrivacyText /></div>}
      </Tile>

      <div style={{ marginTop: 16 }}>
        {CONSENT_CHECKS.map((c) => (
          <label key={c.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, minHeight: UI.hit, padding: "12px 4px", cursor: "pointer", fontSize: UI.fs.base, lineHeight: 1.6 }}>
            <input type="checkbox" checked={!!checked[c.id]} onChange={(e) => { const on = e.target.checked; setChecked((v) => ({ ...v, [c.id]: on })); }}
              style={{ width: 22, height: 22, margin: 0, flexShrink: 0, accentColor: UI.gold, cursor: "pointer" }} />
            <span><span style={{ color: UI.gold }}>(필수)</span> {c.text}</span>
          </label>
        ))}
      </div>

      <PillButton tone={ready ? "gold" : "soft"} disabled={!ready} onClick={() => { if (ready) onAgree(); }}
        style={{ width: "100%", height: 52, borderRadius: 26, marginTop: 16, fontSize: 15, fontWeight: 600, ...(ready ? null : { color: UI.muted, cursor: "not-allowed" }) }}>동의하고 시작</PillButton>
      <div style={{ fontSize: UI.fs.sm, color: UI.sub, textAlign: "center", marginTop: 24 }}>동의하지 않으면 앱을 쓸 수 없어요</div>
      <PillButton tone="ghost" onClick={onSignOut} style={{ width: "100%", textDecoration: "underline" }}>로그아웃</PillButton>
    </div>
  );
}
