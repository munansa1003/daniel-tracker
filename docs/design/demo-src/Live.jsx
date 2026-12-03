// 시연용 — 확정안(식단 4 · 운동 3)에 기록 입력 흐름을 붙인 눌러 보는 예시.
// 여기서 넣고 고치고 지우는 것은 화면 안에서만 바뀌고 어디에도 저장되지 않는다.
import React, { useState } from "react";
import { fmt, num, Icon, I } from "./homeData.jsx";
import { C, rise, tile, X, data, Shell, H, Pillars, Spark, arcPath } from "./DietEx.jsx";

const PER = [["새벽", 0, 5, 3], ["아침", 6, 10, 8], ["점심", 11, 16, 12], ["저녁", 17, 20, 19], ["야간", 21, 23, 21]];
const perOf = (h) => PER.findIndex(([, a, b]) => h >= a && h <= b);
const hh = (h) => String(h).padStart(2, "0");
const MY_FOOD = [{ n: "그릭요거트 150g", k: 140, p: 14, c: 8, f: 5 }, { n: "바나나 1개", k: 105, p: 1, c: 27, f: 0 }, { n: "삶은 달걀 2개", k: 150, p: 13, c: 1, f: 10 }, { n: "현미밥 200g", k: 300, p: 6, c: 65, f: 2 }, { n: "닭가슴살 150g", k: 165, p: 35, c: 0, f: 2 }, { n: "단백질 쉐이크", k: 130, p: 24, c: 5, f: 2 }, { n: "연어 스테이크 150g", k: 310, p: 30, c: 0, f: 20 }];
const SHARED_FOOD = [{ n: "고구마 150g", k: 190, p: 2, c: 45, f: 0 }, { n: "두부 반 모", k: 120, p: 13, c: 3, f: 7 }, { n: "샐러드", k: 80, p: 3, c: 10, f: 3 }, { n: "닭볶음탕 1인분", k: 380, p: 32, c: 18, f: 19, ai: true }];
const MY_EX = [{ n: "근력 운동", m: 5 }, { n: "걷기", m: 4 }, { n: "실내 자전거", m: 7 }];
const SHARED_EX = [{ n: "달리기", m: 8 }, { n: "수영", m: 6 }, { n: "요가", m: 2.5 }];
const exKcal = (m, min) => Math.round(m * 0.945 * min);

