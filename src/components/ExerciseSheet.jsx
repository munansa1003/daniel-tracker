// 운동 한 건 보기·고치기 창 — 워치가 잰 거리·페이스·평균 심박을 크게 보여 주고, 분·시간대·메모를 고친다.
// 거리·심박은 여기서 고치지 않는다. 근력은 부위와 대표 종목을 적고, 평균 심박은 윗줄에 작게만 보여 준다.
import { useMemo, useRef, useState } from "react";
import { UI, NUM } from "../theme.jsx";
import { Sheet } from "./ui/Sheet.jsx";
import { Icon } from "./ui/Icon.jsx";
import { PillButton, Chip } from "./ui/Pill.jsx";
import { FIELD, FieldLabel, IconButton } from "./ui/Field.jsx";
import { periodOf } from "../utils.js";
import { applyExerciseEdit } from "../importMerge.js";
import { decodeLine, readSplits, kmMarks, splitKmOf, inKorea } from "../routeLine.js";
import { hasMapKey } from "../kakaoMap.js";
import { RouteArt } from "./RouteArt.jsx";
import { RouteMap } from "./RouteMap.jsx";
import { isStrength } from "../analysisExport.js";
import {
  kmText, paceParts, hrText, PARTS, LIFT_FIELDS, LIFT_NAME_LEN, readParts, readLifts, partsRest, restText,
  recentLifts, liftChoices, liftNums, liftDraft, buildLifts, fieldNumber,
} from "../exerciseDetail.js";

function StatTiles({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, gap: 8, marginTop: 16 }}>
      {items.map(([label, value]) => (
        <div key={label} style={{ background: UI.chip, borderRadius: UI.radius.inner, padding: "16px 4px 14px", textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: UI.text, whiteSpace: "nowrap", letterSpacing: "-0.03em", ...NUM }}>{value}</div>
          <div style={{ fontSize: UI.fs.xs, color: UI.sub, marginTop: 6, whiteSpace: "nowrap" }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

// 무게·횟수·세트 한 줄 — 숫자를 눌러 직접 적거나 − + 로 바꾼다. 칸을 떠나면 저장될 값(범위 안)으로 맞춰 보여 준다
function Step({ label, unit, k, value, set }) {
  const { step, start } = LIFT_FIELDS[k];
  const text = (n) => (n === null ? "" : String(n));
  const move = (d) => set(text(fieldNumber(k, (parseFloat(value) || 0) + d)));
  const placeholder = start || "0";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 52 }}>
      <span style={{ fontSize: UI.fs.base, color: UI.text }}>{label}</span>
      <span style={{ display: "flex", alignItems: "center", background: UI.chip, borderRadius: 24 }}>
        <IconButton icon="minus" label={`${label} 줄이기`} size={UI.hit} onClick={() => move(-step)} style={{ background: "transparent" }} />
        <label style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 92, height: UI.hit, gap: 2, cursor: "text" }}>
          <input aria-label={label} inputMode={k === "kg" ? "decimal" : "numeric"} value={value} placeholder={placeholder}
            onChange={(e) => set(e.target.value.replace(",", ".").replace(k === "kg" ? /[^\d.]/g : /\D/g, "").slice(0, k === "kg" ? 5 : 3))}
            onBlur={() => set(text(fieldNumber(k, value)))}
            style={{ width: `${(value || placeholder).length + 0.3}ch`, padding: 0, border: "none", background: "transparent", color: UI.text, fontFamily: "inherit", fontSize: UI.fs.xl, fontWeight: 600, textAlign: "right", outline: "none", ...NUM }} />
          <span style={{ fontSize: UI.fs.sm, color: UI.sub }}>{unit}</span>
        </label>
        <IconButton icon="plus" label={`${label} 늘리기`} size={UI.hit} onClick={() => move(step)} style={{ background: "transparent" }} />
      </span>
    </div>
  );
}

