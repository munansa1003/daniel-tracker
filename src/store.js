// Firebase Firestore 기반 저장소 (다중 사용자 지원)
import { db } from "./firebase.js";
import { doc, getDoc, getDocFromServer, setDoc, deleteDoc, collection, getDocs, getDocsFromServer, runTransaction, waitForPendingWrites } from "firebase/firestore";
import { getPending, addPending, removePending, getTombstoneIds, _resetPendingMemoryForTests } from "./syncQueue.js";
import { earliestRuleApplies, prefersMeasurement } from "./bodyDraft.js";
import { stableJson, dayItemId, noteEdits, mergeEdits } from "./restoreEdits.js";

/* 재전송 전용 병합 (2026-08 감사 R-02) ─────────────────────────────────
   bodylog(배열)·body-drafts(맵)는 "날짜별 항목의 집합"이 문서 하나에 담긴 형태다.
   store.set은 키 단위 last-write-wins라, 오프라인 대기분을 그대로 재전송하면
   그 사이 다른 기기가 확정한 날이 통째로 사라진다. 자동 확정이 도입된 뒤로는 앱을
   여는 것만으로 이 쓰기가 일어나므로 두 기기가 각자 bodylog를 쓰는 일이 흔해졌다.

   합치는 규칙(같은 날짜가 양쪽에 있을 때):
     · 사람이 손댄 값(auto 없음)이 자동값을 이긴다 — 병합 계층의 잠금 철학과 같은 방향
     · 둘 다 자동이면 더 최신 측정(sampleTs)이 이긴다 — B2 규칙과 같은 방향
       (2026-12-08~ 날짜는 반대로 더 이른 측정이 이긴다, 단 체중·체지방이 다 있는 측정이 먼저 —
        bodyDraft.prefersMeasurement. 시각 없는 쪽은 "가장 늦음")
     · 둘 다 사람 값이면 이 기기 값을 쓴다(방금 만든 것이 사용자의 최신 의도)
   tombstoned에 있는 날짜는 되살리지 않는다(사용자가 명시적으로 지운 것).
   그 외 키는 병합하지 않는다 — day 문서를 합치면 지운 끼니·운동이 되살아난다. */
export const MERGEABLE_KEYS = new Set(["bodylog", "body-drafts"]);

const isAuto = (r) => !!(r && r.auto);
const tsOf = (r) => (r && Number.isFinite(r.sampleTs) ? r.sampleTs : -Infinity);

function pickRecord(localRec, remoteRec) {
  if (!remoteRec) return localRec;
  if (!localRec) return remoteRec;
  if (isAuto(localRec) !== isAuto(remoteRec)) return isAuto(localRec) ? remoteRec : localRec; // 사람 손이 이긴다
  if (isAuto(localRec) && isAuto(remoteRec)) {
    if (earliestRuleApplies(localRec.date)) return prefersMeasurement(remoteRec, localRec) ? remoteRec : localRec;
    return tsOf(remoteRec) > tsOf(localRec) ? remoteRec : localRec;
  }
  return localRec;
}

export function mergeForFlush(key, local, remote, tombstoned = new Set()) {
  if (!MERGEABLE_KEYS.has(key) || remote === undefined || remote === null) return local;

  if (key === "bodylog") {
    if (!Array.isArray(local) || !Array.isArray(remote)) return local;
    const byDate = new Map();
    for (const r of remote) if (r && typeof r.date === "string" && !tombstoned.has(r.date)) byDate.set(r.date, r);
    for (const l of local) {
      if (!l || typeof l.date !== "string") continue;
      byDate.set(l.date, pickRecord(l, byDate.get(l.date)));
    }
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  // body-drafts — { "YYYY-MM-DD": {…, sampleTs} }
  if (!local || typeof local !== "object" || Array.isArray(local)) return local;
  if (typeof remote !== "object" || Array.isArray(remote)) return local;
  // 초안 흔적은 **측정 단위**(date|sampleTs)다 — 날짜로 막으면 같은 날 재측정한 새 초안까지
  // 영영 못 들어온다(감사 R-27).
  const out = { ...local };
  for (const [date, rec] of Object.entries(remote)) {
    if (!rec || tombstoned.has(`${date}|${rec.sampleTs}`)) continue;
    const cur = out[date];
    // (같은 측정을 1분 안에서 묶지는 않는다 — 감사 #126 F5, 미룸)
    const wins = earliestRuleApplies(date) ? prefersMeasurement(rec, cur) : tsOf(rec) > tsOf(cur);
    if (!cur || wins) out[date] = rec;
  }
  return out;
}

/* ── 같은 키 연속 쓰기 순번 (코드 검수 2026-12-17 #1) ─────────────────────
   store.set 은 서버 응답을 기다리는 동안 같은 키에 또 쓰일 수 있다(음식을 빠르게 이어 넣기).
   예전에는 먼저 끝난 쓰기가 대기열에서 키를 지워, 뒤의 쓰기가 실패하면 재전송 목록이 비었다.
   키마다 순번을 세고 "내가 마지막 쓰기일 때만" 대기분을 지운다. 메모리에만 둔다 —
   새로 연 앱에는 전송 중인 쓰기가 없으므로 순번이 필요 없다. */
const _writeSeq = new Map();
const seqKey = (uid, key) => uid + "|" + key;
function bumpWriteSeq(uid, key) {
  const n = (_writeSeq.get(seqKey(uid, key)) || 0) + 1;
  _writeSeq.set(seqKey(uid, key), n);
  return n;
}
const currentWriteSeq = (uid, key) => _writeSeq.get(seqKey(uid, key)) || 0;
const isLatestWrite = (uid, key, seq) => currentWriteSeq(uid, key) === seq;

/* ── 폰 저장 공간 부족 (코드 검수 2026-12-17 #4) ─────────────────────
   예전에는 localStorage.setItem 이 용량 초과로 throw 하면 store.set 이 그 자리에서 멈춰
   서버 저장도 하지 않고 화면에도 아무 말이 없었다. 이제는
     ① 폰에 못 적어도 서버 저장은 그대로 시도한다
     ② 폰의 옛 값은 **지우지 않는다** — 지우면 그 키를 읽는 쪽(자동 수신 병합 등)이 "기록 없음"으로 보고
        서버 이력을 덮는다(교차 검수 #131 A·B). 대신 새 값을 **메모리 덧씌움(_memOverlay)**에 두고,
        이 세션의 모든 읽기(getLocalAll·get 실패 대체·재전송)가 폰의 낡은 값 대신 이 값을 쓴다.
        나중에 그 키를 폰에 적는 데 성공하면 덧씌움을 지운다.
     ③ 화면 알림은 서버 저장을 **시작한 뒤에** 보낸다(window 이벤트 "dt-store-warning", 다음 틱) —
        알림 창이 먼저 뜨면 닫기 전까지 서버 저장이 시작되지 않았다(교차 검수 F). */
export const STORE_WARNING_EVENT = "dt-store-warning";
const _memOverlay = new Map(); // "uid|key" → 값 (폰에 못 적은 최신 값)
function emitStoreWarning(kind, key) {
  setTimeout(() => {
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent(STORE_WARNING_EVENT, { detail: { kind, key } }));
      }
    } catch { /* 알림 실패는 저장을 막지 않는다 */ }
  }, 0);
}
/* 낡은 폰 값 표시 — 앱을 다시 켜도 남는다(교차 검수 #131 재검수 2·3).
   메모리 덧씌움은 앱을 닫으면 사라지고, 다시 켠 뒤에는 폰의 **옛 값**만 남는다. 그 옛 값을
   재전송하거나(서버의 새 값을 되덮음) 그 위에 새 기록을 쌓으면(서버에만 있던 날이 빠짐) 기록이 사라졌다.
   그래서 "이 키의 폰 값은 낡았다"는 작은 표시를 따로 적어 둔다. 표시가 있는 키는
     · 재전송하지 않고(대기열만 정리), 전체 조회 때 서버 값으로 맞춘다
     · 집합 키(체성분·초안)의 새 저장은 서버 값과 합친 뒤 보낸다
   폰에 그 키를 적는 데 성공하면 표시를 지운다. */
