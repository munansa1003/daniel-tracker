// 탈퇴(4걸음 d) — 설정에서 여는 안내 창(WithdrawSheet)과, 앱 화면을 내리고 지우는 화면(WithdrawScreen).
// 지우는 차례와 실패했을 때의 규칙은 withdraw.js.
import { useState, useEffect, useRef } from "react";
import { UI } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton } from "./ui/Pill.jsx";
import { Sheet } from "./ui/Sheet.jsx";
import { FIELD } from "./ui/Field.jsx";
import { reauthWithGoogle } from "../auth.js";
import { readWithdraw, runWithdraw } from "../withdraw.js";

const wide = { width: "100%", height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600, marginTop: 12 };
const para = { fontSize: UI.fs.base, color: UI.sub, lineHeight: 1.7, margin: "8px 0 0" };
const list = { margin: "4px 0 0", padding: "0 0 0 16px", fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.7 };
const head = { fontSize: UI.fs.base, fontWeight: 600, marginTop: 16 };
const WORD = "탈퇴";

export function WithdrawSheet({ open, onClose, onDownload, onStart }) {
  const [typed, setTyped] = useState("");
  const [saved, setSaved] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => { if (!open) { setTyped(""); setSaved(false); setOffline(false); } }, [open]);
  const ready = typed.normalize("NFC").trim() === WORD;
  const start = () => {
    if (!ready) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setOffline(true); return; }
    onStart();
  };
  return (
    <Sheet open={open} onClose={onClose} title="탈퇴하기">
      <div style={{ wordBreak: "keep-all" }}>
        <div style={{ ...head, marginTop: 0 }}>지워지는 것</div>
        <ul style={list}>
          <li>식단·운동·체성분 기록과 몸 사진</li>
          <li>프로필, 목표, 직접 추가한 음식과 운동</li>
          <li>알림 주소, AI 공유 링크, 이 기기에 남은 사본</li>
          <li>이 앱의 로그인 계정(구글 계정은 그대로예요)</li>
        </ul>
        <div style={{ fontSize: UI.fs.base, color: UI.warn, marginTop: 12 }}>지운 기록은 되돌릴 수 없어요.</div>
        <div style={head}>바로 지워지지 않는 것</div>
        <ul style={list}>
          <li>회원 표시(가입한 메일 주소와 초대 코드)는 운영자가 지웁니다</li>
          <li>알림을 켠 적이 있으면 마지막 기록 날짜와 지난주 요약이 알림 서버에 남아요</li>
          <li>다른 기기에도 로그인해 두었다면 거기서 먼저 로그아웃해 주세요. 그 기기에서 앱을 열면 지운 기록이 다시 올라갈 수 있어요</li>
          <li>다른 기기에 남은 사본과 내려받은 파일, 이미 보낸 글은 직접 지워 주세요</li>
        </ul>

        <PillButton tone="soft" onClick={() => { onDownload(); setSaved(true); }} style={{ ...wide, marginTop: 20 }}>내 기록 내려받기</PillButton>
        <div role="status" style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 8, lineHeight: 1.6 }}>
          {saved ? "파일로 내려받았어요. 잘 저장됐는지 확인해 주세요. " : "지우기 전에 받아 두는 것이 좋아요. "}몸 사진은 이 파일에 들어 있지 않아요.
        </div>

        <label htmlFor="withdraw-word" style={{ display: "block", fontSize: UI.fs.base, margin: "24px 4px 8px" }}>지우려면 “{WORD}”라고 적어 주세요</label>
        <input id="withdraw-word" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" placeholder={WORD} style={FIELD} />
        <PillButton tone="soft" disabled={!ready} onClick={start}
          style={{ ...wide, ...(ready ? { background: UI.warn, color: UI.text } : { color: UI.muted, cursor: "not-allowed" }) }}>모두 지우고 탈퇴</PillButton>
        {offline && <div role="alert" style={{ fontSize: UI.fs.sm, color: UI.warn, marginTop: 8 }}>인터넷에 연결된 뒤에 할 수 있어요. 아직 지운 것은 없어요.</div>}
      </div>
    </Sheet>
  );
}

const STEP_TEXT = { server: "서버에 연결하고 있어요", records: "기록을 지우고 있어요", rest: "이 기기의 사본을 지우고 있어요", account: "로그인 계정을 지우고 있어요" };
const LEFT_TEXT = {
  push: "알림 주소는 못 지웠어요. 알림이 계속 오면 운영자에게 알려 주세요.",
  share: "AI 공유 링크는 못 지웠어요. 기한이 지나면 사라져요.",
  member: "회원 표시(가입한 메일 주소와 초대 코드)는 운영자가 지웁니다.",
};

/* resume: 앞서 하다 만 탈퇴를 이어서 여는가 — 저절로 지우지 않고 누를 때까지 기다린다
   onBack: 아무것도 지우지 않고 앱으로 · onLeave: 로그아웃하고 처음 화면으로 */