const mmss = (v) => `${Math.floor(v / 60)}:${String(Math.round(v) % 60).padStart(2, "0")}`;
// 1km(자전거 5km)마다 걸린 시간 — 둥근 기둥. 높을수록 빨랐고, 가장 빠른 곳만 금색. 많으면 옆으로 민다
function Splits({ values, every }) {
  const fast = Math.min(...values), slow = Math.max(...values), H = 72;
  const wide = values.length > 8;
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 4px 10px" }}>
        <span style={{ fontSize: UI.fs.base, fontWeight: 600, color: UI.text }}>{every}km마다 걸린 시간</span>
        <span style={{ fontSize: UI.fs.xs, color: UI.muted }}>{wide ? "옆으로 밀어 보세요" : "높을수록 빨랐어요"}</span>
      </div>
      <div style={{ background: UI.chip, borderRadius: UI.radius.inner, padding: "16px 8px 12px", overflowX: wide ? "auto" : "visible" }}>
        <div style={{ display: "flex", gap: 4, alignItems: "flex-end", width: wide ? values.length * 42 : "auto" }}>
          {values.map((v, i) => {
            const h = 24 + (slow === fast ? 1 : (slow - v) / (slow - fast)) * (H - 24), best = v === fast;
            return (
              <div key={i} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                <div style={{ height: H, display: "flex", alignItems: "flex-end", justifyContent: "center" }}><div style={{ width: 24, height: h, borderRadius: 12, background: best ? UI.gold : UI.fill }} /></div>
                <div style={{ fontSize: UI.fs.sm, fontWeight: best ? 600 : 400, color: best ? UI.gold : UI.text, marginTop: 8, ...NUM }}>{mmss(v)}</div>
                <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 2, whiteSpace: "nowrap", ...NUM }}>{(i + 1) * every}km</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const monthDay = (ds) => `${+ds.slice(5, 7)}월 ${+ds.slice(8)}일`;

// 부위 여섯 칸과 대표 종목 하나. lift 는 적던 글자 그대로({ n, kg, reps, sets }), 안 골랐으면 null
function StrengthPane({ allDays, date, parts, setParts, lift, setLift }) {
  const rest = useMemo(() => partsRest(allDays, date), [allDays, date]);
  const recent = useMemo(() => recentLifts(allDays, date), [allDays, date]);
  const [own, setOwn] = useState(false);
  const lastOf = (n) => recent.find((l) => l.n === n);
  const names = liftChoices(parts, recent, own ? null : lift?.n);
  const toggle = (p) => setParts(PARTS.filter((x) => parts.includes(x) !== (x === p)));
  const pick = (n) => { const on = !own && lift?.n === n; setOwn(false); setLift(on ? null : liftDraft(n, lastOf(n))); };
  const pickOwn = () => { setOwn(!own); setLift(own ? null : liftDraft("")); };
  const last = lift && lastOf(lift.n.trim());
  const chip = (on) => ({ "aria-pressed": on, color: on ? UI.bg : UI.text, background: on ? UI.text : UI.chip });
  const chipStyle = { height: "auto", minHeight: UI.hit, borderRadius: 22, padding: "8px 16px", fontSize: UI.fs.md, lineHeight: 1.3, whiteSpace: "normal", overflowWrap: "anywhere", textAlign: "left" };
  return (
    <>
      <FieldLabel style={{ marginTop: 20 }}>어느 부위를 했나요?</FieldLabel>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
        {PARTS.map((p) => {
          const on = parts.includes(p);
          return (
            <button key={p} type="button" aria-pressed={on} onClick={() => toggle(p)}
              style={{ height: 60, padding: 0, margin: 0, border: "none", borderRadius: 20, cursor: "pointer", fontFamily: "inherit", background: on ? UI.text : UI.chip, color: on ? UI.bg : UI.text }}>
              <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{p}</span>
              <span style={{ display: "block", fontSize: UI.fs.xs, color: on ? "rgba(22,21,19,0.66)" : UI.sub, marginTop: 3, ...NUM }}>{restText(rest[p])}</span>
            </button>
          );
        })}
      </div>
      {(parts.length > 0 || lift) && (
        <>
          <FieldLabel style={{ marginTop: 24 }}>대표 종목 하나 <span style={{ color: UI.muted }}>안 적어도 괜찮아요</span></FieldLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {names.map((n) => <Chip key={n} onClick={() => pick(n)} {...chip(!own && lift?.n === n)} style={chipStyle}>{n}</Chip>)}
            <Chip onClick={pickOwn} {...chip(own)} style={{ ...chipStyle, ...(own ? null : { background: "transparent", color: UI.sub, boxShadow: `inset 0 0 0 1px ${UI.line}` }) }}><Icon name="pencil" size={14} />직접 적기</Chip>
          </div>
          {own && <input aria-label="종목 이름" placeholder="종목 이름" value={lift.n} maxLength={LIFT_NAME_LEN} onChange={(e) => setLift({ ...lift, n: e.target.value })} style={{ ...FIELD, marginTop: 8, fontSize: 16 }} />}
        </>
      )}
      {lift && (
        <div style={{ marginTop: 12 }}>
          <Step label="무게" unit="kg" k="kg" value={lift.kg} set={(v) => setLift({ ...lift, kg: v })} />
          <Step label="횟수" unit="회" k="reps" value={lift.reps} set={(v) => setLift({ ...lift, reps: v })} />
          <Step label="세트" unit="세트" k="sets" value={lift.sets} set={(v) => setLift({ ...lift, sets: v })} />
          <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "8px 4px 0", lineHeight: 1.6, ...NUM }}>
            {!lift.n.trim() ? "종목 이름을 적어야 함께 저장돼요" : last ? `지난번 ${monthDay(last.date)}에는 ${liftNums(last)}` : "맨몸으로 했으면 무게를 비워 두세요"}
          </div>
        </div>
      )}
    </>
  );
}

function Body({ ex, allDays, date, weight, onSave, onDelete }) {
  const [duration, setDuration] = useState(String(ex.duration ?? ""));
  const [hour, setHour] = useState(ex.hour || 0);
  const [memo, setMemo] = useState(ex.memo || "");
  const watch = ex.source === "watch", strength = isStrength(ex.n), pace = paceParts(ex), hr = hrText(ex);
  const stats = strength ? [] : [kmText(ex) && ["거리", kmText(ex)], pace && [pace.label, pace.v], hr && ["평균 심박", hr]].filter(Boolean);
  const [parts, setParts] = useState(() => readParts(ex));
  const [lift, setLift] = useState(() => { const l = readLifts(ex)[0]; return l ? liftDraft(l.n, l) : null; });
  const points = useMemo(() => decodeLine(ex.route), [ex.route]), splits = readSplits(ex), every = splitKmOf(ex.n);
  const marks = useMemo(() => kmMarks(ex.km, every), [ex.km, every]);
  const [more, setMore] = useState(!strength && points.length < 2);   // 근력과 길이 있는 운동은 분·시간대·메모를 접어 둔다
  // 길이 있는 창은 길어서, 펼친 칸이 화면 아래에 숨는다 — 펼친 자리로 데려간다
  const fields = useRef(null), unfold = () => { setMore(true); if (points.length > 1) setTimeout(() => fields.current?.scrollIntoView?.({ block: "center" }), 0); };
  const updated = { duration: parseInt(duration) || ex.duration || 30, hour, memo: memo.trim(), ...(strength ? { parts, lifts: buildLifts(lift) } : {}) };
  // 저장될 값과 같은 함수로 미리 보여 준다 — 워치 실측은 근사로 바뀌지 않는다(감사 R-42)
  const kcal = applyExerciseEdit(ex, updated, weight).kcal;
  const facts = [`${String(ex.hour || 0).padStart(2, "0")}시`, `${ex.duration || 0}분`, `${Math.round(ex.kcal || 0).toLocaleString("ko-KR")}kcal`, strength && hr && `평균 심박 ${hr}`, !watch && ex.m > 0 && `MET ${ex.m}`].filter(Boolean);
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 4, fontSize: UI.fs.md, color: UI.sub, marginTop: -10, ...NUM }}>
        {facts.map((t, i) => <span key={i} style={{ whiteSpace: "nowrap" }}>{i > 0 && "· "}{t}</span>)}
        {watch && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>· <Icon name="watch" size={14} />워치 기록</span>}
      </div>
      {points.length > 1 && (hasMapKey() && inKorea(points)
        ? <RouteMap points={points} marks={marks} km={kmText(ex)} facts={[ex.duration > 0 && `${ex.duration}분`, pace && pace.v + pace.unit].filter(Boolean).join(" · ")} />
        : <RouteArt points={points} w={350} h={250} pad={30} line={4.5} marks={marks} style={{ marginTop: 14, borderRadius: 20, background: UI.chip }} />)}
      {stats.length > 0 && <StatTiles items={stats} />}
      {splits.length > 1 && <Splits values={splits} every={every} />}
      {strength && <StrengthPane allDays={allDays} date={date} parts={parts} setParts={setParts} lift={lift} setLift={setLift} />}
      {!more && <PillButton tone="ghost" onClick={unfold} style={{ padding: "0 4px", marginTop: 12, fontWeight: 400 }}>시간과 메모 고치기<Icon name="down" size={16} /></PillButton>}
      {more && (
        <>
          <div ref={fields} style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <FieldLabel>운동 시간(분)</FieldLabel>
              <input inputMode="numeric" aria-label="운동 시간(분)" value={duration} onChange={(e) => setDuration(e.target.value.replace(/\D/g, "").slice(0, 3))} style={{ ...FIELD, ...NUM, fontSize: 16 }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <FieldLabel>시간대</FieldLabel>
              <select aria-label="시간대" value={hour} onChange={(e) => setHour(parseInt(e.target.value))} style={{ ...FIELD, ...NUM, fontSize: 16 }}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}시 {periodOf(h).name}</option>)}
              </select>
            </div>
          </div>
          <FieldLabel>메모</FieldLabel>
          <input aria-label="메모" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택사항" style={{ ...FIELD, fontSize: 16 }} />
          <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "12px 4px 0", ...NUM }}>{watch ? "워치가 잰 소모" : "예상 소모"} {kcal.toLocaleString("ko-KR")}kcal</div>
        </>
      )}
      {/* 창이 길어져도 "저장"은 늘 보인다 — 시트 아래 여백(32)까지 덮는다 */}
      {(more || strength) && <div style={{ position: "sticky", bottom: -32, margin: "8px -20px -32px", padding: "12px 20px 32px", background: UI.tile, display: "flex", gap: 8 }}>
        <PillButton tone="soft" onClick={onDelete} style={{ height: 52, borderRadius: 26, padding: "0 20px", color: UI.warn }}>삭제</PillButton>
        <PillButton tone="gold" onClick={() => onSave(updated)} style={{ flex: 1, height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600 }}>저장</PillButton>
      </div>}
    </>
  );
}

// ex 가 없으면(닫힘·그 운동이 사라짐) 아무것도 그리지 않는다. id 가 바뀌면 적던 칸을 새로 채운다.
export function ExerciseSheet({ ex, id, onClose, ...rest }) {
  return <Sheet open={!!ex} onClose={onClose} title={ex?.n}>{ex && <Body key={id} ex={ex} {...rest} />}</Sheet>;
}
