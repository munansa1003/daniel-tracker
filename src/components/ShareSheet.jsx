// 친구에게 보내기 창 — 오늘 카드 | 재촉. 보내는 일은 폰의 공유창(navigator.share)이 하고, 여기서는 글만 만든다.
// 앱은 정말 보냈는지 알 수 없다(웹 공유 규격) → "보냈어요"라고 말하지 않는다.
import { useEffect, useRef, useState } from "react";
import { UI } from "../theme.jsx";
import { Sheet } from "./ui/Sheet.jsx";
import { Icon } from "./ui/Icon.jsx";
import { PillButton, Chip } from "./ui/Pill.jsx";
import { FIELD, IconButton } from "./ui/Field.jsx";
import { dayCardText, hasExercises, hasMeals, addNudge, NUDGES, NUDGE_MAX, NUDGE_LEN } from "../dayCard.js";

const reset = { WebkitAppearance: "none", appearance: "none", margin: 0, border: "none", fontFamily: "inherit", cursor: "pointer" };
const note = { fontSize: UI.fs.sm, color: UI.sub, lineHeight: 1.6, margin: "12px 4px 0" };
const paper = { background: UI.chip, borderRadius: UI.radius.inner, padding: "16px 18px", fontSize: UI.fs.base, lineHeight: 1.7, whiteSpace: "pre-wrap", overflowWrap: "anywhere", userSelect: "text", WebkitUserSelect: "text" };
const big = { flex: 1, height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600 };

const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

function Segments({ value, onChange, items }) {
  return (
    <div role="group" aria-label="보낼 것 고르기" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 26, background: UI.bg, marginBottom: 16 }}>
      {items.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          style={{ ...reset, flex: 1, height: UI.hit, borderRadius: 22, fontSize: UI.fs.base, fontWeight: 500, background: value === k ? UI.text : "transparent", color: value === k ? UI.bg : UI.sub }}>{l}</button>
      ))}
    </div>
  );
}

function CardPane({ date, meals, exercises, exOnly, shareable, onShare, onCopy }) {
  const canEx = hasExercises(exercises), canFood = hasMeals(meals);
  const [ex, setEx] = useState(true);
  const [food, setFood] = useState(!exOnly); // 운동 알림 띠로 열면 운동만 고른 채 시작 — 음식이 실수로 나가지 않게
  const withEx = ex && canEx, withMeals = food && canFood;
  const empty = !withEx && !withMeals;
  const text = empty ? "" : dayCardText({ date, meals, exercises, withEx, withMeals });
  const toggle = (on, set, label, enabled) => (
    <Chip onClick={() => set(!on)} disabled={!enabled} aria-pressed={on && enabled} color={on && enabled ? UI.bg : UI.sub} background={on && enabled ? UI.text : UI.chip}
      style={{ height: UI.hit, borderRadius: UI.hit / 2, padding: "0 16px", fontSize: UI.fs.md, ...(enabled ? null : { opacity: 0.4, cursor: "not-allowed" }) }}>
      {on && enabled && <Icon name="check" size={14} sw={2} />}{label}
    </Chip>
  );
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {toggle(ex, setEx, "운동", canEx)}
        {toggle(food, setFood, "식단", canFood)}
      </div>
      <div data-share-preview style={{ ...paper, minHeight: 88 }}>
        {empty ? <span style={{ color: UI.muted }}>{canEx || canFood ? "보낼 기록을 골라 주세요." : "아직 적은 기록이 없어요."}</span> : text}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        {shareable ? (
          <>
            <PillButton onClick={() => onShare(text)} disabled={empty} style={{ ...big, ...(empty ? { opacity: 0.4, cursor: "not-allowed" } : null) }}><Icon name="send" size={18} sw={1.8} />톡방에 보내기</PillButton>
            <IconButton icon="copy" label="글 복사" size={52} disabled={empty} onClick={() => onCopy(text)} />
          </>
        ) : (
          <PillButton onClick={() => onCopy(text)} disabled={empty} style={{ ...big, ...(empty ? { opacity: 0.4, cursor: "not-allowed" } : null) }}><Icon name="copy" size={18} sw={1.8} />글 복사</PillButton>
        )}
      </div>
      <p style={note}>체중과 체지방은 들어가지 않아요.</p>
    </>
  );
}