const fromCache = (snap) => !!(snap && snap.metadata && snap.metadata.fromCache);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
const staleKeyOf = (uid) => "dt_stale_" + uid;
function readStale(uid) {
  try { const a = JSON.parse(localStorage.getItem(staleKeyOf(uid)) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function markStale(uid, key) {
  const list = readStale(uid);
  if (list.includes(key)) return;
  list.push(key);
  try { localStorage.setItem(staleKeyOf(uid), JSON.stringify(list)); }
  catch {
    // 표시조차 못 적을 만큼 꽉 찼다 — 그 키의 옛 값을 지워 자리를 만든다. 옛 값이 없으면
    // 읽는 쪽이 서버 값을 쓰게 되고, 옛 값이 서버를 되덮는 일은 없다.
    try { localStorage.removeItem("dt_" + uid + "_" + key); localStorage.setItem(staleKeyOf(uid), JSON.stringify(list)); } catch { /* 더는 못 함 */ }
  }
}
function clearStale(uid, key) {
  const list = readStale(uid);
  if (!list.includes(key)) return;
  try { localStorage.setItem(staleKeyOf(uid), JSON.stringify(list.filter((k) => k !== key))); } catch { /* 다음 기회 */ }
}
// 폰 값이 낡았다고 표시된 키(이번 세션 덧씌움이 없을 때 = 다시 켠 뒤)
const isStaleOnDisk = (uid, key) => readStale(uid).includes(key);

/* 통째 교체 표시 — 백업 복원한 체성분·초안(#132 검수 2). 재전송·전체 조회는 보통 서버 값과 "합치는데",
   복원은 백업에 없는 기록을 **지우려는** 것이라 합치면 지울 기록이 되살아난다. 표시가 있는 키는 서버로
   보낼 때까지 합치지 않고 폰 값을 그대로 보낸다. 서버에 보내는 데 성공하면 표시를 지운다. */
const replaceKeyOf = (uid) => "dt_replace_" + uid;
function readReplace(uid) {
  try { const a = JSON.parse(localStorage.getItem(replaceKeyOf(uid)) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function markReplace(uid, key) {
  const list = readReplace(uid);
  if (list.includes(key)) return;
  list.push(key);
  try { localStorage.setItem(replaceKeyOf(uid), JSON.stringify(list)); } catch { /* 공간 부족 — 합치기로 돌아간다 */ }
}
function clearReplace(uid, key) {
  clearRestoreLeft(uid, key);
  clearReplaceMarks(uid, key);
}
function clearReplaceMarks(uid, key) {
  clearReplaceKnown(uid, key);
  const list = readReplace(uid);
  if (!list.includes(key)) return;
  try { localStorage.setItem(replaceKeyOf(uid), JSON.stringify(list.filter((k) => k !== key))); } catch { /* 다음 기회 */ }
}
const isReplace = (uid, key) => readReplace(uid).includes(key);
/* 끝나지 않은 복원(#132 Codex 최종 1·2) — 복원으로 보낼 키를 폰에 적어 두고, 이번 세션에 복원한 키는 메모리에도 둔다.
   앱을 다시 켰는데 앞 세션 복원의 남은 키가 대기열에 있으면 **자동으로 보내지 않는다** — 그 사이 다른 기기가 그날 식사·
   체성분을 새로 적었으면 모르고 덮었다. 대신 대기열에서 빼고(서버 값이 폰을 맞춤) "같은 백업을 다시 넣어 달라"고 알린다.
   다시 복원하면 그때의 서버·화면을 기준으로 보낸다. 같은 세션 안의 재시도(오프라인 등)는 예전처럼 보낸다. */
const restoreLeftKeyOf = (uid) => "dt_restoreLeft_" + uid;
const restoreIncompleteKeyOf = (uid) => "dt_restoreIncomplete_" + uid;
const _restoreThisSession = new Set();
function readRestoreLeft(uid) {
  try { const a = JSON.parse(localStorage.getItem(restoreLeftKeyOf(uid)) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function markRestoreLeft(uid, key) {
  _restoreThisSession.add(uid + "|" + key);
  const list = readRestoreLeft(uid);
  if (list.includes(key)) return;
  list.push(key);
  try { localStorage.setItem(restoreLeftKeyOf(uid), JSON.stringify(list)); } catch { /* 못 적으면 예전처럼(다음 세션에도 보냄) */ }
}
function clearRestoreLeft(uid, key) {
  const list = readRestoreLeft(uid);
  if (!list.includes(key)) return;
  try { localStorage.setItem(restoreLeftKeyOf(uid), JSON.stringify(list.filter((k) => k !== key))); } catch { /* 다음 기회 */ }
}
// 앞 세션 복원의 남은 키인가 — 폰·화면의 값이 "보내지 않은 백업 값"이다. 그 위에 새로 적은 기록의 손댄 표시가
// 읽히면 아니다(손댄 항목만 합쳐 보낸다). 표시를 못 적었거나 깨졌으면 "남은 복원" 그대로라 보내지 않고 서버가 이긴다.
const isOldRestore = (uid, key) => !_restoreThisSession.has(uid + "|" + key) && readRestoreLeft(uid).includes(key) && !editsOf(uid, key);
const noteRestoreIncomplete = (uid) => { try { localStorage.setItem(restoreIncompleteKeyOf(uid), "1"); } catch { /* 알림만 빠진다 */ } };
// 앞 세션 복원의 남은 키면 대기열에서 빼고 "복원 안 끝남"을 적는다 — 뺐으면 true.
// "남은 복원" 표시(dt_restoreLeft)는 서버 값이 폰을 맞출 때까지 둔다 — 오프라인이면 폰·화면은 아직 백업 값이라,
// 그 위에 적은 끼니를 통째로 보내면 다른 기기 기록을 덮는다(아래 noteRestoreEdit 이 이 표시를 본다)
function dropLeftoverRestore(uid, key) {
  if (!isOldRestore(uid, key)) return false;
  removePending(uid, key);
  clearReplaceMarks(uid, key);
  noteRestoreIncomplete(uid);
  return true;
}
/* 끊긴 복원 위에 새로 적은 기록(2026-12-22) ─────────────────────────────
   예전에는 끊긴 복원의 키에 새 끼니를 적어도 "남은 복원"으로 보고 다음 시작에 대기열에서 뺐다 — 그 끼니가 사라졌다.
   이제 새로 저장하면 **내가 손댄 항목**을 따로 적어 둔다(dt_restoreEdits_<uid>).
   다음 세션부터 그 키는 서버를 먼저 읽어 손댄 항목은 내 값·나머지는 서버 값으로 합쳐 보낸다(restoreEdits.js) —
   손대지 않은 백업 값은 여전히 다른 기기 기록을 덮지 않는다(#132). 복원한 그 세션 안에서는 예전처럼 통째로 보낸다.
   폰 저장 공간이 꽉 찼을 때(감사 #136 F1): "남은 복원" 표시는 서버로 갈 때까지 지우지 않고, 손댄 표시는 그 값이 폰에
   적힌 **뒤에만** 적는다. 그래서 폰의 값과 손댄 표시는 늘 짝이 맞고, 짝이 없으면 다시 켠 뒤 보내지 않는다. */
const editsKeyOf = (uid) => "dt_restoreEdits_" + uid;
const _memEdits = new Map();  // uid|key → 손댄 표시
const _screenVal = new Map(); // uid|key → 화면이 갖고 있는 값(폰 값은 서버와 합친 뒤 화면과 달라질 수 있다)
function readEditsAll(uid) {
  try { const o = JSON.parse(localStorage.getItem(editsKeyOf(uid)) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
// 모양이 깨진 표시는 없는 것으로 본다
const validEdits = (e) => (e && typeof e === "object" && !Array.isArray(e) && Object.values(e).every(Array.isArray) ? e : undefined);
const editsOf = (uid, key) => _memEdits.get(uid + "|" + key) || validEdits(readEditsAll(uid)[key]);
function dropSavedEdits(uid, key) {
  const all = readEditsAll(uid);
  if (!(key in all)) return;
  delete all[key];
  try { localStorage.setItem(editsKeyOf(uid), JSON.stringify(all)); } catch { /* 다음 기회 */ }
}
function clearEdits(uid, key) {
  _memEdits.delete(uid + "|" + key);
  _screenVal.delete(uid + "|" + key);
  dropSavedEdits(uid, key);
}
// 지금 폰에 있는 값(못 적었으면 메모리 값). 없거나 깨졌으면 undefined
function phoneValue(uid, key) {
  const ov = overlayOf(uid, key);
  if (ov !== undefined) return ov;
  try { const raw = localStorage.getItem("dt_" + uid + "_" + key); return raw === null ? undefined : JSON.parse(raw); } catch { return undefined; }
}
// 저장(set)이 폰에 적기 **전에** 부른다 — 끊긴 복원 위의 저장이면 손댄 항목을 메모리에 적는다(폰에는 saveEdits)
function noteRestoreEdit(uid, key, value) {
  const k = uid + "|" + key;
  const left = readRestoreLeft(uid).includes(key);
  const had = editsOf(uid, key);
  if (!left && !had) return;
  const sameSession = _restoreThisSession.has(k);
  const edits = noteEdits(key, _screenVal.has(k) ? _screenVal.get(k) : phoneValue(uid, key), value, had);
  if (sameSession && !had && !Object.keys(edits).length) return; // 복원이 자기 값을 보내는 것 — 새 기록이 아니다
  if (!had && !sameSession) noteRestoreIncomplete(uid);
  _memEdits.set(k, edits);
  _screenVal.set(k, value);
}
// 값이 폰에 적힌 **뒤에** 부른다 — 값을 못 적었는데 표시만 적으면, 다시 켠 뒤 폰의 백업 값을 "내가 고친 값"으로 보낸다.
// 못 적으면 옛 표시가 남거나(그 표시에 없는 항목은 서버가 이김) 표시가 없다("남은 복원"이라 보내지 않음).
function saveEdits(uid, key) {
  const edits = _memEdits.get(uid + "|" + key);
  if (!edits) return;
  try { localStorage.setItem(editsKeyOf(uid), JSON.stringify({ ...readEditsAll(uid), [key]: edits })); } catch { /* 위 설명 */ }
}
// 이 키를 "손댄 항목만" 합쳐 보내야 하면 표시를, 아니면 undefined. 서버와 합쳐 폰을 바꾸기 전에 불러 화면 값을 붙잡는다
function activeEdits(uid, key) {
  const k = uid + "|" + key;
  const edits = editsOf(uid, key);
  if (!edits || _restoreThisSession.has(k)) return undefined;
  if (!_screenVal.has(k)) _screenVal.set(k, phoneValue(uid, key));
  if (!_memEdits.has(k)) { _memEdits.set(k, edits); noteRestoreIncomplete(uid); } // 앞 세션에서 넘어왔다 = 그 복원은 다 못 끝냈다
  clearReplaceMarks(uid, key); // 앞 세션의 "통째 교체"는 끝났다
  return edits;
}
// 서버에 보냈다 — 다시 켜면 폰 값이 곧 서버와 합친 값이라 표시가 필요 없다. 이번 세션 화면은 아직 옛 바탕이라 메모리
// 표시는 전체 조회가 화면을 맞출 때(settleRebase)까지 둔다. 복원한 세션 안이면 통째로 보낸 것이라 모두 지운다.
function finishEdits(uid, key) {
  if (_restoreThisSession.has(uid + "|" + key)) clearEdits(uid, key);
  else dropSavedEdits(uid, key);
}
/* 복원할 때 "알던 날짜" — 화면·폰·백업에 있던 날짜(#132 Codex 2). 복원이 끊긴 뒤 다른 기기에서 새로 잰
   체성분은 이 목록에 없는 날짜라, 통째로 보낼 때도 서버에서 지우지 않고 남긴다. 알던 날짜는 백업 값이 이긴다. */
const replaceKnownKeyOf = (uid) => "dt_replaceKnown_" + uid;
function readReplaceKnownAll(uid) {
  try { const o = JSON.parse(localStorage.getItem(replaceKnownKeyOf(uid)) || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; }
}
function setReplaceKnown(uid, key, ids) {
  const all = readReplaceKnownAll(uid);
  all[key] = ids;
  try { localStorage.setItem(replaceKnownKeyOf(uid), JSON.stringify(all)); } catch { /* 못 적으면 예전처럼 통째로 보낸다 */ }
}
function clearReplaceKnown(uid, key) {
  const all = readReplaceKnownAll(uid);
  if (!(key in all)) return;
  delete all[key];
  try { localStorage.setItem(replaceKnownKeyOf(uid), JSON.stringify(all)); } catch { /* 다음 기회 */ }
}
const replaceKnownOf = (uid, key) => { const a = readReplaceKnownAll(uid)[key]; return Array.isArray(a) ? new Set(a) : null; };
// 통째 교체 값에 "복원 뒤 서버에 새로 생긴 날짜"만 더한다
export function keepNewRemote(key, local, remote, known) {
  if (!known) return local;
  if (key === "bodylog") {
    if (!Array.isArray(local) || !Array.isArray(remote)) return local;
    const have = new Set(local.filter((r) => r && typeof r.date === "string").map((r) => r.date));
    const add = remote.filter((r) => r && typeof r.date === "string" && !known.has(r.date) && !have.has(r.date));
    return add.length ? [...local, ...add].sort((a, b) => a.date.localeCompare(b.date)) : local;
  }
  if (!local || typeof local !== "object" || Array.isArray(local) || !remote || typeof remote !== "object" || Array.isArray(remote)) return local;
  let out = local;
  for (const [date, rec] of Object.entries(remote)) {
    if (known.has(date) || date in out) continue;
    if (out === local) out = { ...local };
    out[date] = rec;
  }
  return out;
}

/* "옛 바탕 위의 새 기록" 표시 — 교차 검수 #131 재검수 2차 1·3.
   낡은 폰 값 위에서 체성분·초안·하루(식단·운동) 기록을 새로 저장하면, 화면이 가진 목록에는
   서버에만 있던 날·항목이 빠져 있다. 첫 저장만 서버와 합치면, 화면은 여전히 빠진 목록을 들고 있어
   두 번째 저장이 서버에서 그 항목을 지웠다. 그래서 전체 조회가 서버 값을 화면에 넣어 줄 때까지
   이 키의 저장·재전송은 매번 서버 값과 합친다. 폰에 못 적어도 이번 세션 메모리로 지킨다. */
const rebaseKeyOf = (uid) => "dt_rebase_" + uid;
const _memRebase = new Set(); // uid|key
const needsRebaseMerge = (key) => MERGEABLE_KEYS.has(key) || key.startsWith("day:");
function readRebase(uid) {
  try { const a = JSON.parse(localStorage.getItem(rebaseKeyOf(uid)) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function markRebase(uid, key) {
  _memRebase.add(uid + "|" + key);
  const list = readRebase(uid);
  if (list.includes(key)) return;
  try { localStorage.setItem(rebaseKeyOf(uid), JSON.stringify([...list, key])); } catch { /* 메모리 표시로 이번 세션은 지킨다 */ }
}
function clearRebase(uid, key) {
  _memRebase.delete(uid + "|" + key);
  _rebaseSent.delete(seqKey(uid, key));
  const list = readRebase(uid);
  if (!list.includes(key)) return;
  try { localStorage.setItem(rebaseKeyOf(uid), JSON.stringify(list.filter((k) => k !== key))); } catch { /* 다음 기회 */ }
}
const isRebase = (uid, key) => _memRebase.has(uid + "|" + key) || readRebase(uid).includes(key);

// 하루 기록(식단·운동) 합치기 — 옛 바탕 위의 새 기록을 보낼 때만 쓴다.
// 항목은 "이름|시각(ts)"으로 같은 것을 찾는다(mergeMigrated 와 같은 규칙) — 내용 전체로 비교하면 고친 항목이
// 두 개가 되고, 서버가 칸 순서를 바꿔 저장하면 안 고친 항목도 두 배가 됐다(#131 재검수 3차 1·2).
// 이 기기 항목은 모두 두고(고친 값이 이김), 서버에만 있는 항목을 더한다. 단 이 기기가 이 기간에 보낸 적이 있는데
// 지금 없는 항목(= 이 기기에서 지운 것)은 더하지 않는다(sent). 옛 바탕에서 지운 항목은 되살아날 수 있다 —
// 기록이 사라지는 것보다 되돌리기 쉬운 쪽(다시 지우면 됨)이라 그렇게 둔다(DECISIONS.md).
export { dayItemId };
export function mergeDayRecords(local, remote, sent = new Set()) {
  if (!remote || typeof remote !== "object" || Array.isArray(remote)) return local;
  if (!local || typeof local !== "object" || Array.isArray(local)) return remote;
  // 같은 이름·시각의 항목이 여러 개일 수 있다(예전 "어제 전체 가져오기") — 개수까지 센다(#131 재검수 4차 2):
  // 서버에 그 항목이 이 기기보다 많을 때만 모자란 만큼 더한다.
  const unionList = (l, r, field) => {
    const out = Array.isArray(l) ? [...l] : [];
    const mine = new Map();
    for (const x of out) { const id = dayItemId(x); mine.set(id, (mine.get(id) || 0) + 1); }
    const theirs = new Map();
    for (const x of Array.isArray(r) ? r : []) {
      const id = dayItemId(x);
      const n = (theirs.get(id) || 0) + 1;
      theirs.set(id, n);
      if (n <= (mine.get(id) || 0) || sent.has(field + "|" + id)) continue;
      out.push(x);
    }
    return out;
  };
  return { ...remote, ...local, meals: unionList(local.meals, remote.meals, "meals"), exercises: unionList(local.exercises, remote.exercises, "exercises") };
}
// 옛 바탕 기간에 화면이 저장한 하루 기록 항목(메모리) — 이 기기에서 지운 항목을 서버 값이 되살리지 않게.
// 저장(set)에서만 적는다: 재전송 값은 서버에서 더해 온 항목이 섞여 있어, 적으면 그 항목을 "지운 것"으로 오해한다.
const _rebaseSent = new Map(); // uid|key → Set<"meals|id">
// 마지막 전체 조회에서 서버가 실제로 돌려준 키(uid|key) — settleRebase 가 이것만 푼다
const _serverKeysSeen = new Set();
function noteRebaseSent(uid, key, value) {
  if (!key.startsWith("day:") || !value || typeof value !== "object") return;
  const k = seqKey(uid, key);
  let set = _rebaseSent.get(k);
  if (!set) { set = new Set(); _rebaseSent.set(k, set); }
  for (const f of ["meals", "exercises"]) for (const x of Array.isArray(value[f]) ? value[f] : []) set.add(f + "|" + dayItemId(x));
}
// 낡은 폰 값(재시작 뒤 대기열에 남은 것)과 서버 값 합치기 — 같은 항목·날짜는 **서버가 이기고**, 폰에만 있는
// 항목·날짜만 더한다(#131 Codex 1, 재확인 1: 체성분도 낡은 폰 값이 서버의 새 값을 덮지 않게)
// 이 기기에서 지운 체성분·초안(삭제 흔적)은 폰 값에 남아 있어도 더하지 않는다(재확인 P2)
function mergeStaleOverRemote(key, disk, remote, tomb = new Set()) {
  if (key.startsWith("day:")) return mergeDayRecords(remote, disk);
  if (key === "bodylog") {
    if (!Array.isArray(disk) || !Array.isArray(remote)) return remote ?? disk;
    const have = new Set(remote.filter((r) => r && typeof r.date === "string").map((r) => r.date));
    const add = disk.filter((r) => r && typeof r.date === "string" && !have.has(r.date) && !tomb.has(r.date));
    return add.length ? [...remote, ...add].sort((a, b) => a.date.localeCompare(b.date)) : remote;
  }
  if (!remote || typeof remote !== "object" || Array.isArray(remote) || !disk || typeof disk !== "object" || Array.isArray(disk)) return remote ?? disk;
  const keep = {};
  for (const [k, v] of Object.entries(disk)) if (!(v && tomb.has(`${k}|${v.sampleTs}`))) keep[k] = v;
  return { ...keep, ...remote };
}
// 같은 날 체성분·초안이 양쪽에 있을 때의 고르기 — 재전송 병합(mergeForFlush)과 같은 규칙
function pickerOf(key) {
  if (key === "bodylog") return pickRecord;
  if (key === "body-drafts") return (l, r, date) => mergeForFlush(key, { [date]: l }, { [date]: r })[date];
  return undefined;
}
// 옛 바탕 위의 새 값과 서버 값 합치기(키 종류별)
function mergeWithRemote(uid, key, local, remote) {
  const edits = activeEdits(uid, key);
  if (edits) return mergeEdits(key, local, remote, edits, pickerOf(key)); // 끊긴 복원 위의 새 기록
  if (MERGEABLE_KEYS.has(key)) return mergeForFlush(key, local, remote, getTombstoneIds(uid, key));
  if (key.startsWith("day:")) return mergeDayRecords(local, remote, _rebaseSent.get(seqKey(uid, key)));
  return local;
}

function writeLocalMirror(uid, key, value, { quiet = false } = {}) {
  if (_clearedUids.has(uid)) return false; // 로그아웃하며 지운 계정 — 다시 적지 않는다(#135 검수 2)
  try {
    localStorage.setItem("dt_" + uid + "_" + key, JSON.stringify(value));
    _memOverlay.delete(seqKey(uid, key));
    clearStale(uid, key);
    return true;
  } catch {
    _memOverlay.set(seqKey(uid, key), value);
    markStale(uid, key);
    // 서버 값을 폰에 옮겨 적는 것(조회)이 실패한 것은 사용자의 저장 실패가 아니다 — 알리지 않는다(재검수 14)
    if (!quiet) emitStoreWarning("local-full", key);
    return false;
  }
}
// 그 키의 최신 값이 폰에 없는가(이번 세션 메모리에만 있거나, 앞 세션에서 못 적었음)
export function isLocalStale(key, uid = getCurrentUserId()) {
  return !!uid && (_memOverlay.has(seqKey(uid, key)) || isStaleOnDisk(uid, key));
}
// 그 키의 최신 값이 폰이나 서버 어딘가에 확실히 남아 있는가 — 수신함 지우기(ack) 판단용(재검수 1)
export function isDurable(key, uid = getCurrentUserId()) {
  if (!uid) return false;
  return !(isLocalStale(key, uid) && getPending(uid).includes(key));
}
// 시험 전용 — 메모리 덧씌움·순번 비우기
export function _resetStoreMemoryForTests() { _restoreThisSession.clear(); _memEdits.clear(); _screenVal.clear(); _memOverlay.clear(); _writeSeq.clear(); _clearedUids.clear(); _syncedUids.clear(); _freshUids.clear(); _memRebase.clear(); _rebaseSent.clear(); _serverKeysSeen.clear(); _erasing.clear(); _resetPendingMemoryForTests(); }
// 폰 값(JSON 문자열) 대신 쓸 덧씌움 값 — 없으면 undefined
function overlayOf(uid, key) {
  const k = seqKey(uid, key);
  return _memOverlay.has(k) ? _memOverlay.get(k) : undefined;
}

// 탈퇴로 서버 기록을 지우는 계정(4걸음 d) — 늦게 끝난 화면의 저장·재전송이 지운 기록을 서버에 되살리지 않게 막는다
const _erasing = new Set();

let _userId = null;

export function setUserId(id) {
  if (id !== _userId) _loginGen++;
  _userId = id;
  _clearedUids.delete(id);
  localStorage.setItem("dt_currentUser", id);
}

export function getCurrentUserId() {
  if (_userId) return _userId;
  const saved = localStorage.getItem("dt_currentUser");
  if (saved) { _userId = saved; return saved; }
  return null;
}

/* 로그아웃할 때 이 기기에 남은 내 기록 지우기 (코드 검수 2026-12-17 #21) — 예전에는 로그아웃해도
   폰 저장소(dt_<uid>_*)에 몸 기록이 그대로 남아, 같은 폰을 다른 사람이 쓰면 개발 도구로 읽을 수 있었다.
   사용자가 "로그아웃"을 직접 누른 경우에만 부른다(토큰 만료 같은 자동 로그아웃에서는 안 지운다 —
   오프라인 기록이 사라질 수 있어서). 공용 음식·운동 캐시(dt_shared_*)는 개인 기록이 아니라 남긴다. */
// 서버에 아직 못 올린 키 수 = 재전송 목록. 폰에만 못 적고 서버에는 간 값(메모리 덧씌움만 있음)은 세지 않는다
// — 세면 로그아웃 때 "못 올린 기록"이라는 잘못된 경고가 떴다(#135 교차 검수 6).
export function unsentCount(uid = getCurrentUserId()) {
  if (!uid) return 0;
  return getPending(uid).length;
}
// 못 올린 기록의 "지문" — 키마다 그 키의 쓰기 순번. 로그아웃 확인 뒤에 새로 적힌 것이 있는지 건수가 아니라
// 이것으로 비교한다(#135 재검수 2차 17: 하나가 올라가고 새 하나가 생기면 건수는 같아 새 기록이 지워졌다).
export function unsentSnapshot(uid = getCurrentUserId()) {
  if (!uid) return {};
  const out = {};
  for (const k of getPending(uid)) out[k] = currentWriteSeq(uid, k);
  return out;
}
// before 뒤에 새로 생긴(또는 다시 적힌) 못 올린 기록이 있는가. 올라가서 빠진 것은 상관없다.
export function hasNewUnsent(before, uid = getCurrentUserId()) {
  const now = unsentSnapshot(uid);
  return Object.entries(now).some(([k, seq]) => !(k in (before || {})) || before[k] !== seq);
}

// 로그아웃하며 지운 계정 — 늦게 도착한 서버 조회·재전송 응답이 지운 기록을 폰에 다시 적지 않게 막는다
// (#135 교차 검수 2). 그 계정으로 다시 로그인하면(setUserId) 풀린다.
const _clearedUids = new Map(); // uid → "logout"(본인이 로그아웃) | "switch"(계정이 바뀌어 정리)
// 이번 세션에서 전체 조회(getAllData)가 성공한 계정 — 그 전에는 폰에 없는 키의 저장을 서버와 합친다(#135 Codex 1:
// 로그아웃으로 폰을 비운 뒤 다시 로그인해 불러오기 전에 체중을 적으면 서버의 1~3일이 지워지고 4일만 남았다)
const _syncedUids = new Set();
// 폰에 이 계정의 기록(하루·체성분·초안)이 하나도 없는 상태로 시작했는가 — 로그아웃 뒤 다시 로그인했거나 새 기기.
// 첫 확인 때 한 번 보고 전체 조회가 성공할 때까지 기억한다.
const _freshUids = new Map();
// 로그인 세대 — 로그아웃(기기 기록 지우기)·계정 바꿈마다 올린다. 그 전에 시작한 전체 조회의 늦은 답은 버린다
// (#135 Codex 최종 1: 불러오는 중에 로그아웃 → 늦은 답이 "불러오기 완료"를 되살려, 다시 로그인하면 덮개가 안 떴다)
let _loginGen = 0;
// 빈 기기로 시작했는데 아직 서버 기록을 한 번도 못 받았다는 표시(폰에 적어 둠) — 그 사이 워치 자동 수신 등으로 하루 기록이
// 생겨도, 앱을 다시 켰을 때 "평소 기기"로 보지 않는다(#135 Codex 최종 2)
const hydrateKey = (uid) => "dt_needsHydrate_" + uid;
function isFreshBeforeSync(uid) {
  if (_syncedUids.has(uid)) return false;
  if (_freshUids.has(uid)) return _freshUids.get(uid);
  try { if (localStorage.getItem(hydrateKey(uid)) === "1") { _freshUids.set(uid, true); return true; } } catch { /* 저장소 접근 불가 */ }
  let fresh = true;
  try {
    const p = "dt_" + uid + "_";
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(p + "day:") || k === p + "bodylog" || k === p + "body-drafts")) { fresh = false; break; }
    }
  } catch { /* 저장소 접근 불가 — 비어 있다고 본다 */ }
  _freshUids.set(uid, fresh);
  if (fresh) { try { localStorage.setItem(hydrateKey(uid), "1"); } catch { /* 못 적으면 이번 세션 메모리로만 */ } }
  return fresh;
}

/* 이 기기에서 앱에 들어온 계정 목록(마지막 = 가장 최근) — 계정이 바뀌면 앞사람 기록을 정리하는 데 쓴다(2026-12-22).
   예전에는 "로그아웃" 버튼을 눌렀을 때만 지워서, 로그인이 저절로 풀린 뒤 다른 사람이 들어오면 앞사람 기록이 폰에 그대로
   남았다. 목록에 없는 계정(이 기능 전의 계정·옛 프로필 ID)은 못 올린 기록이 있는지 확실하지 않아 건드리지 않는다. */
const ACCOUNTS_KEY = "dt_accounts";
function readAccounts() {
  try { const a = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && x) : []; } catch { return []; }
}
function writeAccounts(list) {
  try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch { /* 다음 기회 — 정리만 늦어진다 */ }
}
// 서버에 없을 수 있는 기록 수 — 재전송 대기분 + 보내지 않은 복원 값
// 목록이 깨져 읽을 수 없으면 "있다"(1)로 본다 — 모르면 지우지 않는다.
function unsafeCount(uid) {
  const n = new Set([...getPending(uid), ...readRestoreLeft(uid)]).size;
  if (n) return n;
  for (const k of ["dt_pendingSync_" + uid, restoreLeftKeyOf(uid)]) {
    try { const raw = localStorage.getItem(k); if (raw !== null && !Array.isArray(JSON.parse(raw))) return 1; } catch { return 1; }
  }
  return 0;
}
/* 초대 확인까지 끝나 앱에 들어올 때 부른다. 앞사람 기록이 모두 서버에 있으면 이 기기에서 지우고(서버 기록은 그대로),
   못 올린 것이 하나라도 있으면 **통째로 남긴다** — 그 계정으로 다시 로그인하면 이어서 올라간다.
   반환 { switched: 직전 계정과 다른가, kept: 남겨 둔 못 올린 기록 수 } */
export function enterAccount() {
  const uid = getCurrentUserId();
  if (!uid) return { switched: false, kept: 0 };
  const list = readAccounts();
  const next = [];
  let kept = 0;
  for (const other of list) {
    if (other === uid) continue;
    const n = unsafeCount(other);
    if (n) { kept += n; next.push(other); }
    else { clearLocalUserData(other); _clearedUids.set(other, "switch"); }
  }
  next.push(uid);
  if (JSON.stringify(next) !== JSON.stringify(list)) writeAccounts(next);
  return { switched: list.length > 0 && list[list.length - 1] !== uid, kept };
}

export function clearLocalUserData(uid) {
  if (!uid) return 0;
  if (uid === getCurrentUserId() || !getCurrentUserId()) _loginGen++;
  const exact = new Set(["dt_restoreLeft_" + uid, "dt_restoreEdits_" + uid, "dt_restoreIncomplete_" + uid, "dt_needsHydrate_" + uid, "dt_pendingSync_" + uid, "dt_tombstones_" + uid, "dt_migrated_" + uid, "dt_tdeeSnooze_" + uid, "dt_shareBand_" + uid, "dt_welcome_" + uid, "dt_withdraw_" + uid, "dt_stale_" + uid, "dt_replace_" + uid, "dt_replaceKnown_" + uid, "dt_rebase_" + uid]);
  _clearedUids.set(uid, "logout");
  if (readAccounts().includes(uid)) writeAccounts(readAccounts().filter((u) => u !== uid));
  const prefix = "dt_" + uid + "_";
  const doomed = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(prefix) || exact.has(k))) doomed.push(k);
    }
    for (const k of doomed) localStorage.removeItem(k);
  } catch { /* 저장소 접근 불가 — 지울 것도 없음 */ }
  const pre = uid + "|";
  for (const m of [_memOverlay, _memEdits, _screenVal]) for (const k of [...m.keys()]) if (k.startsWith(pre)) m.delete(k);
  // 저장 순번은 지우지 않고 이어서 센다 — 지우면 로그아웃 전에 보낸 옛 저장의 응답이 다시 로그인한 뒤의 새 저장과
  // 같은 순번이 되어, 새 저장의 "다시 보내기" 표시를 지웠다(#135 Codex 2)
  _syncedUids.delete(uid);
  _freshUids.delete(uid);
  for (const k of [..._memRebase]) if (k.startsWith(pre)) _memRebase.delete(k);
  for (const k of [..._rebaseSent.keys()]) if (k.startsWith(pre)) _rebaseSent.delete(k);
  for (const k of getPending(uid)) removePending(uid, k); // 메모리 대기분까지
  return doomed.length;
}

export function logout() {
  _userId = null;
  localStorage.removeItem("dt_currentUser");
}

// ── 멤버십 (초대 코드 게이트, 경로 B) ──
// members/{uid} 문서가 있어야 개인 데이터 규칙이 통과한다. 코드 유효성 검증은
// 클라이언트가 아니라 보안 규칙이 수행(invites/{code}.active == true, 또는 운영자 이메일).
// 이전의 _shared/profiles(프로필 선택 목록)는 Firebase Auth가 대체해 제거됨.
export async function getMembership() {
  const uid = getCurrentUserId();
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, "members", uid));
    if (snap.exists()) {
      localStorage.setItem("dt_" + uid + "_member", "1"); // 오프라인 시작용 캐시
      return snap.data();
    }
    return null; // 온라인으로 확인된 비멤버
  } catch {
    // 오프라인 등 조회 실패 — 이전에 확인된 멤버면 통과시켜 offline-first 유지
    return localStorage.getItem("dt_" + uid + "_member") === "1" ? { cached: true } : null;
  }
}

export async function joinWithInvite(code, email) {
  const uid = getCurrentUserId();
  if (!uid) return { ok: false, error: "no-user" };
  try {
    const data = { email: email || null, joinedAt: new Date().toISOString() };
    if (code) data.code = code.trim();
    // ⚠️ 순수 오프라인에서 setDoc은 reject가 아니라 무한 대기(§store.set 주석 참조).
    // 멤버 등록은 규칙 검증이 필수라 낙관적 성공 처리가 불가 → 타임아웃으로 탈출시켜
    // 게이트 UI가 "온라인 상태를 확인하세요"를 띄우게 한다. 대기 중이던 setDoc이
    // 온라인 복귀 후 성공해도 다음 시작의 getMembership이 문서를 발견하므로 무해.
    await Promise.race([
      setDoc(doc(db, "members", uid), data),
      new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "timeout" })), 8000)),
    ]);
    localStorage.setItem("dt_" + uid + "_member", "1");
    return { ok: true };
  } catch (e) {
    // permission-denied = 유효하지 않은 초대 코드 (규칙이 invites/{code} 검증에서 거부)
    return { ok: false, error: (e && e.code) || "unknown" };
  }
}