export function WithdrawScreen({ uid, resume, onBack, onLeave }) {
  const [view, setView] = useState(() => (resume ? { at: readWithdraw(uid)?.local ? "last" : "resume", left: [] } : { at: "running", step: "server" }));
  const busy = useRef(false);
  const retried = useRef(false); // 다시 로그인하고도 계정을 못 지웠으면 그만두고 운영자에게 넘긴다

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setView({ at: "running", step: "server" });
    let r;
    try { r = await runWithdraw(uid, (step) => setView({ at: "running", step })); }
    catch (e) { console.error("withdraw error:", e); r = { status: "records", left: [] }; }
    busy.current = false;
    if (r.status === "account" && retried.current) await giveUp(r.left);
    else setView({ at: r.status, left: r.left, account: true });
  };
  // 로그인 계정이 남은 채 끝낸다 — 표시는 남아 있어, 같은 계정으로 다시 들어오면 계정만 마저 지울 수 있다
  const giveUp = async (left) => { await onLeave({ stay: true }); setView({ at: "done", left, account: false }); };
  const again = async () => {
    if (busy.current) return;
    busy.current = true;
    const r = await reauthWithGoogle(uid);
    busy.current = false;
    if (r === "cancelled") { setView((v) => ({ ...v, note: "로그인 창이 닫혔어요. 다시 눌러 주세요." })); return; }
    retried.current = true;
    await run();
  };
  useEffect(() => { if (!resume) run(); }, []); // eslint 규칙에 deps 검사는 없다 — 처음 한 번만

  const at = view.at;
  const title = { running: "탈퇴하는 중", unreachable: "시작하지 못했어요", records: "다 지우지 못했어요", resume: "탈퇴가 끝나지 않았어요", last: "로그인 계정만 남았어요", account: "로그인 계정만 남았어요", done: "탈퇴가 끝났어요" }[at];
  return (
    <div style={{ background: UI.bg, color: UI.text, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, wordBreak: "keep-all" }}>
      <Tile padding={20} style={{ width: "100%", maxWidth: 440 }}>
        <h1 style={{ fontSize: UI.fs.xl, fontWeight: 600, margin: 0 }}>{title}</h1>
        <div role="status">
          {at === "running" && <p style={para}>{STEP_TEXT[view.step]}.<br />끝날 때까지 앱을 닫지 말아 주세요.</p>}
          {at === "unreachable" && <p style={para}>서버에 연결하지 못했어요. 아직 지운 것은 없어요.</p>}
          {at === "records" && <p style={para}>서버에 기록이 남아 있을 수 있어요. 인터넷 연결을 확인하고 다시 시도해 주세요. 로그인 계정은 아직 그대로예요.</p>}
          {at === "resume" && <p style={para}>지난번에 지우다가 멈췄어요. 남은 기록을 이어서 지울 수 있어요.</p>}
          {at === "last" && <p style={para}>지난번에 기록은 모두 지웠어요. 로그인 계정만 지우면 탈퇴가 끝나요.</p>}
          {at === "account" && <p style={para}>기록은 모두 지웠어요. 계정을 지우려면 같은 구글 계정으로 한 번 더 로그인해야 해요.</p>}
          {at === "done" && <p style={para}>서버의 기록과 이 기기의 사본을 지웠어요.{view.account ? " 로그인 계정도 지웠어요." : " 로그인 계정은 운영자가 지웁니다."}</p>}
          {view.note && <p style={{ ...para, color: UI.warn }}>{view.note}</p>}
          {at === "done" && view.left?.length > 0 && <ul style={{ ...list, marginTop: 12 }}>{view.left.map((k) => LEFT_TEXT[k] && <li key={k}>{LEFT_TEXT[k]}</li>)}</ul>}
        </div>
        {(at === "unreachable" || at === "records") && <PillButton tone="gold" onClick={run} style={{ ...wide, marginTop: 20 }}>다시 시도</PillButton>}
        {at === "resume" && <PillButton tone="gold" onClick={run} style={{ ...wide, marginTop: 20 }}>이어서 지우기</PillButton>}
        {at === "last" && <PillButton tone="gold" onClick={run} style={{ ...wide, marginTop: 20 }}>계정 지우기</PillButton>}
        {at === "account" && <PillButton tone="gold" onClick={again} style={{ ...wide, marginTop: 20 }}>다시 로그인하고 계정 지우기</PillButton>}
        {at === "unreachable" && <PillButton tone="soft" onClick={onBack} style={wide}>앱으로 돌아가기</PillButton>}
        {(at === "records" || at === "resume" || at === "last") && <PillButton tone="soft" onClick={() => onLeave()} style={wide}>나중에 하기(로그아웃)</PillButton>}
        {at === "account" && <PillButton tone="soft" onClick={() => giveUp(view.left)} style={wide}>그냥 로그아웃</PillButton>}
        {at === "done" && <PillButton tone="gold" onClick={() => onLeave()} style={{ ...wide, marginTop: 20 }}>처음 화면으로</PillButton>}
      </Tile>
    </div>
  );
}
