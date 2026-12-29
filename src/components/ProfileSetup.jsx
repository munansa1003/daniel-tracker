import { useState } from "react";
import { PROFILE_COLORS, UI, NUM } from "../theme.jsx";
import { FIELD } from "./ui/Field.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton } from "./ui/Pill.jsx";
import { friendTargets, readSetup, FRIEND_ACTIVITY, FRIEND_DEFICIT } from "../friendTargets.js";

// uid 기반 결정적 색상 (프로필 목록이 없어져 순번 대신 시드 사용)
const colorOf = (colorSeed) => PROFILE_COLORS[String(colorSeed || "").split("").reduce((s, ch) => s + ch.charCodeAt(0), 0) % PROFILE_COLORS.length];

// 프로필 온보딩 (경로 B, 운영자용. 친구는 아래 FriendSetup) — 첫 로그인 시 이름·키·나이·목표 체지방을 입력받아
// users/{uid}/data/profile 로 저장한다. 키·나이는 목표 계산(calcTargets)의 필수 입력이라
// 기본값(175/35) 하드코딩 대신 여기서 반드시 받는다. 비밀번호는 Firebase Auth가 대체해 제거.
export function ProfileSetup({ onSave, onCancel, defaultName, colorSeed }) {
  const [name, setName] = useState(defaultName || "");
  const [height, setHeight] = useState("");
  const [age, setAge] = useState("");
  const [targetFat, setTargetFat] = useState("15");
  const color = colorOf(colorSeed);

  const valid = name.trim() && parseFloat(height) > 0 && parseInt(age) > 0;
  const is = { width: "100%", padding: "12px", background: "#2e2b27", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#efe9de", fontSize: 15, boxSizing: "border-box", marginBottom: 10 };

  return (
    <div style={{ background: "#211f1c", borderRadius: 14, padding: 20 }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ width: 60, height: 60, borderRadius: "50%", background: color, margin: "0 auto 10px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 500, color: "#fff" }}>
          {name ? name.charAt(0).toUpperCase() : "?"}
        </div>
        <div style={{ fontSize: 14, color: "#857f73" }}>프로필 설정</div>
        <div style={{ fontSize: 11, color: "#857f73", marginTop: 4 }}>키·나이는 목표 칼로리 계산에 사용돼요</div>
      </div>

      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>이름 *</div>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="예: 민준" style={is} />

      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>키 (cm) *</div>
      <input type="number" value={height} onChange={e => setHeight(e.target.value)} placeholder="예: 175" style={is} />

      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>나이 *</div>
      <input type="number" value={age} onChange={e => setAge(e.target.value)} placeholder="예: 35" style={is} />

      <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>목표 체지방률 (%)</div>
      <input type="number" value={targetFat} onChange={e => setTargetFat(e.target.value)} placeholder="예: 15" style={is} />

      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        {onCancel && <button onClick={onCancel} style={{ flex: 1, padding: 14, background: "#2e2b27", border: "none", borderRadius: 16, color: "#b0a99b", fontSize: 15, cursor: "pointer" }}>취소</button>}
        <button disabled={!valid} onClick={() => onSave({
          name: name.trim(),
          height: parseFloat(height),
          age: parseInt(age),
          targetFat: parseFloat(targetFat) || 15,
          color,
          createdAt: new Date().toISOString()
        })} style={{ flex: 1, padding: 14, background: valid ? "#d4af37" : "#2e2b27", border: "none", borderRadius: 16, color: valid ? "#161513" : "#857f73", fontSize: 15, fontWeight: 500, cursor: valid ? "pointer" : "not-allowed" }}>시작하기</button>
      </div>
    </div>
  );
}

/* 친구 가입 화면 — 적는 대로 하루 목표가 아래에 보인다(4걸음 b). 계산과 받는 범위는 friendTargets.js.
   initial: 표시가 깨진 프로필을 다시 물을 때의 저장값. 멀쩡한 칸은 채워 두고, 색·만든 날 같은 나머지는 지킨다. */
export function FriendSetup({ onSave, defaultName, colorSeed, initial }) {
  const old = initial && typeof initial === "object" && !Array.isArray(initial) ? initial : {};
  const [form, setForm] = useState(() => {
    const kept = readSetup({ ...old, name: "" });
    const text = (k) => (kept.value[k] === null || kept.bad.includes(k) ? "" : String(kept.value[k]));
    return { name: typeof old.name === "string" && old.name ? old.name : defaultName || "", sex: kept.value.sex, height: text("height"), age: text("age"), startWeight: text("startWeight") };
  });
  const [left, setLeft] = useState({}); // 다 적고 떠난 칸 — 적는 중에는 빨간 테를 두르지 않는다
  const put = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const { value, bad, missing, problem, ready } = readSetup(form);
  const t = ready ? friendTargets(value.startWeight, value) : null;

  const label = { display: "block", fontSize: UI.fs.sm, color: UI.sub, margin: "0 4px 8px" };
  const numField = (k, title, unit, placeholder) => {
    const wrong = bad.includes(k) && left[k];
    return (
      <div style={{ flex: "1 1 120px", minWidth: 0 }}>
        <label htmlFor={`setup-${k}`} style={label}>{title} ({unit})</label>
        <input id={`setup-${k}`} type="number" inputMode={k === "age" ? "numeric" : "decimal"} value={form[k]} placeholder={placeholder}
          aria-invalid={wrong || undefined} aria-describedby="setup-problem"
          onChange={(e) => put(k, e.target.value)} onBlur={() => setLeft((l) => ({ ...l, [k]: true }))}
          style={{ ...FIELD, ...NUM, ...(wrong ? { boxShadow: `inset 0 0 0 1.5px ${UI.warn}` } : null) }} />
      </div>
    );
  };
  const start = () => {
    if (problem) return;
    onSave({ ...old, name: form.name.trim(), ...value, plan: "std", color: old.color || colorOf(colorSeed), createdAt: old.createdAt || new Date().toISOString() });
  };

  return (
    <div style={{ color: UI.text, wordBreak: "keep-all" }}>
      <h1 style={{ fontSize: UI.fs.h2, fontWeight: 600, letterSpacing: "-0.5px", margin: 0 }}>프로필 설정</h1>
      <div style={{ fontSize: UI.fs.md, color: UI.sub, marginTop: 8, lineHeight: 1.6 }}>
        {initial ? "저장된 값을 읽지 못한 칸이 있어요. 다시 적어 주세요. 기록은 그대로 있습니다." : "적는 대로 하루 목표가 아래에 보여요."}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 24 }}>
        <div>
          <label htmlFor="setup-name" style={label}>이름</label>
          <input id="setup-name" value={form.name} onChange={(e) => put("name", e.target.value)} placeholder="예: 민준" style={FIELD} />
        </div>
        <div role="group" aria-labelledby="setup-sex">
          <span id="setup-sex" style={label}>성별</span>
          <div style={{ display: "flex", gap: 8 }}>
            {[["f", "여성"], ["m", "남성"]].map(([k, l]) => (
              <PillButton key={k} tone={form.sex === k ? "solid" : "soft"} aria-pressed={form.sex === k} onClick={() => put("sex", k)}
                style={{ flex: 1, height: 48, borderRadius: 24, fontSize: 15, fontWeight: form.sex === k ? 600 : 500 }}>{l}</PillButton>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px 8px" }}>
          {numField("height", "키", "cm", "예: 165")}
          {numField("age", "나이", "세", "예: 35")}
          {numField("startWeight", "지금 체중", "kg", "예: 60")}
        </div>
      </div>

      <Tile padding={20} style={{ marginTop: 24 }}>
        <div style={{ fontSize: UI.fs.md, color: UI.sub }}>하루 목표 · 감량 모드</div>
        {t ? (<>
          <div style={{ marginTop: 4, ...NUM }}>
            <span style={{ fontSize: 40, fontWeight: 400, letterSpacing: "-0.03em" }}>{t.k.toLocaleString()}</span>
            <span style={{ fontSize: UI.fs.base, color: UI.muted }}> kcal</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: UI.fs.base, marginTop: 8, ...NUM }}>
            {[["단백질", t.p], ["탄수", t.c], ["지방", t.f]].map(([l, v]) => <span key={l}><span style={{ color: UI.sub }}>{l}</span> {v}g</span>)}
          </div>
          <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 12, lineHeight: 1.6 }}>
            {/* 안전선에 걸려 기초대사량으로 올린 사람에게는 "300 뺀 값"이 틀린 말이다 */}
            {t.k === friendTargets(value.startWeight, value, "maintain").k - FRIEND_DEFICIT
              ? `운동을 뺀 하루 소모(기초대사량×${FRIEND_ACTIVITY})에서 ${FRIEND_DEFICIT}kcal를 뺀 값이에요.`
              : "기초대사량보다 적게 먹지 않도록 맞춘 값이에요."} 운동을 적으면 태운 열량의 절반만큼 늘어나요.
          </div>
        </>) : (
          <div style={{ fontSize: UI.fs.base, color: UI.muted, marginTop: 8, lineHeight: 1.6 }}>
            {missing.length ? `${missing.join(" · ")} 칸을 채우면 여기에 보여요` : "적은 값을 확인하면 여기에 보여요"}
          </div>
        )}
      </Tile>

      <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "16px 4px 0", lineHeight: 1.6 }}>건강 문제가 있으면 목표를 정하기 전에 전문가와 상의하세요.</div>
      <PillButton tone={problem ? "soft" : "gold"} disabled={!!problem} aria-describedby="setup-problem" onClick={start}
        style={{ width: "100%", height: 52, borderRadius: 26, marginTop: 16, fontSize: 15, fontWeight: 600, ...(problem ? { color: UI.muted, cursor: "not-allowed" } : null) }}>시작하기</PillButton>
      <div id="setup-problem" role="status" style={{ minHeight: 20, fontSize: UI.fs.sm, color: bad.some((k) => left[k]) ? UI.warn : UI.sub, textAlign: "center", marginTop: 8, lineHeight: 1.6 }}>{problem}</div>
    </div>
  );
}