/* 공용 목록 쓰기 줄 세우기 (코드 검수 2026-12-17 #6) — 공용 목록은 "읽고 → 한 줄 붙여 → 통째로 쓰기"라
   사진 한 장의 음식 여러 개를 동시에 넣으면 서로의 결과를 덮어 일부가 빠졌다. 이 기기 안의 쓰기를
   하나씩 차례로 처리한다. 앞의 쓰기가 실패해도 뒤의 쓰기는 진행한다. */
let _sharedChain = Promise.resolve();
function serialShared(fn) {
  const p = _sharedChain.then(fn, fn);
  _sharedChain = p.then(() => {}, () => {});
  return p;
}

// ── 공용 음식·운동 DB (모든 사용자 공유) ──
// 교차 검수 #131 E: 예전에는 폰 캐시 쓰기(localStorage)가 공간 부족으로 실패하면 그 예외가 "서버 조회 실패"로
// 처리되어 낡은 캐시 목록을 돌려줬고, 추가·삭제가 그 낡은 목록으로 서버를 덮었다. 이제
//  · 캐시 쓰기 실패는 따로 삼킨다(서버에서 받은 목록은 그대로 돌려준다)
//  · 추가·삭제는 **서버에서 읽은 목록**으로만 쓴다. 서버를 못 읽으면 쓰지 않고 null.
//  · 서버 쓰기는 15초를 넘기면 실패로 본다 — 오프라인에서 setDoc 은 끝나지 않아, 줄 세운 뒤의 쓰기가
//    모두 멈췄다(교차 검수 I).
const SHARED_WRITE_TIMEOUT_MS = 15000;
const cacheShared = (cacheKey, list) => { try { localStorage.setItem(cacheKey, JSON.stringify(list)); } catch { /* 캐시 실패는 무시 */ } };
const readCachedShared = (cacheKey) => { try { const l = localStorage.getItem(cacheKey); return l ? JSON.parse(l) : []; } catch { return []; } };
async function readSharedFromServer(docName, cacheKey) {
  const snap = await getDoc(doc(db, "users", "_shared", "data", docName));
  if (!snap.exists()) return null;
  const list = snap.data().list || [];
  cacheShared(cacheKey, list);
  return list;
}
async function readSharedList(docName, cacheKey) {
  try {
    const list = await readSharedFromServer(docName, cacheKey);
    return list === null ? readCachedShared(cacheKey) : list;
  } catch (e) {
    console.error(`${docName} read error:`, e);
    return readCachedShared(cacheKey);
  }
}
async function writeSharedList(docName, cacheKey, change) {
  try {
    const current = (await readSharedFromServer(docName, cacheKey)) || [];
    const updated = change(current);
    if (updated === current) return current; // 바뀐 것 없음(이름 중복 등)
    let t;
    await Promise.race([
      setDoc(doc(db, "users", "_shared", "data", docName), { list: updated, updatedAt: new Date().toISOString() }),
      new Promise((_, rej) => { t = setTimeout(() => rej(new Error("timeout")), SHARED_WRITE_TIMEOUT_MS); }),
    ]).finally(() => clearTimeout(t));
    cacheShared(cacheKey, updated);
    return updated;
  } catch (e) {
    console.error(`${docName} write error:`, e);
    return null;
  }
}
const sameShared = (a, b) => (a.n || "").trim().toLowerCase() === (b.n || "").trim().toLowerCase();