export const pill = { height: 44, borderRadius: 22, padding: "0 16px", display: "flex", alignItems: "center", gap: 8, background: C.chip, fontSize: 14, color: C.text, border: "none", fontFamily: "inherit", cursor: "pointer" };
export const field = { width: "100%", height: 48, borderRadius: 24, background: C.chip, border: "none", color: C.text, fontSize: 15, padding: "0 20px", boxSizing: "border-box", fontFamily: "inherit", outline: "none" };
export const lab = { fontSize: 12, color: C.sub, margin: "16px 4px 8px" };
export const Btn = ({ children, onClick, kind = "ghost", style }) => <button onClick={onClick} style={{ ...pill, justifyContent: "center", height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600, background: kind === "gold" ? C.gold : kind === "danger" ? "rgba(229,72,77,0.16)" : C.chip, color: kind === "gold" ? C.bg : kind === "danger" ? C.bad : C.text, ...style }}>{children}</button>;
export const Stepper = ({ v, set, step, min, unit }) => (
  <span style={{ display: "inline-flex", alignItems: "center", height: 40, borderRadius: 20, background: C.chip, ...num }}>
    <button onClick={() => set(Math.max(min, +(v - step).toFixed(1)))} style={{ width: 40, height: 40, border: "none", background: "none", color: C.sub, fontSize: 20, cursor: "pointer" }}>−</button>
    <span style={{ minWidth: 44, textAlign: "center", fontSize: 14 }}>{v}{unit}</span>
    <button onClick={() => set(+(v + step).toFixed(1))} style={{ width: 40, height: 40, border: "none", background: "none", color: C.sub, fontSize: 20, cursor: "pointer" }}>+</button>
  </span>
);
const HourPick = ({ hour, setHour, label }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <span style={{ fontSize: 13, color: C.sub, width: 64 }}>{label}</span>
    <select value={hour} onChange={(e) => setHour(+e.target.value)} style={{ ...field, flex: 1, height: 44, appearance: "none", WebkitAppearance: "none" }}>
      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}:00 {PER[perOf(h)][0]}</option>)}
    </select>
    <button onClick={() => setHour(new Date().getHours())} style={{ ...pill, color: C.sub, fontSize: 13 }}>지금</button>
  </div>
);
export function Sheet({ title, onClose, children }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9000 }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxWidth: 480, margin: "0 auto", maxHeight: "86vh", overflowY: "auto", background: C.tile, borderRadius: "28px 28px 0 0", padding: "12px 20px 32px", boxSizing: "border-box", color: C.text, animation: "bp-sheet 280ms cubic-bezier(0.22,1,0.36,1) both" }}>
        <style>{`@keyframes bp-sheet { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }`}</style>
        <div style={{ width: 40, height: 4, borderRadius: 2, background: C.fill, margin: "0 auto 16px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <span style={{ fontSize: 18, fontWeight: 600 }}>{title}</span>
          <button onClick={onClose} style={{ ...pill, height: 36, fontSize: 13, color: C.sub }}>닫기</button>
        </div>
        {children}
        <div style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 20 }}>시연 화면입니다. 여기서 바꾼 것은 저장되지 않습니다.</div>
      </div>
    </div>
  );
}
export const Toast = ({ t }) => t ? <div style={{ position: "fixed", left: 0, right: 0, bottom: 88, zIndex: 9500, display: "flex", justifyContent: "center", pointerEvents: "none" }}><span style={{ ...pill, background: C.text, color: C.bg, fontWeight: 600 }}>{t}</span></div> : null;
export function useToast() { const [t, setT] = useState(""); return [t, (m) => { setT(m); setTimeout(() => setT(""), 1600); }]; }
const SrcLabel = ({ c, children }) => <div style={{ fontSize: 12, color: C.sub, margin: "16px 4px 4px", display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: c }} />{children}</div>;
const Copy = ({ label, items, onOne, onAll, onDate }) => (
  <>
    <div style={lab}>{label}</div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {items.map((it, i) => <button key={i} onClick={() => onOne(it)} style={{ ...pill, height: 36, fontSize: 13, background: C.chip }}>{it.label}<span style={{ color: C.muted, display: "flex" }}><Icon d={X.plus} size={14} /></span></button>)}
    </div>
    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
      <Btn onClick={onAll} style={{ flex: 1, height: 44, fontSize: 13 }}>어제 전체 가져오기</Btn>
      <Btn onClick={onDate} style={{ flex: 1, height: 44, fontSize: 13 }}>날짜 골라 가져오기</Btn>
    </div>
  </>
);

