// 탈퇴 — 지우는 차례(4걸음 d). 화면은 components/WithdrawScreen.jsx, 운영자에게는 들어오는 길이 없다.
//
//   ① 알림 주소·상태 → ② 공유 링크 → ③ 서버 기록 → ④ 회원 표시 → ⑤ 이 기기의 사본 → ⑥ 로그인 계정
//
// ③이 끝나기 전에는 ⑤·⑥을 하지 않는다 — 기록이 서버에 남은 채 계정만 사라지면 본인도 지울 수 없다.
// ④ 뒤에는 규칙이 다른 기기의 쓰기를 거절한다(회원 표시가 없으므로). 새 규칙을 게시하기 전에는 ④가 거절된다.
// ⑥ 직전에 서버 기록을 한 번 더 비운다 — 그 사이 다른 기기가 앱을 열어 제 사본을 다시 올렸을 수 있다.
// ①·②·④는 못 해도 계속 가고, 못 한 것을 left 에 모아 끝 화면에서 알린다.
// 도중에 앱을 닫아도 이어 가도록 어디까지 했는지를 이 기기에 적는다(dt_withdraw_<uid>).
import { getCurrentUserId, clearLocalUserData, readShareLinks, eraseServerRecords, eraseRevivedRecords, eraseMembership } from "./store.js";
import { deleteAccount } from "./auth.js";
import { disablePush } from "./push.js";
import { revokeShareLink, isExpired } from "./shareLink.js";

const keyOf = (uid) => "dt_withdraw_" + uid;
// 표시: { left: 못 지운 것들, records: ③까지 끝남, local: ⑤까지 끝남 }. 없으면 null
export function readWithdraw(uid) {
  try {
    const raw = localStorage.getItem(keyOf(uid));
    if (raw === null) return null;
    const m = JSON.parse(raw);
    return { records: !!m?.records, local: !!m?.local, left: Array.isArray(m?.left) ? m.left : [] };
  } catch { return null; }
}
const saveWithdraw = (uid, mark) => { try { localStorage.setItem(keyOf(uid), JSON.stringify(mark)); } catch { /* 못 적으면 이어서 지우기만 안 된다 */ } };
const clearWithdraw = (uid) => { try { localStorage.removeItem(keyOf(uid)); } catch { /* 저장소 접근 불가 */ } };

const okWithin = (p, ms) => Promise.race([p.then((v) => v !== false, () => false), new Promise((res) => setTimeout(() => res(false), ms))]);

/* 한 번에 끝까지. onStep(이름)은 지금 무엇을 지우는지 화면에 알린다.
   반환 { status, left }
     "unreachable" 서버에 닿지 못해 시작하지 않았다(아무것도 안 지움)
     "records"     ③에서 멈췄다 — 다시 부르면 이어서 지운다
     "account"     로그인 계정만 남았다(reason: "login" 이면 다시 로그인해야 함)
     "done"        모두 끝 */
export async function runWithdraw(uid, onStep = () => {}) {
  const mine = () => getCurrentUserId() === uid;
  let mark = readWithdraw(uid);
  if (!uid || !mine()) return { status: mark ? "records" : "unreachable", left: [] };

  const resumed = !!mark?.records;
  if (!resumed) {
    onStep("server");
    let links;
    try { links = await readShareLinks(uid); }
    catch { return { status: mark ? "records" : "unreachable", left: [] }; }
    if (!mine()) return { status: mark ? "records" : "unreachable", left: [] };
    const left = [];
    saveWithdraw(uid, { left });
    if (!(await okWithin(disablePush(uid, { purge: true }), 12000))) left.push("push");
    for (const l of links) {
      if (!isExpired(l) && !(await okWithin(revokeShareLink(l.token), 10000)) && !left.includes("share")) left.push("share");
    }
    onStep("records");
    if (!mine() || !(await eraseServerRecords(uid))) return { status: "records", left };
    mark = { left, records: true };
    saveWithdraw(uid, mark);
  }

  if (!mark.local) {
    onStep("rest");
    // 이어서 하는 때 — ④가 회원 표시를 지우면 규칙이 막아 되살아난 기록을 더는 지울 수 없으므로 먼저 본다
    if (resumed && !(await eraseRevivedRecords(uid))) return { status: "records", left: mark.left };
    if (!(await eraseMembership(uid)) && !mark.left.includes("member")) mark.left.push("member");
    clearLocalUserData(uid);
    mark = { ...mark, local: true };
    saveWithdraw(uid, mark); // 위에서 표시까지 지워졌다 — 계정이 남아 있는 동안은 이어서 지울 수 있게 다시 적는다
  }

  onStep("account");
  if (!(await eraseRevivedRecords(uid))) return { status: "records", left: mark.left };
  const r = await deleteAccount(uid);
  if (r !== "deleted") return { status: "account", reason: r, left: mark.left };
  clearWithdraw(uid);
  return { status: "done", left: mark.left };
}