export function getSharedFoods() { return readSharedList("shared-foods", "dt_shared_foods"); }
export function addSharedFood(food) {
  return serialShared(() => writeSharedList("shared-foods", "dt_shared_foods", (cur) =>
    cur.some(f => sameShared(f, food)) ? cur : [...cur, { ...food, addedAt: new Date().toISOString() }]));
}
export function deleteSharedFood(idx) {
  return serialShared(() => writeSharedList("shared-foods", "dt_shared_foods", (cur) => cur.filter((_, i) => i !== idx)));
}
export function getSharedExercises() { return readSharedList("shared-exercises", "dt_shared_exercises"); }
export function addSharedExercise(exercise) {
  return serialShared(() => writeSharedList("shared-exercises", "dt_shared_exercises", (cur) =>
    cur.some(e => sameShared(e, exercise)) ? cur : [...cur, { ...exercise, addedAt: new Date().toISOString() }]));
}

// ── 진행 사진 (개인) ──
// 경로: users/{uid}/data/photos/items/{id} — 기존 보안규칙(data/{document=**})에 맞고,
// getAllData(data 컬렉션 직속 문서만 조회)·localStorage 미러에 안 걸린다(용량 보호).
// 사진은 클라이언트에서 압축된 dataURL(≲300KB)로 문서당 1개 저장. JSON 백업엔 미포함.
export async function listProgressPhotos() {
  const uid = getCurrentUserId();
  if (!uid) return [];
  try {
    const snap = await getDocs(collection(db, "users", uid, "data", "photos", "items"));
    // 오프라인이면 Firestore가 오류 대신 **기기 캐시의 빈 목록**을 줄 수 있다 — "사진 없음"으로 보이면
    // "다시 불러오기"도 안 나왔다(#134 교차 검수 2). 캐시에서 온 빈 목록은 "모름"으로 돌려준다.
    if (snap && snap.metadata && snap.metadata.fromCache && (snap.empty || snap.size === 0)) return null;
    const arr = [];
    snap.forEach(d => arr.push({ id: d.id, ...d.data() }));
    return arr.sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.ts || 0) - (b.ts || 0));
  } catch (e) {
    console.error("listProgressPhotos error:", e);
    return null; // 오류(오프라인 등) — 빈 목록과 구분
  }
}