function NudgePane({ mine, onSaveMine, shareable, onPick }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const full = mine.length >= NUDGE_MAX;
  const add = () => {
    const r = addNudge(mine, draft);
    setError(r.error);
    if (r.error) return;
    onSaveMine(r.list);
    setDraft("");
  };
  const row = (t, onDel) => (
    <div key={t} style={{ display: "flex", alignItems: "center", background: UI.chip, borderRadius: UI.radius.inner, paddingRight: onDel ? 4 : 0 }}>
      <button type="button" onClick={() => onPick(t)} style={{ ...reset, flex: 1, minWidth: 0, minHeight: 52, padding: "14px 16px", background: "transparent", color: UI.text, fontSize: UI.fs.base, lineHeight: 1.5, textAlign: "left", display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{t}</span>
        <span style={{ color: UI.sub, display: "flex" }}><Icon name={shareable ? "send" : "copy"} size={18} /></span>
      </button>
      {onDel && <IconButton icon="close" label={`문구 지우기: ${t}`} size={UI.hit} onClick={onDel} style={{ background: "transparent", color: UI.muted }} />}
    </div>
  );
  return (
    <>
      <div style={{ display: "grid", gap: 8 }}>{NUDGES.map((t) => row(t))}</div>
      <div style={{ fontSize: UI.fs.sm, color: UI.sub, margin: "20px 4px 8px" }}>내 문구 {mine.length}/{NUDGE_MAX}</div>
      <div style={{ display: "grid", gap: 8 }}>
        {mine.map((t) => row(t, () => { setError(""); onSaveMine(mine.filter((x) => x !== t)); }))}
        {full ? <p style={{ ...note, margin: "0 4px" }}>{NUDGE_MAX}개를 모두 채웠어요. 하나를 지우면 새로 적을 수 있어요.</p> : (
          <form onSubmit={(e) => { e.preventDefault(); add(); }} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input aria-label="내 문구 적기" value={draft} maxLength={NUDGE_LEN} enterKeyHint="done" onChange={(e) => { setDraft(e.target.value); setError(""); }} placeholder="친구에게 할 말 적기" style={{ ...FIELD, flex: 1, minWidth: 0, fontSize: 16 }} />
            <IconButton icon="plus" label="내 문구 저장" size={48} onClick={add} disabled={!draft.trim()} />
          </form>
        )}
      </div>
      {error && <p role="alert" style={{ ...note, color: UI.warn }}>{error}</p>}
      <p style={note}>누르면 {shareable ? "공유창이 열려요" : "글이 복사돼요"}. 친구 기록이나 숫자는 들어가지 않아요.</p>
    </>
  );
}

function ShareBody({ tab, setTab, onClose, date, todayStr, meals, exercises, exOnly, mine, onSaveMine, onCardOut }) {
  const [status, setStatus] = useState(null); // { msg, text? } — text 가 있으면 그 글을 그대로 보여 주고 복사 버튼을 둔다
  const busy = useRef(false);                 // 공유창이 열려 있는 동안 또 누른 것은 무시(동시에 두 번 부르면 오류)
  const alive = useRef(true);                 // 창을 닫은 뒤 늦게 끝난 공유가 새로 연 창을 닫지 않게
  const statusEl = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (status) statusEl.current?.scrollIntoView?.({ block: "nearest" }); }, [status]);
  const shareable = canShare();
  const isCard = tab === "card";

  // 누른 순간 기다림 없이 부른다 — 앞에 await 가 있으면 브라우저가 "누름"으로 쳐 주지 않는다
  const share = async (text) => {
    if (!text || busy.current) return;
    busy.current = true;
    setStatus(null);
    try {
      await navigator.share({ text });
      if (isCard) onCardOut?.();
      if (alive.current) onClose();
    } catch (e) {
      // 취소는 조용히 — 고르던 화면을 그대로 둔다
      if (alive.current && (!e || e.name !== "AbortError")) setStatus({ msg: "공유창을 열지 못했어요. 글 복사를 눌러 톡에 붙여 넣어 주세요.", text: isCard ? null : text });
    } finally { busy.current = false; }
  };
  const copy = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (isCard) onCardOut?.();
      if (alive.current) setStatus({ msg: "글을 복사했어요. 톡방에 붙여 넣어 주세요." });
    } catch {
      if (alive.current) setStatus({ msg: `복사하지 못했어요. ${isCard ? "위" : "아래"} 글을 길게 눌러 직접 복사해 주세요.`, text: isCard ? null : text });
    }
  };

  return (
    <>
      <Segments value={tab} onChange={(t) => { setStatus(null); setTab(t); }} items={[["card", date === todayStr ? "오늘 카드" : "이날 카드"], ["nudge", "재촉"]]} />
      {isCard
        ? <CardPane date={date} meals={meals} exercises={exercises} exOnly={exOnly} shareable={shareable} onShare={share} onCopy={copy} />
        : <NudgePane mine={mine} onSaveMine={onSaveMine} shareable={shareable} onPick={shareable ? share : copy} />}
      <div role="status" ref={statusEl} style={{ scrollMarginBottom: 24 }}>
        {status && (
          <div style={{ marginTop: 12, fontSize: UI.fs.md, color: UI.text, lineHeight: 1.6 }}>
            <div style={{ padding: "0 4px" }}>{status.msg}</div>
            {status.text && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                <div style={{ ...paper, flex: 1, minWidth: 0, padding: "12px 16px" }}>{status.text}</div>
                <IconButton icon="copy" label="글 복사" size={48} onClick={() => copy(status.text)} />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// 열려 있을 때만 안쪽을 만든다 — 닫았다 열면 고른 것·안내가 처음으로 돌아온다
export function ShareSheet({ open, onClose, ...rest }) {
  return (
    <Sheet open={open} onClose={onClose} title="친구에게 보내기">
      <ShareBody onClose={onClose} {...rest} />
    </Sheet>
  );
}