/* ───────── 식단 (확정안 4 + 입력) ───────── */
function FoodSheet({ hour0, yesterday, onAdd, onClose }) {
  const [hour, setHour] = useState(hour0); const [q, setQ] = useState(""); const [qty, setQty] = useState({});
  const [mode, setMode] = useState("search"); const [ai, setAi] = useState(false);
  const [photo, setPhoto] = useState([{ n: "현미밥", g: 200, k: 300, p: 6, c: 65, f: 2, on: true }, { n: "제육볶음", g: 150, k: 320, p: 24, c: 12, f: 20, on: true }, { n: "김치", g: 40, k: 15, p: 1, c: 3, f: 0, on: false }]);
  const [m, setM] = useState({ n: "", u: "", p: "", c: "", f: "" });
  const match = (l) => (q.trim() ? l.filter((f) => f.n.includes(q.trim())) : l.slice(0, 3));
  const my = match(MY_FOOD), sh = q.trim() ? match(SHARED_FOOD) : [];
  const Row = ({ f, id }) => { const s = qty[id] ?? 1; return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 4px" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15 }}>{f.n}{f.ai && <span style={{ fontSize: 10, color: C.gold, marginLeft: 6 }}>AI</span>}</span>
        <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2, ...num }}>단 {f.p} · 탄 {f.c} · 지 {f.f} · {f.k} kcal</span>
      </span>
      <Stepper v={s} set={(v) => setQty({ ...qty, [id]: v })} step={0.5} min={0.5} unit="" />
      <button onClick={() => onAdd([{ ...f, serving: s, hour }])} style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: C.gold, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Icon d={X.plus} size={20} sw={2} /></button>
    </div>); };
  const macroK = Math.round((+m.p || 0) * 4 + (+m.c || 0) * 4 + (+m.f || 0) * 9);
  return (
    <Sheet title={mode === "manual" ? "직접 입력" : mode === "photo" ? "사진으로 넣기" : "음식 넣기"} onClose={onClose}>
      <HourPick hour={hour} setHour={setHour} label="식사 시간" />
      {mode === "search" && <>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input value={q} onChange={(e) => { setQ(e.target.value); setAi(false); }} placeholder="음식 검색 (예: 닭가슴살)" style={{ ...field, flex: 1 }} />
          <button onClick={() => setMode("photo")} aria-label="사진으로 넣기" style={{ width: 48, height: 48, borderRadius: 24, border: "none", background: C.text, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}><Icon d={X.cam} /></button>
        </div>
        {my.length > 0 && <><SrcLabel c="#4cc38a">{q.trim() ? `내 음식 (${my.length})` : "자주 먹는 음식"}</SrcLabel>{my.map((f, i) => <Row key={f.n} f={f} id={"m" + i} />)}</>}
        {sh.length > 0 && <><SrcLabel c={C.gold}>모두의 음식 ({sh.length})</SrcLabel>{sh.map((f, i) => <Row key={f.n} f={f} id={"s" + i} />)}</>}
        {q.trim() && !ai && <Btn onClick={() => setAi(true)} style={{ width: "100%", marginTop: 12, height: 44, fontSize: 13, color: C.gold }}>{my.length + sh.length ? "원하는 음식이 없나요? AI에게 묻기" : `"${q.trim()}" AI에게 묻기`}</Btn>}
        {ai && <><SrcLabel c={C.gold}>AI 분석 결과 (시연용 예시 숫자)</SrcLabel><Row f={{ n: q.trim(), k: 240, p: 12, c: 28, f: 9, ai: true }} id="ai" /></>}
        {q.trim() && <Btn onClick={() => { setM({ ...m, n: q.trim() }); setMode("manual"); }} style={{ width: "100%", marginTop: 8, height: 44, fontSize: 13, color: C.sub }}>직접 입력하기</Btn>}
        {!q.trim() && <Copy label="어제 먹은 것" items={yesterday.map((y) => ({ ...y, label: y.n }))} onOne={(y) => onAdd([{ ...y, hour }])} onAll={() => onAdd(yesterday)} onDate={() => onAdd(yesterday.slice(0, 2), "날짜를 고르는 달력이 열립니다 (시연: 2개 가져옴)")} />}
      </>}
      {mode === "photo" && <>
        <div style={{ ...lab, color: C.gold }}>실제 앱에서는 카메라가 열리고 AI가 사진을 분석합니다. 아래는 예시 결과입니다.</div>
        {photo.map((f, i) => (
          <div key={f.n} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 4px", opacity: f.on ? 1 : 0.45 }}>
            <button onClick={() => setPhoto(photo.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} style={{ width: 28, height: 28, borderRadius: 14, border: f.on ? "none" : `1.5px solid ${C.muted}`, background: f.on ? C.gold : "transparent", color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>{f.on && <Icon d={I.check} size={16} sw={2} />}</button>
            <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15 }}>{f.n}</span><span style={{ display: "block", fontSize: 12, color: C.muted, ...num }}>{Math.round(f.k * f.g / (i === 0 ? 200 : i === 1 ? 150 : 40))} kcal</span></span>
            {f.on && <Stepper v={f.g} set={(v) => setPhoto(photo.map((x, j) => (j === i ? { ...x, g: v } : x)))} step={10} min={10} unit="g" />}
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <Btn onClick={() => setMode("search")} style={{ flex: 1 }}>취소</Btn>
          <Btn kind="gold" onClick={() => onAdd(photo.filter((f) => f.on).map((f, i) => ({ n: f.n, k: f.k, p: f.p, c: f.c, f: f.f, serving: 1, hour })))} style={{ flex: 2 }}>{photo.filter((f) => f.on).length}개 넣기</Btn>
        </div>
      </>}
      {mode === "manual" && <>
        <div style={lab}>음식 이름</div><input value={m.n} onChange={(e) => setM({ ...m, n: e.target.value })} placeholder="예: 닭볶음탕 1인분" style={field} />
        <div style={lab}>기준량</div><input value={m.u} onChange={(e) => setM({ ...m, u: e.target.value })} placeholder="예: 100g, 1그릇, 1개" style={field} />
        <div style={{ display: "flex", gap: 8 }}>
          {[["p", "단백질(g)"], ["c", "탄수화물(g)"], ["f", "지방(g)"]].map(([k, l]) => <div key={k} style={{ flex: 1 }}><div style={lab}>{l}</div><input type="number" inputMode="decimal" value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} placeholder="0" style={{ ...field, padding: "0 12px", textAlign: "center" }} /></div>)}
        </div>
        <div style={{ ...lab, display: "flex", justifyContent: "space-between" }}><span>칼로리</span><span>자동 계산 (끄고 직접 적을 수도 있음)</span></div>
        <div style={{ ...field, display: "flex", alignItems: "center", color: C.sub, ...num }}>{macroK} kcal</div>
        <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
          <Btn onClick={() => setMode("search")} style={{ flex: 1 }}>취소</Btn>
          <Btn kind="gold" onClick={() => m.n.trim() && onAdd([{ n: m.n.trim(), k: macroK, p: +m.p || 0, c: +m.c || 0, f: +m.f || 0, serving: 1, hour }])} style={{ flex: 2, opacity: m.n.trim() ? 1 : 0.4 }}>저장하고 넣기</Btn>
        </div>
      </>}
    </Sheet>
  );
}
function EditMeal({ meal, onSave, onDelete, onClose }) {
  const [s, setS] = useState(meal.serving); const [hour, setHour] = useState(meal.hour);
  return (
    <Sheet title={meal.n} onClose={onClose}>
      <div style={{ fontSize: 13, color: C.sub, marginBottom: 16, ...num }}>단 {Math.round(meal.p * s)} · 탄 {Math.round(meal.c * s)} · 지 {Math.round(meal.f * s)} · {fmt(meal.k * s)} kcal</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}><span style={{ fontSize: 13, color: C.sub, width: 64 }}>수량</span><Stepper v={s} set={setS} step={0.5} min={0.5} unit="" /></div>
      <HourPick hour={hour} setHour={setHour} label="식사 시간" />
      <div style={{ display: "flex", gap: 8, marginTop: 24 }}>
        <Btn kind="danger" onClick={onDelete}>삭제</Btn><Btn onClick={onClose} style={{ flex: 1 }}>취소</Btn><Btn kind="gold" onClick={() => onSave({ serving: s, hour })} style={{ flex: 2 }}>저장</Btn>
      </div>
    </Sheet>
  );
}
export function DietLive() {
  const D = data(); const r = 20, len = 2 * Math.PI * r;
  const [meals, setMeals] = useState(D.meals); const [open, setOpen] = useState({ 1: true }); const [add, setAdd] = useState(null); const [edit, setEdit] = useState(null);
  const [range, setRange] = useState("1달"); const [toast, say] = useToast();
  const sum = (ms, k) => Math.round(ms.reduce((a, m) => a + m[k] * m.serving, 0));
  const intake = sum(meals, "k"), P = sum(meals, "p"), Cb = sum(meals, "c"), F = sum(meals, "f");
  const adj = intake - Math.round(D.exKcal * 0.5), left = D.T - adj;
  const slots = PER.map(([p, , , def], i) => ({ p, def, i, items: meals.map((m, idx) => ({ ...m, idx })).filter((m) => perOf(m.hour) === i) }));
  const lastFilled = Math.max(-1, ...slots.filter((g) => g.items.length).map((g) => g.i));
  const next = slots.find((g) => g.i > lastFilled) || null;
  const remain = Math.max(1, slots.filter((g) => g.i > lastFilled).length);
  const shown = slots.filter((g) => g.items.length || (g.i >= 1 && g.i <= 3));
  const hidden = slots.filter((g) => !shown.includes(g));
  const mk = P * 4 + Cb * 4 + F * 9 || 1; const ratio = [["단백질", P * 4, 40], ["탄수", Cb * 4, 35], ["지방", F * 9, 25]].map(([l, v, t]) => [l, Math.round((v / mk) * 100), t]);
  const buckets = PER.map(([l], i) => ({ l, v: Math.round(meals.filter((m) => perOf(m.hour) === i).reduce((a, m) => a + m.k * m.serving, 0)) }));
  const yest = MY_FOOD.slice(0, 5).map((f) => ({ ...f, serving: 1, hour: 12 }));
  const doAdd = (items, msg) => { setMeals([...meals, ...items]); setAdd(null); say(msg || `${items.length}개 넣었습니다`); };
  return (
    <Shell tab={1} title="식단" D={D}>
      <div style={rise(0)}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 4px" }}>
          <span style={num}><span style={{ fontSize: 40, fontWeight: 400, letterSpacing: "-0.03em" }}>{fmt(intake)}</span><span style={{ fontSize: 14, color: C.muted }}> kcal 섭취</span></span>
          <span style={{ fontSize: 13, color: left < 0 ? C.bad : C.sub, ...num }}>{left >= 0 ? `목표까지 ${fmt(left)}` : `${fmt(-left)} 초과`}</span>
        </div>
        <div style={{ height: 16, borderRadius: 8, background: C.tile, marginTop: 12, overflow: "hidden" }}><div style={{ width: `${Math.min(100, (adj / D.T) * 100)}%`, height: "100%", borderRadius: 8, background: left < 0 ? C.bad : C.text, transition: "width 300ms ease-out" }} /></div>
      </div>
      <button onClick={() => setAdd({ hour: new Date().getHours() })} style={{ ...field, height: 52, borderRadius: 26, background: C.tile, color: C.muted, display: "flex", alignItems: "center", gap: 12, marginTop: 20, cursor: "pointer", textAlign: "left" }}><Icon d={X.search} />음식 검색 · 사진 · 직접 입력</button>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16 }}>
        {shown.map((g) => { const k = sum(g.items, "k"); return g.items.length ? (
          <div key={g.p} style={{ ...tile, padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <span onClick={() => setOpen({ ...open, [g.i]: !open[g.i] })} style={{ display: "flex", alignItems: "center", gap: 16, flex: 1, minWidth: 0, cursor: "pointer" }}>
                <span style={{ position: "relative", width: 52, height: 52, flexShrink: 0 }}>
                  <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}><circle cx="26" cy="26" r={r} fill="none" stroke={C.chip} strokeWidth="6" /><circle cx="26" cy="26" r={r} fill="none" stroke={C.text} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${len * (k / intake)} ${len}`} /></svg>
                  <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: C.sub, ...num }}>{Math.round((k / intake) * 100)}%</span>
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{g.p} <span style={{ fontSize: 12, color: C.muted, fontWeight: 400 }}>{g.items.length}건</span></span>
                  <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2, ...num }}>단 {sum(g.items, "p")} · 탄 {sum(g.items, "c")} · 지 {sum(g.items, "f")}</span>
                </span>
                <span style={{ fontSize: 18, fontWeight: 600, ...num }}>{fmt(k)}</span>
              </span>
              <button onClick={() => setAdd({ hour: g.def })} aria-label={g.p + "에 넣기"} style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", color: C.text, cursor: "pointer" }}><Icon d={X.plus} size={18} /></button>
            </div>
            {open[g.i] && <div style={{ marginTop: 12, borderTop: `1px solid ${C.line}`, paddingTop: 4 }}>
              {g.items.map((m) => (
                <div key={m.idx} onClick={() => setEdit(m.idx)} style={{ display: "flex", alignItems: "center", minHeight: 48, cursor: "pointer" }}>
                  <span style={{ width: 40, fontSize: 12, color: C.muted, ...num }}>{hh(m.hour)}시</span>
                  <span style={{ flex: 1, fontSize: 14 }}>{m.n}{m.serving !== 1 && <span style={{ color: C.muted, fontSize: 12 }}> ×{m.serving}</span>}</span>
                  <span style={{ fontSize: 14, ...num }}>{fmt(m.k * m.serving)}</span>
                  <span style={{ color: C.muted, marginLeft: 4, display: "flex" }}><Icon d={I.right} size={16} /></span>
                </div>
              ))}
              <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>줄을 누르면 수량·시간 수정과 삭제</div>
            </div>}
          </div>
        ) : (
          <div key={g.p} onClick={() => setAdd({ hour: g.def })} style={{ borderRadius: 24, padding: 16, display: "flex", alignItems: "center", gap: 16, border: `1.5px dashed ${next && g.i === next.i ? C.gold : C.fill}`, cursor: "pointer" }}>
            <span style={{ width: 52, height: 52, borderRadius: 26, background: next && g.i === next.i ? C.gold : C.chip, color: next && g.i === next.i ? C.bg : C.text, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon d={X.plus} size={24} sw={2} /></span>
            <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{g.p}</span>
              <span style={{ display: "block", fontSize: 12, color: C.sub, marginTop: 2, ...num }}>{next && g.i === next.i ? (left > 0 ? `다음 끼니 권장 ${fmt(left / remain)} kcal · 단백질 ${Math.max(0, Math.round((148 - P) / remain))}g · 탄수 ${Math.max(0, Math.round((163 - Cb) / remain))}g` : "오늘 목표를 다 채웠습니다") : "아직 기록 없음"}</span></span>
          </div>
        ); })}
        {hidden.length > 0 && <div style={{ display: "flex", gap: 8 }}>{hidden.map((g) => <button key={g.p} onClick={() => setAdd({ hour: g.def })} style={{ ...pill, height: 40, fontSize: 13, background: C.tile, color: C.sub }}><Icon d={X.plus} size={14} />{g.p}에 넣기</button>)}</div>}
      </div>
      <H right="열량 비율 / 목표">오늘 구성</H>
      <div style={{ display: "flex", gap: 4, height: 44 }}>
        {ratio.map(([l, v], i) => <div key={l} style={{ flex: Math.max(v, 8), borderRadius: 22, background: [C.text, C.sub, C.fill][i], color: i === 2 ? C.text : C.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 600, ...num }}>{v}%</div>)}
      </div>
      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>{ratio.map(([l, v, t]) => <div key={l} style={{ flex: Math.max(v, 8), textAlign: "center", fontSize: 11, color: C.muted, ...num }}><span style={{ color: C.sub }}>{l}</span> 목표 {t}</div>)}</div>
      <H right="kcal">시간대</H>
      <Pillars items={buckets} h={72} />
      <H right={`초과 ${D.over}일 / 30일`}>섭취와 목표</H>
      <div style={tile}>
        <div style={{ display: "flex", gap: 4, background: C.chip, borderRadius: 18, padding: 4, marginBottom: 16 }}>{["1주", "1달", "3개월", "전체"].map((t) => <button key={t} onClick={() => setRange(t)} style={{ flex: 1, height: 28, borderRadius: 14, border: "none", fontSize: 12, fontFamily: "inherit", cursor: "pointer", background: range === t ? C.text : "transparent", color: range === t ? C.bg : C.sub }}>{t}</button>)}</div>
        <Spark D={range === "1주" ? { ...D, series: D.series.slice(-7) } : D} />
      </div>
      {add && <FoodSheet hour0={add.hour} yesterday={yest} onAdd={doAdd} onClose={() => setAdd(null)} />}
      {edit != null && meals[edit] && <EditMeal meal={meals[edit]} onClose={() => setEdit(null)} onDelete={() => { setMeals(meals.filter((_, i) => i !== edit)); setEdit(null); say("지웠습니다"); }} onSave={(p) => { setMeals(meals.map((m, i) => (i === edit ? { ...m, ...p } : m))); setEdit(null); say("고쳤습니다"); }} />}
      <Toast t={toast} />
    </Shell>
  );
}

/* ───────── 운동 (확정안 3 + 입력) ───────── */
function ExSheet({ yesterday, onAdd, onClose }) {
  const [hour, setHour] = useState(new Date().getHours()); const [q, setQ] = useState(""); const [min, setMin] = useState({});
  const [ai, setAi] = useState(false); const [manual, setManual] = useState(false); const [m, setM] = useState({ n: "", m: 5, memo: "" });
  const match = (l) => (q.trim() ? l.filter((e) => e.n.includes(q.trim())) : l);
  const my = match(MY_EX), sh = q.trim() ? match(SHARED_EX) : [];
  const Row = ({ e, id }) => { const d = min[id] ?? 30; return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 4px" }}>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15 }}>{e.n}</span><span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2, ...num }}>MET {e.m} · −{exKcal(e.m, d)} kcal</span></span>
      <Stepper v={d} set={(v) => setMin({ ...min, [id]: v })} step={5} min={5} unit="분" />
      <button onClick={() => onAdd([{ n: e.n, m: e.m, duration: d, kcal: exKcal(e.m, d), hour }])} style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: C.gold, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Icon d={X.plus} size={20} sw={2} /></button>
    </div>); };
  return (
    <Sheet title={manual ? "운동 직접 추가" : "운동 넣기"} onClose={onClose}>
      <HourPick hour={hour} setHour={setHour} label="운동 시간" />
      {!manual ? <>
        <input value={q} onChange={(e) => { setQ(e.target.value); setAi(false); }} placeholder="운동 검색 (예: 달리기)" style={{ ...field, marginTop: 12 }} />
        {my.length > 0 && <><SrcLabel c="#4cc38a">내 운동 ({my.length})</SrcLabel>{my.map((e, i) => <Row key={e.n} e={e} id={"m" + i} />)}</>}
        {sh.length > 0 && <><SrcLabel c={C.gold}>모두의 운동 ({sh.length})</SrcLabel>{sh.map((e, i) => <Row key={e.n} e={e} id={"s" + i} />)}</>}
        {q.trim() && !ai && <Btn onClick={() => setAi(true)} style={{ width: "100%", marginTop: 12, height: 44, fontSize: 13, color: C.gold }}>{my.length + sh.length ? "원하는 운동이 없나요? AI에게 묻기" : `"${q.trim()}" AI에게 묻기`}</Btn>}
        {ai && <><SrcLabel c={C.gold}>AI 분석 결과 — 강도 3가지 (시연용 예시 숫자)</SrcLabel>{[["가볍게", 3.5], ["보통", 6], ["세게", 9]].map(([l, v], i) => <Row key={l} e={{ n: `${q.trim()} (${l})`, m: v }} id={"a" + i} />)}</>}
        {q.trim() && <Btn onClick={() => { setM({ ...m, n: q.trim() }); setManual(true); }} style={{ width: "100%", marginTop: 8, height: 44, fontSize: 13, color: C.sub }}>직접 추가하기</Btn>}
        {!q.trim() && <Copy label="어제 운동" items={yesterday.map((y) => ({ ...y, label: `${y.n} ${y.duration}분` }))} onOne={(y) => onAdd([{ ...y, hour }])} onAll={() => onAdd(yesterday)} onDate={() => onAdd(yesterday, "날짜를 고르는 달력이 열립니다 (시연: 어제 것 가져옴)")} />}
      </> : <>
        <div style={lab}>운동 이름</div><input value={m.n} onChange={(e) => setM({ ...m, n: e.target.value })} placeholder="예: 랫풀다운" style={field} />
        <div style={lab}>강도 (MET)</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {[["가벼움", 3.5], ["중간", 5], ["높음", 8], ["매우높음", 10]].map(([l, v]) => <button key={l} onClick={() => setM({ ...m, m: v })} style={{ ...pill, height: 40, fontSize: 13, background: m.m === v ? C.text : C.chip, color: m.m === v ? C.bg : C.text }}>{l} {v}</button>)}
          <Stepper v={m.m} set={(v) => setM({ ...m, m: v })} step={0.5} min={1} unit="" />
        </div>
        <div style={lab}>메모 (선택)</div><input value={m.memo} onChange={(e) => setM({ ...m, memo: e.target.value })} placeholder="선택사항" style={field} />
        <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
          <Btn onClick={() => setManual(false)} style={{ flex: 1 }}>취소</Btn>
          <Btn kind="gold" onClick={() => m.n.trim() && onAdd([{ n: m.n.trim(), m: m.m, duration: 30, kcal: exKcal(m.m, 30), hour, memo: m.memo }])} style={{ flex: 2, opacity: m.n.trim() ? 1 : 0.4 }}>저장하고 넣기</Btn>
        </div>
      </>}
    </Sheet>
  );
}
function EditEx({ ex, onSave, onDelete, onClose }) {
  const [d, setD] = useState(ex.duration); const [hour, setHour] = useState(ex.hour); const [memo, setMemo] = useState(ex.memo || "");
  return (
    <Sheet title={ex.n} onClose={onClose}>
      <div style={{ fontSize: 13, color: C.sub, marginBottom: 16, ...num }}>MET {ex.m} · −{exKcal(ex.m, d)} kcal</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}><span style={{ fontSize: 13, color: C.sub, width: 64 }}>시간(분)</span><Stepper v={d} set={setD} step={5} min={5} unit="분" /></div>
      <HourPick hour={hour} setHour={setHour} label="운동 시간" />
      <div style={lab}>메모</div><input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택사항 (예: 근력 세부 종목)" style={field} />
      <div style={{ display: "flex", gap: 8, marginTop: 24 }}>
        <Btn kind="danger" onClick={onDelete}>삭제</Btn><Btn onClick={onClose} style={{ flex: 1 }}>취소</Btn><Btn kind="gold" onClick={() => onSave({ duration: d, hour, memo, kcal: exKcal(ex.m, d) })} style={{ flex: 2 }}>저장</Btn>
      </div>
    </Sheet>
  );
}
export function ExLive() {
  const D = data();
  const [exs, setExs] = useState(D.exs); const [add, setAdd] = useState(false); const [edit, setEdit] = useState(null); const [range, setRange] = useState("1달"); const [toast, say] = useToast();
  const mins = exs.reduce((a, e) => a + e.duration, 0), kcal = exs.reduce((a, e) => a + e.kcal, 0);
  const met = mins ? (exs.reduce((a, e) => a + e.m * e.duration, 0) / mins).toFixed(1) : "–";
  const done = exs.length > 0; const streak = done ? D.streak : 0;
  const week = D.week.map((w) => (w.today ? { ...w, ex: done } : w));
  const buckets = PER.map(([l], i) => ({ l, v: exs.filter((e) => perOf(e.hour) === i).reduce((a, e) => a + e.duration, 0), hot: true }));
  const doAdd = (items, msg) => { setExs([...exs, ...items]); setAdd(false); say(msg || "넣었습니다"); };
  return (
    <Shell tab={2} title="운동" D={D}>
      <div style={{ position: "relative", width: 260, height: 260, margin: "8px auto 0", ...rise(0) }}>
        <svg width="260" height="260" viewBox="0 0 260 260" aria-hidden="true">
          {week.map((w, i) => { const a0 = i * (360 / 7) + 6, a1 = (i + 1) * (360 / 7) - 6; const mid = ((a0 + a1) / 2 - 90) * Math.PI / 180;
            return <g key={i}><path d={arcPath(130, 130, 104, a0, a1)} fill="none" stroke={w.ex ? C.gold : C.chip} strokeOpacity={w.ex && !w.today ? 0.55 : 1} strokeWidth={w.today ? 20 : 14} strokeLinecap="round" />
              <text x={130 + 78 * Math.cos(mid)} y={130 + 78 * Math.sin(mid) + 4} fill={w.today ? C.text : C.muted} fontSize="11" textAnchor="middle">{w.today ? "오늘" : w.d}</text></g>; })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 52, fontWeight: 500, color: done ? C.gold : C.muted, lineHeight: 1, letterSpacing: "-0.03em", ...num }}>{streak}일</div>
          <div style={{ fontSize: 13, color: C.sub, marginTop: 6 }}>{done ? "연속" : "오늘은 아직"}</div>
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 13, color: C.sub, marginTop: 8, ...num }}>이번 주 {week.filter((w) => w.ex).length}일 · 가장 길었던 연속 {D.best}일</div>
      <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
        {[["시간", mins, "분"], ["소모", "−" + fmt(kcal), "kcal"], ["평균 강도", met, "MET"]].map(([l, v, u]) => <div key={l} style={{ ...tile, flex: 1, padding: 16 }}><div style={{ fontSize: 12, color: C.sub }}>{l}</div><div style={{ fontSize: 22, fontWeight: 600, marginTop: 4, ...num }}>{v}</div><div style={{ fontSize: 11, color: C.muted }}>{u}</div></div>)}
      </div>
      <H right={`소모 ${fmt(kcal)} kcal`}>오늘 운동</H>
      <div style={{ ...tile, padding: "8px 20px" }}>
        {exs.map((e, i) => (
          <div key={i} onClick={() => setEdit(i)} style={{ display: "flex", alignItems: "center", minHeight: 52, borderTop: i ? `1px solid ${C.line}` : "none", cursor: "pointer" }}>
            <span style={{ width: 40, fontSize: 12, color: C.muted, ...num }}>{hh(e.hour)}시</span>
            <span style={{ flex: 1, fontSize: 14, color: C.gold }}>{e.n} <span style={{ color: C.muted, fontSize: 12 }}>{e.duration}분{e.memo ? ` · ${e.memo}` : ""}</span></span>
            <span style={{ fontSize: 14, ...num }}>−{fmt(e.kcal)}</span><span style={{ color: C.muted, marginLeft: 4, display: "flex" }}><Icon d={I.right} size={16} /></span>
          </div>
        ))}
        {!exs.length && <div style={{ padding: "16px 0", fontSize: 13, color: C.muted, textAlign: "center" }}>아직 기록이 없습니다</div>}
      </div>
      <Btn kind="gold" onClick={() => setAdd(true)} style={{ width: "100%", marginTop: 12 }}><Icon d={X.plus} size={20} sw={2} />운동 넣기</Btn>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 8, textAlign: "center" }}>줄을 누르면 시간·시각·메모 수정과 삭제</div>
      <H right="분">오늘 시간대</H>
      <Pillars items={buckets} h={72} />
      <H right={`주말 비중 ${D.weekend}%`}>요일별</H>
      <div style={tile}>
        <div style={{ display: "flex", gap: 4, background: C.chip, borderRadius: 18, padding: 4, marginBottom: 16 }}>{["1주", "1달", "3개월", "전체"].map((t) => <button key={t} onClick={() => setRange(t)} style={{ flex: 1, height: 28, borderRadius: 14, border: "none", fontSize: 12, fontFamily: "inherit", cursor: "pointer", background: range === t ? C.text : "transparent", color: range === t ? C.bg : C.sub }}>{t}</button>)}</div>
        <Pillars items={D.byDow.map((b) => ({ l: b.d, v: range === "1주" ? Math.round(b.v / 4) : b.v, dim: b.we }))} unit="분" h={72} />
      </div>
      {add && <ExSheet yesterday={D.yEx.length ? D.yEx : [MY_EX[2]].map((e) => ({ ...e, duration: 30, kcal: exKcal(e.m, 30), hour: 7 }))} onAdd={doAdd} onClose={() => setAdd(false)} />}
      {edit != null && exs[edit] && <EditEx ex={exs[edit]} onClose={() => setEdit(null)} onDelete={() => { setExs(exs.filter((_, i) => i !== edit)); setEdit(null); say("지웠습니다"); }} onSave={(p) => { setExs(exs.map((e, i) => (i === edit ? { ...e, ...p } : e))); setEdit(null); say("고쳤습니다"); }} />}
      <Toast t={toast} />
    </Shell>
  );
}