export async function saveProgressPhoto(photo) {
  const uid = getCurrentUserId();
  if (!uid || _erasing.has(uid)) return null;
  const id = `${photo.date}_${photo.ts}`;
  await setDoc(doc(db, "users", uid, "data", "photos", "items", id), photo);
  return id;
}

export async function deleteProgressPhoto(id) {
  const uid = getCurrentUserId();
  if (!uid) return false;
  await deleteDoc(doc(db, "users", uid, "data", "photos", "items", id));
  return true;
}

/* ── 탈퇴 (4걸음 d) ── 지우는 차례와 화면은 withdraw.js. 여기는 Firestore 만 다룬다.
   오프라인의 deleteDoc 은 끝나지 않는다 — 시간 제한을 둔다. 읽기는 서버가 직접 준 답만 쓰고, 캐시의 답은 실패로 본다.
   서버에서 읽는 것만으로는 모자란다: 지우기 요청이 서버에 못 가고 밀려 있으면 SDK 는 그 문서를 뺀 채 "서버의 답, 밀린 쓰기
   없음"(fromCache·hasPendingWrites 모두 false)으로 돌려준다(에뮬레이터로 확인, 감사 #146 U1). 그래서 밀린 쓰기가
   서버에 닿기를 먼저 기다리고, 안 끝나면 실패로 본다. */
const settleWrites = () => withTimeout(waitForPendingWrites(db), 20000);
async function readServerDocs(uid, ms, ...path) {
  await settleWrites();
  const snap = await withTimeout(getDocsFromServer(collection(db, "users", uid, "data", ...path)), ms);
  if (fromCache(snap)) throw new Error("서버가 아닌 기기 캐시의 답");
  const out = [];
  snap.forEach((d) => out.push({ path: [...path, d.id], data: d.data() }));
  return out;
}
// 살아 있을 수 있는 공유 링크 — 서버와 폰의 목표 기록에서 찾는다. 서버를 못 읽으면 throw(= 탈퇴를 시작하지 않는다)
export async function readShareLinks(uid) {
  const goals = (await readServerDocs(uid, 20000)).find((r) => r.path[0] === "goals")?.data.value;
  const links = [goals?.shareLink, readLocalAll(uid).goals?.shareLink].filter((l) => l && l.token);
  return links.filter((l, i) => links.findIndex((x) => x.token === l.token) === i);
}
// users/{uid}/data 아래(사진 포함)를 모두 지운다. 다시 읽어 빈 것을 본 뒤에만 true
export async function eraseServerRecords(uid) {
  if (!uid) return false;
  _erasing.add(uid);
  try {
    for (let round = 0; round < 3; round++) {
      // 사진은 한 장이 최대 900KB 라 읽는 데 오래 걸릴 수 있다
      const left = [...await readServerDocs(uid, 60000, "photos", "items"), ...await readServerDocs(uid, 20000)];
      if (!left.length) return true;
      for (let i = 0; i < left.length; i += 20) {
        await Promise.all(left.slice(i, i + 20).map((r) => withTimeout(deleteDoc(doc(db, "users", uid, "data", ...r.path)), 20000)));
      }
    }
  } catch (e) { console.error("eraseServerRecords error:", e); }
  return false;
}
// 지운 뒤 다른 기기가 앱을 열면 그 기기의 사본이 서버로 다시 올라온다(store.get·재전송). 계정을 지우기 직전에 한 번 더 비운다.
// 회원 표시가 이미 없으면 규칙이 그 기기의 쓰기도 이 기기의 읽기도 막으므로 볼 것이 없다.
export async function eraseRevivedRecords(uid) {
  try {
    await settleWrites(); // 회원 표시 지우기가 밀려 있으면 "없음"으로 보인다
    const snap = await withTimeout(getDocFromServer(doc(db, "members", uid)), 10000);
    if (!snap.exists() && !fromCache(snap)) return true;
  } catch { /* 못 읽었으면 아래에서 기록을 직접 본다 */ }
  return eraseServerRecords(uid);
}
// 회원 표시(가입 메일·초대 코드). 새 규칙(4걸음 e)을 게시하기 전에는 서버가 거절해 false — 끝 화면이 알린다
export async function eraseMembership(uid) {
  try { await withTimeout(deleteDoc(doc(db, "members", uid)), 10000); return true; } catch { return false; }
}

// 마이그레이션 병합 — 새 계정에 이미 생긴 값(current)과 레거시 값(legacy)을 키 성격별로 합친다.
// 원칙: 기록(배열·일별 문서)은 합집합(dedup), 설정(goals 등)은 7개월 축적된 레거시 우선.
// 모든 병합이 dedup 기반이라 재실행해도 결과 동일(멱등) — goals만 재실행 시 레거시로 회귀(모달 경고).
// 순수 함수 — migrate-merge.test.js가 멱등성·비파괴를 보호한다.
export function mergeMigrated(key, legacy, current) {
  if (current === undefined || current === null) return legacy;
  if (legacy === undefined || legacy === null) return current;
  if (key === "bodylog" && Array.isArray(legacy) && Array.isArray(current)) {
    const byDate = new Map();
    for (const e of legacy) if (e && e.date) byDate.set(e.date, e);
    for (const e of current) if (e && e.date) byDate.set(e.date, e); // 같은 날짜는 새 계정 기록 우선
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  if (key.startsWith("day:")) {
    const l = legacy || {}, c = current || {};
    const uniq = (arr) => {
      const seen = new Set(); const out = [];
      for (const m of arr) {
        const k = m && m.ts != null ? `${m.n}|${m.ts}` : JSON.stringify(m);
        if (!seen.has(k)) { seen.add(k); out.push(m); }
      }
      return out;
    };
    // 스프레드 순서: 새 계정 값(mode 스탬프 포함)이 우선, 항목 배열은 합집합
    return { ...l, ...c, meals: uniq([...(l.meals || []), ...(c.meals || [])]), exercises: uniq([...(l.exercises || []), ...(c.exercises || [])]) };
  }
  if ((key === "custom-foods" || key === "custom-exercises") && Array.isArray(legacy) && Array.isArray(current)) {
    const names = new Set(legacy.map(x => ((x && x.n) || "").trim().toLowerCase()));
    return [...legacy, ...current.filter(x => !names.has(((x && x.n) || "").trim().toLowerCase()))];
  }
  if (key === "lastBackup") return String(current) > String(legacy) ? current : legacy;
  if (key === "profile") return current; // 온보딩 입력 우선 (레거시 구조엔 profile 문서 없음)
  return legacy; // goals 등 설정류 — 레거시(모드·tdeeHistory·리마인더) 우선
}

// 마이그레이션 완료 마커 — 데이터 프리픽스(dt_{uid}_*) 밖에 둬 getLocalAll 오염 방지
export function getMigratedMark() {
  const uid = getCurrentUserId();
  if (!uid) return null;
  try { return JSON.parse(localStorage.getItem("dt_migrated_" + uid) || "null"); } catch { return null; }
}

// 새 값을 폰에 적기 **전에** 하는 표시 — 저장(set)과 "떠난 계정의 저장"(keepForAway)이 함께 쓴다
function prepareWrite(uid, key, value) {
  // 다시 켠 뒤 폰 값이 낡은 상태에서 체성분·초안을 새로 쓰면, 그 새 값은 낡은 목록 위에 쌓인 것이다
  // (서버에만 있던 날이 빠져 있음). 서버 값과 합쳐서 보낸다(재검수 3). 서버를 못 읽으면 보내지 않고 대기열에 둔다
  // — 재전송도 합쳐서 보낸다.
  // 그 뒤의 저장도 전체 조회가 화면을 서버 값으로 맞출 때까지 매번 합친다(재검수 2차 1). 식단·운동 날도 같다(2차 3).
  // 복원(통째 교체)은 합치지 않는다 — 백업에 없는 기록을 지우려는 것이다.
  // 끊긴 복원 위의 저장이면 손댄 항목을 적어 두고, 다음 세션부터 그 항목만 서버와 합쳐 보낸다(2026-12-22)
  noteRestoreEdit(uid, key, value);
  // 폰의 복원 값이 이미 낡았으면(재시작으로 메모리 값을 잃음) 통째 교체 표시는 더 의미가 없다 — 그대로 두면
  // 재전송이 그 키에 닿기 전의 새 저장이 합치지 않고 서버 기록을 지웠다(#132 재검수 3차 5)
  if (isReplace(uid, key) && isStaleOnDisk(uid, key) && overlayOf(uid, key) === undefined) clearReplaceMarks(uid, key);
  if (needsRebaseMerge(key) && isStaleOnDisk(uid, key) && overlayOf(uid, key) === undefined && !isReplace(uid, key)) markRebase(uid, key);
  if (needsRebaseMerge(key) && !isReplace(uid, key) && isFreshBeforeSync(uid)) markRebase(uid, key);
}

/* 떠난 계정의 저장(2026-12-22) — 계정이 바뀌거나 로그인이 풀린 뒤에 앞사람 화면이 늦게 저장한 값.
   서버에는 못 보낸다(지금 로그인은 다른 사람). 버리지도, 새 계정에 적지도 않고 **앞사람 저장소와 재전송 목록**에 둔다 —
   그 계정으로 다시 로그인하면 올라간다. 본인이 로그아웃해 지운 계정에는 다시 적지 않는다(#135 검수 2). */
function keepForAway(uid, key, value) {
  const cleared = _clearedUids.get(uid);
  if (cleared === "logout") return false;
  if (cleared) _clearedUids.delete(uid);
  prepareWrite(uid, key, value);
  bumpWriteSeq(uid, key);
  const ok = writeLocalMirror(uid, key, value, { quiet: true });
  if (ok) saveEdits(uid, key);
  addPending(uid, key);
  return ok;
}

function readLocalAll(uid) {
  const result = {};
  try {
    const prefix = "dt_" + uid + "_";
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const dataKey = k.slice(prefix.length);
        try { result[dataKey] = JSON.parse(localStorage.getItem(k)); } catch {}
      }
    }
  } catch {}
  // 폰에 못 적은 최신 값으로 덧씌운다(#4 — 낡은 폰 값으로 병합하지 않게)
  const pre = uid + "|";
  for (const [k, v] of _memOverlay) { if (k.startsWith(pre)) result[k.slice(pre.length)] = v; }
  return result;
}

const store = {
  enterAccount() { return enterAccount(); },
  /* 한 계정에 묶인 저장소 — 화면(MainApp)이 처음 뜬 때의 계정으로 만든다. store.set 등은 "지금" 로그인한 계정에 쓰므로,
     서버 답을 기다리는 사이 계정이 바뀌면 앞사람 화면의 저장이 새 계정에 들어갔다. 묶인 저장소는 계정이 바뀐 뒤
     저장은 앞사람 쪽에 남기고(keepForAway), 조회·지우기는 하지 않는다. */
  forUser(uid) {
    if (!uid) return store;
    const live = () => getCurrentUserId() === uid;
    const orElse = (name, away) => (...a) => (live() ? store[name](...a) : away(...a));
    return {
      ...store,
      set: orElse("set", async (k, v) => { keepForAway(uid, k, v); return false; }),
      stage: orElse("stage", (k, v) => keepForAway(uid, k, v)),
      get: orElse("get", async () => null),
      changeOnServer: orElse("changeOnServer", async () => null),
      delete: orElse("delete", async () => false),
      list: orElse("list", async () => []),
      getLocalAll: () => readLocalAll(uid),
      getAllData: orElse("getAllData", async () => ({})),
      flushPendingSync: orElse("flushPendingSync", async () => 0),
      settleRebase: orElse("settleRebase", () => {}),
      takeRestoreIncomplete: orElse("takeRestoreIncomplete", () => false),
      isFreshBeforeSync: orElse("isFreshBeforeSync", () => false),
      writtenSince: orElse("writtenSince", () => false),
      migrateFrom: orElse("migrateFrom", async () => ({ copied: 0, photos: 0, local: 0 })),
      writeSeq: (k) => currentWriteSeq(uid, k),
      isLocalStale: (k) => isLocalStale(k, uid),
      isDurable: (k) => isDurable(k, uid),
    };
  },
  // 그 키의 최신 값이 폰에 못 적히고 메모리에만 있는가(#4) — 수신함 지우기(ack)를 미룰지 판단용
  isLocalStale(key) { return isLocalStale(key); },
  isDurable(key) { return isDurable(key); },
  // 이 계정의 기록이 하나도 없는 기기에서, 이번 세션의 전체 조회가 아직 성공하지 않았는가(#135 Codex 1 재확인) —
  // 화면은 이 동안 입력을 막는다(조회 성공 뒤 화면 갱신 전 저장·목표·직접 추가 음식 저장이 서버를 덮던 경로)
  isFreshBeforeSync() { const uid = getCurrentUserId(); return !!uid && isFreshBeforeSync(uid); },
  unsentCount(uid) { return unsentCount(uid); },
  unsentSnapshot(uid) { return unsentSnapshot(uid); },
  hasNewUnsent(before, uid) { return hasNewUnsent(before, uid); },
  clearLocalUserData(uid) { return clearLocalUserData(uid); },
  // 앞 세션의 복원이 끝나지 않아 남은 부분을 보내지 않았는지 — 한 번 읽으면 지운다(화면이 "다시 복원" 안내)
  takeRestoreIncomplete() {
    const uid = getCurrentUserId();
    if (!uid) return false;
    try { const v = localStorage.getItem(restoreIncompleteKeyOf(uid)) === "1"; if (v) localStorage.removeItem(restoreIncompleteKeyOf(uid)); return v; } catch { return false; }
  },
  // 화면이 전체 조회 값을 받은 **뒤에** 부른다 — 그때부터 그 키의 저장은 평소처럼(합치지 않고) 보낸다.
  // 예전에는 전체 조회 안에서 지워, 화면 갱신 전의 저장이 서버 항목을 지웠다(#131 재검수 3차 3).
  // 서버 조회가 **성공해서** 받은 키만 푼다 — 조회가 실패해 폰 값을 대신 돌려준 때도 풀면, 온라인이 된 뒤
  // 저장이 합치지 않고 서버 기록을 지웠다(#131 재검수 4차 1).
  // 같은 키 저장 순번의 사본 — writtenSince 로 "그 뒤에 저장했는가"를 본다(#131 Codex 3)
  writeMark() { return new Map(_writeSeq); },
  writtenSince(mark, key) {
    const uid = getCurrentUserId();
    if (!uid || !mark) return false;
    return currentWriteSeq(uid, key) !== (mark.get(seqKey(uid, key)) || 0);
  },

  settleRebase(keys) {
    const uid = getCurrentUserId();
    if (!uid) return;
    // 아직 못 보낸 저장이 있는 키는 풀지 않는다 — 그 저장은 화면 갱신 전 값으로 만든 것일 수 있어, 재전송도 서버와
    // 합쳐야 한다(#131 재검수 5차 3)
    const pending = new Set(getPending(uid));
    for (const k of keys || []) if (_serverKeysSeen.has(uid + "|" + k) && !pending.has(k)) { clearRebase(uid, k); clearEdits(uid, k); }
    _serverKeysSeen.clear();
  },

  async get(key) {
    const uid = getCurrentUserId();
    if (!uid) return null;
    // 아직 서버에 못 보낸 키는 폰 값이 최신이다 — 서버 옛 값으로 폰을 덮지 않는다(재검수 6: 프로필이 옛것으로 돌아감).
    // 단 폰 값이 낡았다고 표시된 키는 예외(서버 값을 쓴다).
    if (getPending(uid).includes(key)) {
      const ov = overlayOf(uid, key);
      if (ov !== undefined) return ov;
      if (!isStaleOnDisk(uid, key)) {
        try { const raw = localStorage.getItem("dt_" + uid + "_" + key); if (raw !== null) return JSON.parse(raw); } catch { /* 아래 서버 조회로 */ }
      }
    }
    try {
      const docRef = doc(db, "users", uid, "data", key);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const v = snap.data().value;
        // localStorage 미러 갱신 — 두 번째 기기가 getAllData 전에 종료돼도
        // 오프라인 재시작 체인(예: profile → 온보딩 오판)이 끊기지 않게 (getAllData와 동일 정책)
        if (!getPending(uid).includes(key)) {
          writeLocalMirror(uid, key, v, { quiet: true });
          if (isOldRestore(uid, key)) clearRestoreLeft(uid, key); // 폰 값이 서버 값이 됐다 — 이제 "남은 복원"이 아니다
        }
        return v;
      }
      const local = isStaleOnDisk(uid, key) ? null : localStorage.getItem("dt_" + uid + "_" + key);
      if (local) {
        const parsed = JSON.parse(local);
        if (_erasing.has(uid)) return parsed;
        await setDoc(docRef, { value: parsed, updatedAt: new Date().toISOString() });
        return parsed;
      }
      return null;
    } catch (e) {
      const ov = overlayOf(uid, key);
      if (ov !== undefined) return ov; // 폰에 못 적은 최신 값(#4)
      try {
        const local = localStorage.getItem("dt_" + uid + "_" + key);
        return local ? JSON.parse(local) : null;
      } catch { return null; } // 손상된 로컬 캐시 — 시작 체인을 끊지 않는다
    }
  },

  async set(key, value) {
    const uid = getCurrentUserId();
    if (!uid || _erasing.has(uid)) return false;
    // 로컬 먼저 + 큐 선등록 (순서 중요): Firestore SDK는 순수 오프라인에서 setDoc을
    // reject가 아니라 '무한 대기'시킨다. await 뒤에 두면 오프라인 중 앱 종료 시
    // 로컬 기록·큐 등록이 모두 증발해 그 항목이 유실된다. 성공하면 바로 아래서
    // 대기분을 해소하므로 순서 변경의 부작용은 없다(같은 값 기록, last-write-wins).
    prepareWrite(uid, key, value);
    const edits = activeEdits(uid, key);
    const mergeFirst = !!edits || (needsRebaseMerge(key) && isRebase(uid, key) && !isReplace(uid, key));
    const mySeq = bumpWriteSeq(uid, key);
    if (writeLocalMirror(uid, key, value)) saveEdits(uid, key);
    addPending(uid, key);
    try {
      if (mergeFirst) {
        noteRebaseSent(uid, key, value); // 화면이 가진 항목 — 서버에서 더해 올 항목은 치지 않는다
        const snap = await withTimeout(getDoc(doc(db, "users", uid, "data", key)), 15000);
        if (edits && fromCache(snap)) throw new Error("서버가 아닌 기기 캐시의 답"); // 옛 답과 합쳐 보내지 않는다 — 대기열에 둔다
        if (snap.exists()) value = mergeWithRemote(uid, key, value, snap.data().value);
        if (!isLatestWrite(uid, key, mySeq)) return true; // 그 사이 새 쓰기가 있음 — 그쪽이 보낸다
        if (writeLocalMirror(uid, key, value, { quiet: true })) saveEdits(uid, key);
      }
      await setDoc(doc(db, "users", uid, "data", key), { value, updatedAt: new Date().toISOString() });
      // 서버 반영 확인 → 대기분 해소. 단, 그 사이 같은 키를 다시 쓴 적이 있으면 지우지 않는다
      // (코드 검수 2026-12-17 #1: 밥 저장 성공이 아직 전송 중인 국의 대기분까지 지워,
      //  국 전송이 실패하면 재전송할 길이 사라졌다). 남은 대기분은 다음 재전송 때 최신 로컬 값으로 해소된다.
      if (isLatestWrite(uid, key, mySeq)) { removePending(uid, key); clearReplace(uid, key); finishEdits(uid, key); }
      return true;
    } catch {
      return false; // 큐에 남아 다음 시작/online 이벤트에 재시도
    }
  },

  /* 폰 값이 아니라 **서버의 지금 값** 위에 고친다(늦게 온 길 채우기용, 감사 #140 F1·F2).
     읽고 쓰기를 한 묶음(트랜잭션)으로 해서, 그 사이 다른 기기가 저장하면 새 값을 다시 읽어 그 위에 고친다.
     change(서버 값) → 새 값, 고칠 것이 없으면 undefined. 여러 번 불릴 수 있으니 계산만 해야 한다.
     반환: 서버에 있는 값(폰에도 적는다). null = 모른다 — 서버를 못 읽었거나, 서버에 그 문서가 없거나, 이 기기에
     아직 못 보낸 저장·끝나지 않은 복원이 있거나, 기다리는 사이 이 기기가 같은 키를 새로 저장했다. 부른 쪽은 다음에 다시 한다.
     실패해도 재전송 목록에 올리지 않고 폰 값도 그대로 둔다. */
  async changeOnServer(key, change) {
    const uid = getCurrentUserId();
    if (!uid) return null;
    const busy = () => _erasing.has(uid) || getPending(uid).includes(key) || isRebase(uid, key) || isReplace(uid, key) || !!editsOf(uid, key) || readRestoreLeft(uid).includes(key);
    if (busy()) return null;
    const seq = currentWriteSeq(uid, key);
    try {
      const ref = doc(db, "users", uid, "data", key);
      const value = await withTimeout(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return null;
        const cur = snap.data().value, next = change(cur);
        if (next === undefined) return cur;
        tx.set(ref, { value: next, updatedAt: new Date().toISOString() });
        return next;
      }), 15000);
      if (!value || getCurrentUserId() !== uid || !isLatestWrite(uid, key, seq) || busy()) return null;
      writeLocalMirror(uid, key, value, { quiet: true });
      return value;
    } catch { return null; }
  },

  // 로컬에만 먼저 적고 재전송 목록에 올린다(서버 전송 없음, 동기). 복원처럼 여러 키를 한꺼번에
  // 바꿀 때, 중간에 앱이 닫혀도 다음 시작의 재전송이 나머지를 마저 보내게 한다(코드 검수 #7).
  // 반환: 로컬 적기 성공 여부(실패 = 폰 저장 공간 부족, 화면 알림 이벤트는 이미 보냄)
  // opts.replace: 재전송 때 서버 값과 합치지 않고 통째로 보낸다(복원, #132 검수 2)
  stage(key, value, opts = {}) {
    const uid = getCurrentUserId();
    if (!uid) return false;
    bumpWriteSeq(uid, key);
    const ok = writeLocalMirror(uid, key, value);
    addPending(uid, key);
    if (opts.replace) { clearEdits(uid, key); markRestoreLeft(uid, key); } // 새 복원이 기준 — 앞 복원 위의 손댄 표시는 끝
    if (opts.replace && MERGEABLE_KEYS.has(key)) {
      const wasReplace = isReplace(uid, key) && getPending(uid).includes(key);
      markReplace(uid, key);
      // 끝나지 않은 복원이 있으면 그때 알던 날짜에 **더한다** — 덮으면 두 번째 복원(첫 복원 뒤 화면 기준)이 첫 복원에서
      // 지운 날짜를 모르고, 그 날짜가 서버에서 되살아났다(#132 Codex 2차 1)
      if (Array.isArray(opts.known)) {
        const prev = wasReplace ? replaceKnownOf(uid, key) : null;
        setReplaceKnown(uid, key, prev ? [...new Set([...prev, ...opts.known])] : opts.known);
      } else clearReplaceKnown(uid, key);
    }
    if (opts.replace) clearRebase(uid, key); // 복원 값이 새 바탕이다
    return ok;
  },
  // 그 키의 쓰기 순번 — 복원이 "보내기 전에 누가 새로 썼는지" 보는 데 쓴다(#132 검수 1)
  writeSeq(key) {
    const uid = getCurrentUserId();
    return uid ? currentWriteSeq(uid, key) : 0;
  },

  // 오프라인 대기분 재전송 — 반드시 getAllData "이전"에 호출할 것.
  // (getAllData가 Firestore 값으로 localStorage를 덮으므로, 순서가 바뀌면 오프라인 수정이 옛값으로 회귀)
  // 전송 값은 항상 localStorage의 현재 값 = 최신 진실. 실패한 키는 큐에 남아 다음 기회에 재시도.
  async flushPendingSync() {
    const uid = getCurrentUserId();
    if (!uid) return 0;
    let synced = 0;
    try {
      for (const key of getPending(uid)) {
        if (_erasing.has(uid)) break;
        if (dropLeftoverRestore(uid, key)) continue; // 앞 세션의 끝나지 않은 복원은 자동으로 보내지 않는다(#132 Codex 최종 1·2)
        const edits = activeEdits(uid, key); // 끊긴 복원 위에 새로 적은 키 — 손댄 항목만 합쳐 보낸다
        const ov = overlayOf(uid, key); // 폰에 못 적은 최신 값이 있으면 그것이 진실(#4)
        // 앞 세션에서 폰에 못 적은 키 — 폰 값은 옛것이라 보내면 서버의 새 값을 되덮는다(재검수 2).
        // 보낼 수 있는 최신 값이 없으니 대기열만 정리하고, 전체 조회가 서버 값으로 폰을 맞춘다.
        // 단 집합 키·하루 기록은 폰 값에도 서버에 아직 없는 항목이 있다(오프라인에 적은 국 등) — 버리면 그 항목이
        // 사라졌다(#131 Codex 1). 이런 키는 서버 값과 합쳐(서버 항목은 그대로 두고 폰에만 있는 항목을 더해) 보낸다.
        // 통째 교체(복원) 표시가 있던 키는 폰 값이 복원 전 옛 값이라 합치면 복원에서 뺀 것이 되살아난다 — 예전처럼 버리고,
        // 교체 표시도 함께 지운다(남으면 며칠 뒤 평범한 저장의 재전송이 합치지 않고 다른 기기 기록을 지웠다, #132 재검수 2차 4)
        const staleDisk = ov === undefined && isStaleOnDisk(uid, key);
        if (staleDisk && !edits && (!needsRebaseMerge(key) || isReplace(uid, key))) { removePending(uid, key); clearReplace(uid, key); continue; }
        const raw = ov !== undefined ? null : localStorage.getItem("dt_" + uid + "_" + key);
        if (ov === undefined && raw === null) { removePending(uid, key); clearReplace(uid, key); clearEdits(uid, key); continue; } // 로컬 값이 사라졌으면 대기열만 정리
        const seqAtRead = currentWriteSeq(uid, key);
        try {
          let value = ov !== undefined ? ov : JSON.parse(raw);
          // 집합 성격 문서(bodylog·body-drafts)는 덮어쓰지 않고 원격과 합쳐 보낸다(감사 R-02).
          // 원격 조회가 실패하면 이번 회차를 통째로 건너뛴다 — 못 읽은 채 덮으면 유실이 그대로 난다.
          if ((edits || MERGEABLE_KEYS.has(key) || (needsRebaseMerge(key) && (staleDisk || isRebase(uid, key)))) && !isReplace(uid, key)) {
            const snap = await getDoc(doc(db, "users", uid, "data", key));
            if (edits && fromCache(snap)) continue; // 서버를 못 읽었다 — 대기열에 두고 다음 기회에
            if (snap.exists()) {
              // 낡은 폰 값의 하루 기록은 서버 쪽이 이긴다(같은 항목·칸은 서버 값) — 폰에만 있는 항목만 더한다
              value = staleDisk && !edits ? mergeStaleOverRemote(key, value, snap.data().value, MERGEABLE_KEYS.has(key) ? getTombstoneIds(uid, key) : undefined)
                : mergeWithRemote(uid, key, value, snap.data().value);
              // 원격을 읽는 동안 이 키에 새 쓰기가 있었으면 합친 값으로 로컬을 덮지 않는다(새 값 보존)
              if (isLatestWrite(uid, key, seqAtRead)) writeLocalMirror(uid, key, value, { quiet: true });
            }
          } else if (MERGEABLE_KEYS.has(key) && isReplace(uid, key) && replaceKnownOf(uid, key)) {
            // 끊긴 복원 — 통째로 보내되, 복원 뒤 다른 기기에서 새로 생긴 날짜는 남긴다(#132 Codex 2)
            const snap = await getDoc(doc(db, "users", uid, "data", key));
            if (snap.exists()) {
              value = keepNewRemote(key, value, snap.data().value, replaceKnownOf(uid, key));
              if (isLatestWrite(uid, key, seqAtRead)) writeLocalMirror(uid, key, value, { quiet: true });
            }
          }
          // 원격을 읽는 사이 같은 키에 새 저장이 있었으면 이번 회차는 보내지 않는다 — 그 새 저장이 이미
          // 최신 값을 보냈고, 여기서 옛 값을 보내면 서버를 되덮는다(교차 검수 #131 D). 대기분은 남겨 둔다.
          if (!isLatestWrite(uid, key, seqAtRead)) continue;
          await setDoc(doc(db, "users", uid, "data", key), { value, updatedAt: new Date().toISOString() });
          // 보내는 동안 같은 키에 새 쓰기가 있었으면 대기분을 남긴다 — 그 쓰기가 실패해도 다음 회차에 다시 보낸다(#1)
          if (isLatestWrite(uid, key, seqAtRead)) { removePending(uid, key); clearReplace(uid, key); finishEdits(uid, key); }
          // 화면은 아직 낡은 폰 값이다 — 화면이 서버 값을 받기 전의 저장도 서버와 합치게 표시한다(#131 Codex 2차 2)
          if (staleDisk && !edits && needsRebaseMerge(key)) markRebase(uid, key);
          synced++;
        } catch { /* 여전히 오프라인 — 큐에 남겨 다음 시작/online 이벤트에 재시도 */ }
      }
    } catch (e) { console.error("flushPendingSync error:", e); }
    return synced;
  },

  async delete(key) {
    const uid = getCurrentUserId();
    if (!uid) return false;
    // 삭제도 순번을 받는다 — 서버 삭제를 기다리는 사이 그 키에 새로 적은 값이 있으면, 늦게 끝난 삭제가
    // 그 새 값의 폰 사본을 지우지 않는다(#132 검수 5)
    const mySeq = bumpWriteSeq(uid, key);
    try {
      await deleteDoc(doc(db, "users", uid, "data", key));
      if (!isLatestWrite(uid, key, mySeq)) return true;
      // 메모리 덧씌움·대기열·낡음 표시도 함께 지운다 — 남겨 두면 재전송이 지운 날을 되살렸다(재검수 5)
      _memOverlay.delete(seqKey(uid, key));
      removePending(uid, key);
      clearStale(uid, key);
      clearRebase(uid, key);
      clearReplace(uid, key);
      clearEdits(uid, key);
      localStorage.removeItem("dt_" + uid + "_" + key);
      return true;
    } catch { return false; }
  },

  async list(prefix) {
    const uid = getCurrentUserId();
    if (!uid) return [];
    try {
      const colRef = collection(db, "users", uid, "data");
      const snap = await getDocs(colRef);
      const keys = [];
      snap.forEach(d => { if (d.id.startsWith(prefix)) keys.push(d.id); });
      return keys;
    } catch (e) {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("dt_" + uid + "_" + prefix)) {
          keys.push(k.replace("dt_" + uid + "_", ""));
        }
      }
      return keys;
    }
  },

  // localStorage에서 동기적으로 전체 데이터 읽기 (즉시 표시용)
  getLocalAll() {
    const uid = getCurrentUserId();
    if (!uid) return {};
    return readLocalAll(uid);
  },

  // Firestore에서 ONE getDocs로 전체 데이터 읽기 (백그라운드 동기화용)
  async getAllData() {
    const uid = getCurrentUserId();
    if (!uid) return {};
    // 조회하는 동안 화면이 새로 저장한 키는 폰 값이 최신이다 — 서버 값(조회 시작 무렵 것)으로 덮으면
    // 화면이 옛 값으로 돌아가고, 이어진 저장이 그 항목을 서버에서도 지웠다(#131 Codex 3)
    const mark = this.writeMark();
    const gen = _loginGen;
    try {
      const colRef = collection(db, "users", uid, "data");
      const snap = await getDocs(colRef);
      // 기다리는 사이 로그아웃·계정 바꿈이 있었으면 이 답은 버린다 — 폰에도, "불러오기 완료" 표시에도 남기지 않는다
      if (gen !== _loginGen || getCurrentUserId() !== uid) return {};
      // 오프라인이면 Firestore가 오류 대신 **기기 캐시의 답**(재로그인 직후엔 빈 목록)을 준다 — 서버 답으로 믿으면
      // 빈 기기 덮개가 풀리고, 그 뒤 저장이 서버 이력을 통째로 덮었다(#135 Codex 1 재확인 2). 캐시 답은 실패로 본다
      // (사진 목록 listProgressPhotos 와 같은 판단).
      if (snap && snap.metadata && snap.metadata.fromCache) throw new Error("getAllData: 서버가 아닌 기기 캐시의 답");
      const result = {};
      _serverKeysSeen.clear();
      _syncedUids.add(uid);
      try { localStorage.removeItem(hydrateKey(uid)); } catch { /* 다음 성공 때 */ }
      // 아직 서버에 못 보낸(재전송 대기) 키는 서버 값으로 폰을 덮지 않고 폰 값을 쓴다 —
      // 재전송은 실패하고 전체 조회만 성공하면 서버의 옛 값이 오프라인 수정을 지웠다(교차 검수 #131 H).
      for (const k of getPending(uid)) dropLeftoverRestore(uid, k); // 재전송을 건너뛰고 바로 조회한 때도(#132 Codex 최종 1·2)
      const pending = new Set(getPending(uid));
      const localNow = pending.size ? this.getLocalAll() : {};
      const leftOld = new Set(readRestoreLeft(uid));
      snap.forEach(d => {
        const val = d.data().value;
        if (val !== undefined && this.writtenSince(mark, d.id)) {
          const lv = overlayOf(uid, d.id) !== undefined ? overlayOf(uid, d.id) : (localNow[d.id] !== undefined ? localNow[d.id] : this.getLocalAll()[d.id]);
          if (lv !== undefined) { result[d.id] = lv; return; }
        }
        if (val !== undefined) {
          // 낡음 표시만 있고 이번 세션 최신 값이 없는 키 — 서버 값이 맞다(재검수 2)
          const staleOld = isStaleOnDisk(uid, d.id) && overlayOf(uid, d.id) === undefined;
          _serverKeysSeen.add(uid + "|" + d.id);
          // 남은 복원 값이 여기서 서버 값으로 바뀌지만 화면은 아직 백업 값이다 — 화면 갱신(settleRebase) 전의 저장도
          // "손댄 항목만" 합치도록 화면 값을 기억해 둔다
          const k = seqKey(uid, d.id);
          if (!_restoreThisSession.has(k) && !pending.has(d.id) && leftOld.has(d.id) && !_memEdits.has(k)) {
            _screenVal.set(k, phoneValue(uid, d.id));
            _memEdits.set(k, editsOf(uid, d.id) || {});
          }
          const edits = pending.has(d.id) ? activeEdits(uid, d.id) : undefined;
          // 낡은 폰 값은 여기서 서버 값으로 바뀌지만 화면은 아직 옛 값이다 — 화면 갱신 전의 저장도 합치도록
          // 옛 바탕 표시를 걸어 두고, 화면 갱신 뒤 settleRebase 가 함께 푼다(#131 재검수 4차 3)
          // 이번 세션 메모리 값이 있는 키(staleOld 아님)는 화면이 최신이라 걸지 않는다 — 걸면 이 기기에서 지운 항목이
          // 서버 값으로 되살아났다(#131 재검수 5차 1)
          if (staleOld && !edits && needsRebaseMerge(d.id)) markRebase(uid, d.id);
          // 재전송이 실패해 대기열에 남은 낡은 하루 기록·체성분은 폰에만 있는 항목이 있다 — 서버 값으로 덮으면
          // 그 항목(국)이 사라졌다(#131 Codex 2차 1). 서버가 이기게 합쳐 폰에 두고, 대기열은 남겨 다음 재전송이 보낸다.
          // 통째 교체(복원) 표시가 있던 키는 폰 값이 복원 전 옛 값이라 예전처럼 서버 값으로 맞춘다.
          if (staleOld && !edits && pending.has(d.id) && needsRebaseMerge(d.id) && !isReplace(uid, d.id)) {
            const disk = localNow[d.id];
            if (disk !== undefined) {
              const merged = mergeStaleOverRemote(d.id, disk, val, MERGEABLE_KEYS.has(d.id) ? getTombstoneIds(uid, d.id) : undefined);
              result[d.id] = merged;
              writeLocalMirror(uid, d.id, merged, { quiet: true });
              return;
            }
          }
          if (staleOld && !edits) { removePending(uid, d.id); clearReplace(uid, d.id); }
          if ((!staleOld || edits) && pending.has(d.id) && localNow[d.id] !== undefined) {
            // 집합 키(체성분·초안)는 폰 값만 쓰면 다른 기기에서 적은 날이 빠지고, 다음 저장 때 서버에서도
            // 사라진다(재검수 4). 재전송과 같은 규칙으로 서버 값과 합친다(지운 것은 흔적으로 제외).
            if ((edits || MERGEABLE_KEYS.has(d.id) || (needsRebaseMerge(d.id) && isRebase(uid, d.id))) && !isReplace(uid, d.id)) {
              const merged = mergeWithRemote(uid, d.id, localNow[d.id], val);
              result[d.id] = merged;
              writeLocalMirror(uid, d.id, merged, { quiet: true }); // 대기열은 남긴다 — 다음 재전송이 합친 값을 보낸다
              return;
            }
            if (MERGEABLE_KEYS.has(d.id) && isReplace(uid, d.id) && replaceKnownOf(uid, d.id)) {
              const kept = keepNewRemote(d.id, localNow[d.id], val, replaceKnownOf(uid, d.id));
              if (kept !== localNow[d.id]) writeLocalMirror(uid, d.id, kept, { quiet: true });
              result[d.id] = kept; return;
            }
            result[d.id] = localNow[d.id]; return;
          }
          if (!pending.has(d.id)) clearReplace(uid, d.id); // 보낼 것이 없는 통째 교체 표시는 남기지 않는다(#132 재검수 2차 4)
          result[d.id] = val;
          writeLocalMirror(uid, d.id, val, { quiet: true }); // localStorage 캐시도 갱신(못 적으면 메모리 덧씌움)
        }
      });
      // 서버에 문서가 없는 대기 키 — 폰 값이 유일한 사본이다. 낡음 표시가 있어도 합칠 서버 값이 없으니 하루 기록·체성분은
      // 폰 값을 화면에 넣고 대기열에 둔다(#131 Codex 최종 1: 빼면 화면에 오늘이 없어, 이어서 적은 국만 서버에 남고 밥이 사라졌다)
      for (const k of pending) {
        if (result[k] !== undefined || localNow[k] === undefined) continue;
        const staleOnly = isStaleOnDisk(uid, k) && overlayOf(uid, k) === undefined;
        if (!staleOnly || needsRebaseMerge(k)) result[k] = localNow[k];
      }
      // 서버 값이 폰과 화면의 기준이 됐다 — 앞 세션의 "남은 복원" 표시는 끝(이번 세션 복원은 그대로)
      // 아직 못 보낸 새 기록이 있는 키는 둔다 — 손댄 표시가 깨져도 다음 세션에 백업 값을 통째로 보내지 않게
      { const still = new Set(getPending(uid)); for (const k of readRestoreLeft(uid)) if (!_restoreThisSession.has(uid + "|" + k) && !still.has(k)) clearRestoreLeft(uid, k); }
      // 서버에 문서가 없는 키(초안 등)의 교체 표시도, 보낼 것이 없으면 지운다(#132 재검수 3차 6)
      { const still = new Set(getPending(uid)); for (const k of readReplace(uid)) if (!still.has(k)) clearReplace(uid, k); }
      return result;
    } catch (e) {
      console.error("getAllData error:", e);
      // Firestore 실패 시 localStorage 폴백 — 서버에서 받은 키가 없으니 옛 바탕 표시도 풀지 않는다(4차 1)
      _serverKeysSeen.clear();
      return this.getLocalAll();
    }
  },

  // 레거시(프로필 선택 시절) uid → Auth uid 데이터 마이그레이션.
  // 2026-12-30: 부르는 화면("기존 데이터 가져오기")과 규칙의 운영자 전체 읽기를 없앴다 — 새 규칙에서는 권한 거절로 끝난다.
  // Firestore 실패는 throw — 호출측(설정 모달)이 권한/네트워크 오류를 구분해 안내한다.
  //
  // ⚠️ 멱등·비파괴 원칙: 새 계정에 이미 생긴 기록(전환 당일 점심 기록, 체중 입력 등)을
  // 레거시 값으로 덮어쓰지 않는다. 키 성격별 병합 — mergeMigrated() 참조. 재실행해도
  // 결과가 같도록 병합은 전부 dedup 기반(재실행 시 goals만 레거시 우선이라 모달에서 경고).
  async migrateFrom(oldUid) {
    const newUid = getCurrentUserId();
    if (!newUid || !oldUid || newUid === oldUid) return { copied: 0, photos: 0, local: 0 };
    let copied = 0, photos = 0, local = 0;
    const seen = new Set();

    // 1) data 컬렉션 직속 문서를 "병합해서" 복사 + localStorage 캐시 갱신(재로드 시 즉시 표시)
    const [snap, newSnap] = await Promise.all([
      getDocs(collection(db, "users", oldUid, "data")),
      getDocs(collection(db, "users", newUid, "data")),
    ]);
    const currentVals = new Map();
    newSnap.forEach(d => { if (d.data().value !== undefined) currentVals.set(d.id, d.data().value); });
    // 새 uid에서 아직 서버 미반영(pending)인 키는 localStorage가 더 최신 — 그 값을 현재값으로 사용
    const newPending = new Set(getPending(newUid));
    for (const k of newPending) {
      try {
        const raw = localStorage.getItem("dt_" + newUid + "_" + k);
        if (raw !== null) currentVals.set(k, JSON.parse(raw));
      } catch { /* 무시 */ }
    }
    for (const d of snap.docs) {
      const legacyVal = d.data().value;
      const cur = currentVals.get(d.id);
      let toWrite;
      if (legacyVal === undefined) {
        if (cur !== undefined) continue; // 이상 문서 + 새 값 존재 → 건드리지 않음
        await setDoc(doc(db, "users", newUid, "data", d.id), d.data());
        seen.add(d.id); copied++;
        continue;
      }
      toWrite = cur === undefined ? legacyVal : mergeMigrated(d.id, legacyVal, cur);
      await setDoc(doc(db, "users", newUid, "data", d.id), { value: toWrite, updatedAt: new Date().toISOString() });
      seen.add(d.id);
      try { localStorage.setItem("dt_" + newUid + "_" + d.id, JSON.stringify(toWrite)); } catch { /* 용량 초과 등 무시 */ }
      copied++;
    }

    // 2) 진행 사진은 서브컬렉션(data/photos/items)이라 위 getDocs에 안 잡힘 — 별도 복사
    try {
      const psnap = await getDocs(collection(db, "users", oldUid, "data", "photos", "items"));
      for (const d of psnap.docs) {
        await setDoc(doc(db, "users", newUid, "data", "photos", "items", d.id), d.data());
        photos++;
      }
    } catch (e) { console.error("Migration photos error:", e); }

    // 3) 같은 기기의 레거시 localStorage 중 서버에 없거나(pending) 미동기화였던 값 승계.
    //    서버 사본이 있는 키는 1)에서 이미 최신을 받았으므로 건너뜀. member/createdAt/
    //    body-coaching은 JSON 데이터가 아닌 로컬 메타/캐시라 pending 대상에서 제외.
    try {
      const pending = new Set(getPending(oldUid));
      const skip = new Set(["member", "createdAt", "body-coaching"]);
      const prefix = "dt_" + oldUid + "_";
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) keys.push(k.slice(prefix.length));
      }
      for (const dataKey of keys) {
        if (skip.has(dataKey)) continue;
        if (seen.has(dataKey) && !pending.has(dataKey)) continue; // 서버 사본이 진실
        const raw = localStorage.getItem(prefix + dataKey);
        if (raw === null) continue;
        let legacyLocal;
        try { legacyLocal = JSON.parse(raw); } catch { continue; } // JSON 아닌 로컬 캐시는 제외
        // 1단계가 만든 병합 결과(또는 새 계정 값)가 있으면 그 위에 다시 병합 — 덮어쓰기 금지
        let merged = legacyLocal;
        try {
          const curRaw = localStorage.getItem("dt_" + newUid + "_" + dataKey);
          if (curRaw !== null) merged = mergeMigrated(dataKey, legacyLocal, JSON.parse(curRaw));
        } catch { /* 현재 값 파싱 실패 — 레거시 값 사용 */ }
        localStorage.setItem("dt_" + newUid + "_" + dataKey, JSON.stringify(merged));
        addPending(newUid, dataKey);
        local++;
      }
      // 계정 생성일(로컬 메타)은 원 계정 값을 승계 — 백업 리마인더 성숙 판정 유지
      const oldCreated = localStorage.getItem(prefix + "createdAt");
      if (oldCreated) localStorage.setItem("dt_" + newUid + "_createdAt", oldCreated);
      if (local) await this.flushPendingSync();
    } catch (e) { console.error("Migration local carry error:", e); }

    // 완료 마커 — 재실행 시 모달이 "goals가 레거시로 회귀할 수 있음"을 경고하는 근거
    try { localStorage.setItem("dt_migrated_" + newUid, JSON.stringify({ oldUid, at: new Date().toISOString() })); } catch { /* 무시 */ }

    return { copied, photos, local };
  }
};

export default store;
