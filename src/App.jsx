import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { keepLocalWritten } from "./resyncLocal.js";
import rootStore, { getCurrentUserId, setUserId, logout, getMembership, joinWithInvite, getMigratedMark, getSharedFoods, addSharedFood, getSharedExercises, addSharedExercise } from "./store.js";
import { copyKey, removeCopied, buildBodyEntry, rolloverDate, asManualCopy, indexOfItem } from "./recordSafety.js";
import { addTombstone, getTombstoneIds } from "./syncQueue.js";
import { watchAuth, signInWithGoogle, signOutUser, isOwnerEmail, getIdToken } from "./auth.js";
import { postAI } from "./aiApi.js";
import { mergeImports, fillRoutes, applyExerciseEdit, findWatchOverlap } from "./importMerge.js";
import { mergeBodyDrafts, draftToRecord, autoConfirmDrafts, lastMeasuredDate } from "./bodyDraft.js";
import { planAutoDelete } from "./bulkDelete.js";
import { shiftDays } from "./analysisExport.js";   // 순수 날짜 유틸 — ClaudeExport가 이미 쓰는 모듈
import { APP_NAME, DEFAULT_FOODS, DEFAULT_EX, TARGETS as DEFAULT_TARGETS } from "./data.js";
import { THEME, UI, NUM, rise, GlobalStyles } from "./theme.jsx";
import { today, nowHour, isCompletedDay, calcTargets, sortByHour, periodOf, TIME_PERIODS, groupMealsByTime, aggregateDay, exFeedback, isCalOk, adjustForDate, effectiveTdeeHistory, REST_K, restTargets, effectiveDayMode, isRestStamp, makeDayTargets, monthAvgWeights, weightForMonth } from "./utils.js";
import { planState, friendCalc, friendBmr, restoreProfile, FRIEND_ACTIVITY, FRIEND_DEFICIT, FRIEND_PROTEIN, FRIEND_FAT } from "./friendTargets.js";
import { estimateTDEE } from "./adaptiveTDEE.js";
import { pendingReminders } from "./reminders.js";
import { pushConfigured, enablePush, disablePush, syncPushState } from "./push.js";
import { createPushSyncGate } from "./pushSyncGate.js";
import { hasPushSubscription, showTestNotification } from "./pushStatus.js";
import { dropPreviousPush } from "./pushHandoff.js";
import { isExcludedDate, activeEvents, eventsForDate, typeMeta } from "./healthEvents.js";
import { buildBackup, validateBackup, summarizeBackup } from "./backup.js";
import { restoreSend } from "./restoreSend.js";
import { useLongPress } from "./hooks/useLongPress.js";
import { useOrientation } from "./hooks/useOrientation.js";
import { LongPressActionBar } from "./components/LongPressActionBar.jsx";
import { Modal } from "./components/Modal.jsx";
import { HomeTab } from "./components/HomeTab.jsx";
import { AppHeader, CalendarSheet, calDay } from "./components/CalendarSheet.jsx";
import { Icon } from "./components/ui/Icon.jsx";
import { Tile } from "./components/ui/Tile.jsx";
import { PillButton } from "./components/ui/Pill.jsx";
import { SectionHeader } from "./components/ui/SectionHeader.jsx";
import { Ring } from "./components/ui/Ring.jsx";
import { Sheet } from "./components/ui/Sheet.jsx";
import { FIELD, NUM_FIELD, IconButton, FieldLabel } from "./components/ui/Field.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { ShareSheet } from "./components/ShareSheet.jsx";
import { readNudges } from "./dayCard.js";
import { netCalStatus } from "./netCal.js";
import { NextMealTip } from "./components/NextMealTip.jsx";
import { MacroRatioBar } from "./components/MacroRatioBar.jsx";
import { IntakeRhythm } from "./components/IntakeRhythm.jsx";
import { WorkoutStamp } from "./components/WorkoutStamp.jsx";
import { ExerciseRhythm } from "./components/ExerciseRhythm.jsx";
import { CalorieBandChart } from "./components/CalorieBandChart.jsx";
import { WeekdayRadar } from "./components/WeekdayRadar.jsx";
import { DateCopySheet, recentCopyDays, copyDupCount } from "./components/DateCopySheet.jsx";
import { AdaptiveTdeeCard, isSimilarDelta } from "./components/AdaptiveTdeeCard.jsx";
import { ReminderSettings } from "./components/ReminderSettings.jsx";
import { HealthEvents } from "./components/HealthEvents.jsx";
import { AddFoodForm } from "./components/AddFoodForm.jsx";
import { AddExForm } from "./components/AddExForm.jsx";
import { EditMealForm } from "./components/EditMealForm.jsx";
import { ExerciseList } from "./components/ExerciseList.jsx";
import { ExerciseSheet } from "./components/ExerciseSheet.jsx";
import { LoginScreen } from "./components/LoginScreen.jsx";
import { InviteGate } from "./components/InviteGate.jsx";
import { ProfileSetup, FriendSetup } from "./components/ProfileSetup.jsx";
import { ConsentScreen, PrivacyText } from "./components/ConsentScreen.jsx";
import { WithdrawSheet, WithdrawScreen } from "./components/WithdrawScreen.jsx";
import { needsConsent, makeConsent } from "./consentText.js";
import { readWithdraw } from "./withdraw.js";
import { WelcomeNote, askWelcome, welcomePending, doneWelcome } from "./components/WelcomeNote.jsx";
import { BodyTab } from "./components/BodyTab.jsx";
import { StatsTab } from "./components/StatsTab.jsx";
import { ClaudeExport } from "./components/ClaudeExport.jsx";
import { aiQueryHint } from "./aiInput.js";
import { pressable } from "./components/ui/pressable.js";

// 인바디 클라우드 pull의 이번 결과 표시 — 설정 카드에서 "왜 아무 일도 안 일어났는지"를
// 사용자가 구분할 수 있게 한다(조용한 skip이 버튼 고장으로 오인된 실사용 신고 대응).
const CLOUD_STATUS_TEXT = {
  off: { t: "⚠ 클라우드 미설정 — INBODY_LOGIN_ID·PW 확인 후 재배포", c: "#e0a052" },
  authBlocked: { t: "🔒 비밀번호 오류로 잠금 — Vercel에서 비밀번호를 고치면 자동 해제", c: "#e05252" },
  throttled: { t: "⏳ 최근에 확인함 — 잠시 후 다시 시도", c: "#707070" },
  ok: { t: "✓ 방금 인바디 클라우드 확인함", c: "#5a9e6f" },
  failed: { t: "✗ 확인 실패 — 아래 오류 줄 참조", c: "#e05252" },
};

// 수신 로그 시각 — 서버는 UTC ISO로 기록하므로 브라우저 로컬(한국) 시각으로 바꿔 보여준다
const fmtLogAt = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return String(iso || "");
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};



/* ═══════════════════════════════════════════════ */
/*                    MAIN APP                     */
/* ═══════════════════════════════════════════════ */
// 앱 래퍼 (로그인 관리) — 경로 B: Firebase Auth 상태 기계.
// 로그인(Google) → 멤버십(초대 코드, 규칙이 검증) → 동의(친구만) → 프로필(온보딩) → MainApp 순으로 진행.
// 오프라인 재시작: Auth 세션은 indexedDB, 멤버십은 dt_{uid}_member, 프로필은 store.get의
// localStorage 폴백으로 각각 복원돼 네트워크 없이도 ready까지 도달한다.
function AppRoot() {
  const [phase, setPhase] = useState("checking"); // checking | signedout | invite | consent | onboarding | ready | withdraw
  const [account, setAccount] = useState(null);   // Firebase user (uid·email·displayName)
  const [profile, setProfile] = useState(null);   // users/{uid}/data/profile
  const [loginError, setLoginError] = useState(""); // 리다이렉트 폴백 복귀 실패 표면화
  // 세대 카운터 — 비동기 콜백이 진행되는 동안 계정이 또 바뀌면 이전 실행을 무효화
  // (느린 네트워크에서 A→B 연속 로그인 시 늦게 끝난 A의 판정이 B의 화면을 덮는 레이스 차단)
  const authGen = useRef(0);
  const shownUid = useRef(null); // 지금 화면의 계정 — 로그아웃을 거치지 않고 바뀌는 경우를 알아본다
  const lastUser = useRef(null);  // 마지막으로 로그인했던 계정 — 로그인이 저절로 풀려도 기억한다(앞 계정 알림 끊기)
  const entered = useRef(false);  // 앱을 켠 뒤 한 번이라도 들어온 적이 있는가

  const agreed = useRef(null);    // 방금 동의한 기록 { uid, consent } — 새 가입자는 프로필이 아직 없어 저장할 때 함께 넣는다
  const leaving = useRef(null);   // 탈퇴하는 중인 계정 — 로그인이 풀려도 탈퇴 화면을 그대로 둔다
  const [withdraw, setWithdraw] = useState(null); // { uid, resume }

  // 멤버 확정 후 공통 진입: 프로필 있으면 ready, 없으면 온보딩. 친구는 그 앞에 동의를 한 번 받는다
  const enterApp = async (gen) => {
    const prof = await rootStore.get("profile");
    if (gen !== authGen.current) return;
    // 다른 계정으로 바뀌었으면 앞사람 기록을 이 기기에서 정리한다 — 못 올린 기록이 있으면 남기고 알린다
    const moved = rootStore.enterAccount?.();
    // 앱을 껐다 켠 사이에 계정이 바뀌었다 — 앞 계정의 로그인이 없어 서버에서 지울 수 없으니 알림 주소를 없앤다
    if (moved?.switched && !entered.current) dropPreviousPush(null);
    entered.current = true;
    if (moved?.switched && moved.kept > 0) { try { window.alert(`이 기기에 앞서 쓰던 계정의 못 올린 기록이 ${moved.kept}건 있어요.\n지우지 않고 그대로 두었어요. 그 계정으로 다시 로그인하면 이어서 올라가요.`); } catch { /* 알림 창 없음 */ } }
    if (needsConsent(prof, isOwnerEmail(lastUser.current?.email)) && agreed.current?.uid !== lastUser.current?.uid) { setProfile(prof); setPhase("consent"); return; }
    openWith(prof);
  };
  const openWith = (prof) => {
    // 친구 표시(성별·시작 체중)가 깨진 프로필은 엉뚱한 목표를 내지 않고 가입 화면에서 다시 묻는다(friendTargets.js)
    const broken = planState(prof, isOwnerEmail(lastUser.current?.email)) === "broken";
    if (prof && prof.name && !broken) { setProfile(prof); setPhase("ready"); }
    else { setProfile(broken ? prof : null); setPhase("onboarding"); }
  };

  // 동의 — 이미 가입한 사람은 바로 저장하고, 새 가입자는 가입 화면이 저장할 때 함께 넣는다(handleProfileSave)
  const handleConsent = () => {
    const consent = makeConsent();
    agreed.current = { uid: account?.uid, consent };
    const known = profile && typeof profile === "object" ? { ...profile, consent } : null;
    if (known) rootStore.set("profile", known); // 오프라인이면 끝나지 않으므로 기다리지 않는다(아래 handleProfileSave 와 같음)
    openWith(known);
  };

  // 탈퇴 — 앱 화면을 먼저 내려 새 저장이 생기지 않게 한 뒤 지운다(withdraw.js)
  const openWithdraw = (uid, resume) => { leaving.current = uid; setWithdraw({ uid, resume }); setPhase("withdraw"); };
  const backFromWithdraw = () => { leaving.current = null; setPhase("ready"); }; // 아무것도 지우지 않았을 때만
  // stay: 로그아웃하되 끝 안내는 남긴다
  const leaveWithdraw = async ({ stay } = {}) => {
    if (!stay) leaving.current = null;
    try { await signOutUser(); } catch (e) { console.error("signOut error:", e); }
    if (!stay) setPhase("signedout");
  };

  useEffect(() => {
    return watchAuth(async (u) => {
      if (u && u.uid === leaving.current) return; // 탈퇴하는 중 — 같은 계정의 신호로 앱에 다시 들어가지 않는다
      const gen = ++authGen.current;
      const before = shownUid.current;
      shownUid.current = u ? u.uid : null;
      if (!u) { logout(); setAccount(null); setProfile(null); if (!leaving.current) setPhase("signedout"); return; }
      leaving.current = null;
      setUserId(u.uid);
      const prev = lastUser.current;
      lastUser.current = u;
      // 로그아웃 버튼은 알림을 스스로 끊지만(handleLogout), 다른 탭에서 바꿔 로그인하거나 로그인이 풀린 경우는 여기서 끊는다
      if (prev && prev.uid !== u.uid) dropPreviousPush(prev, () => getCurrentUserId() === prev.uid);
      setAccount(u);
      // 로그아웃 화면을 거치지 않고 다른 계정이 됐다(다른 탭에서 바꿔 로그인 등) — 앞사람 화면을 바로 내린다.
      // 예전에는 화면이 그대로 남아, 앞사람 기록이 보이고 저장하면 새 계정에 들어갔다.
      if (before && before !== u.uid) { setProfile(null); setPhase("checking"); }
      // 하다 만 탈퇴가 있으면 기록을 읽기 전에 그 화면으로 — 읽으면 폰에 남은 사본이 서버로 다시 올라간다(store.get)
      if (!isOwnerEmail(u.email) && readWithdraw(u.uid)) { openWithdraw(u.uid, true); return; }
      let member = await getMembership();
      if (gen !== authGen.current) return;
      if (!member && isOwnerEmail(u.email)) {
        // 운영자는 초대 코드 없이 통과 (규칙의 isOwner 분기). 오프라인이면 타임아웃 → 초대 화면
        const r = await joinWithInvite(null, u.email);
        if (gen !== authGen.current) return;
        if (r.ok) member = { owner: true };
      }
      if (!member) { setPhase("invite"); return; }
      await enterApp(gen);
    }, () => setLoginError("로그인에 실패했어요. 다시 시도해주세요."));
  }, []);

  const handleInvite = async (code) => {
    const gen = authGen.current;
    const r = await joinWithInvite(code, account?.email);
    if (gen !== authGen.current) return { ok: true }; // 계정이 바뀜 — 새 콜백이 처리
    if (r.ok) await enterApp(gen);
    return r;
  };

  // ⚠️ store.set을 await하지 않는다 — 오프라인에서 setDoc은 무한 대기라 화면 전이가
  // 영원히 막힌다. 로컬 기록+큐 선등록은 store.set 내부에서 동기적으로 끝나므로 안전.
  const handleProfileSave = (saved) => {
    const p = agreed.current && agreed.current.uid === account?.uid ? { ...saved, consent: agreed.current.consent } : saved;
    rootStore.set("profile", p);
    if (p.plan && !profile) askWelcome(account?.uid); // 처음 가입한 친구에게만 — 다시 물은 때는 안내를 또 띄우지 않는다
    setProfile(p);
    setPhase("ready");
  };

  // 이 기기의 푸시 구독을 해제한 뒤 로그아웃 — 공용 기기에서 이전 사용자 리마인더·성적표가
  // 계속 오는 것을 방지. 해제는 로그아웃 "이전"이어야 함(idToken·uid 필요). 실패해도 진행.
  //
  // 코드 검수 2026-12-17 #21: 로그아웃해도 이 폰에 몸 기록이 남았다. 이제
  //  ① 못 올린 기록을 한 번 더 올려 보고(최대 8초) ② 그래도 남으면 사라진다고 묻고(취소 가능)
  //  ③ 로그아웃이 끝난 뒤 이 기기의 내 기록(dt_<uid>_* 등)을 지운다. 서버 기록은 그대로다.
  // #23: 각 단계에 시간 제한 — 서비스워커가 없는 브라우저에서 버튼이 멈추지 않는다.
  // #135 교차 검수 1·4: 로그아웃을 기다리는 동안 화면을 덮어 새 기록을 못 적게 하고(기다리는 사이 적은 기록이
  // 경고 없이 지워졌다), 그래도 늘어난 대기분이 있으면 지우지 않는다. 기다리는 사이 계정이 바뀌면 멈춘다.
  const logoutBusy = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const handleLogout = async () => {
    if (logoutBusy.current) return;
    logoutBusy.current = true;
    setLoggingOut(true);
    const uid = getCurrentUserId();
    const within = (p, ms) => Promise.race([Promise.resolve().then(() => p).catch(() => {}), new Promise(r => setTimeout(r, ms))]);
    try {
      if (uid) await within(rootStore.flushPendingSync?.(), 8000);
      // 기다리는 사이 다른 계정으로 바뀌었으면 멈춘다 — 알림 해제보다 **먼저** 본다(#135 재검수 2차 16:
      // 늦게 보면 새 계정의 알림 구독을 꺼 버렸다)
      if (getCurrentUserId() !== uid) return;
      const left = uid ? (rootStore.unsentCount?.(uid) || 0) : 0;
      const seen = uid ? (rootStore.unsentSnapshot?.(uid) || {}) : {};
      if (left > 0 && !window.confirm(`아직 서버에 못 올린 기록이 ${left}건 있어요.\n지금 로그아웃하면 이 기록은 사라져요.\n\n그래도 로그아웃할까요? (취소하고 인터넷에 연결되면 다시 해 보세요)`)) return;
      if (getCurrentUserId() !== uid) return;
      await within(disablePush(uid), 6000); // 기다리는 사이 계정이 바뀌면 해제하지 않는다(#135 재검수 3차 12)
      if (getCurrentUserId() !== uid) return; // 기다리는 사이 다른 계정으로 바뀜 — 그 계정을 로그아웃시키지 않는다
      try { await signOutUser(); } // watchAuth가 signedout 전환
      catch (e) { console.error("signOut error:", e); return; } // 로그아웃 실패 — 기록은 지우지 않는다
      // 확인한 뒤에 새로 생긴 못 올린 기록(자동 수신 등)이 있으면 지우지 않고 알린다 — 사용자가 동의한 건
      // 그때 본 기록이다. 건수가 아니라 기록마다 비교한다(#135 재검수 2차 17).
      if (!uid) return;
      if (rootStore.hasNewUnsent ? rootStore.hasNewUnsent(seen, uid) : (rootStore.unsentCount?.(uid) || 0) > left) {
        try { window.alert("로그아웃하는 동안 새 기록이 생겨, 이 기기의 기록은 지우지 않았어요.\n같은 계정으로 다시 로그인하면 이어서 올라가요."); } catch { /* 알림 창 없음 */ }
        return;
      }
      rootStore.clearLocalUserData?.(uid);
    } finally { logoutBusy.current = false; setLoggingOut(false); }
  };
  const logoutCover = loggingOut && (
    // 키보드로도 뒤 화면을 못 누르게 — 덮개가 포커스를 갖고 키 입력을 막는다(#135 재검수 2차 18)
    <div role="alertdialog" aria-modal="true" aria-label="로그아웃 중" tabIndex={-1} ref={(el) => { if (el && document.activeElement !== el) el.focus(); }}
      onKeyDown={(e) => { e.preventDefault(); e.stopPropagation(); }} style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", color: THEME.text, fontSize: 14 }}>로그아웃하는 중…</div>
  );

  if (phase === "checking") return <><GlobalStyles /><div style={{ background: THEME.bg, color: THEME.sub, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>로딩 중...</div></>;
  if (phase === "signedout") return <><GlobalStyles /><LoginScreen onGoogle={signInWithGoogle} externalError={loginError} /></>;
  if (phase === "invite") return <><GlobalStyles /><InviteGate key={account?.uid} email={account?.email} onSubmit={handleInvite} onSignOut={handleLogout} />{logoutCover}</>;
  if (phase === "consent") return <><GlobalStyles /><ConsentScreen key={account?.uid} onAgree={handleConsent} onSignOut={handleLogout} />{logoutCover}</>;
  if (phase === "withdraw") return <><GlobalStyles /><WithdrawScreen key={withdraw.uid} uid={withdraw.uid} resume={withdraw.resume} onBack={backFromWithdraw} onLeave={leaveWithdraw} /></>;
  if (phase === "onboarding") return <><GlobalStyles />
    <div style={{ background: THEME.bg, minHeight: "100vh", maxWidth: 480, margin: "0 auto", padding: "26px 24px 60px" }}>
      {/* 로그인·초대 화면과 공통 모티프 (G+C 확정안) — 좌상단 브랜드 도트 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 48 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: THEME.gold }} />
        <span style={{ color: THEME.text, fontSize: 14, fontWeight: 500, letterSpacing: "-0.5px" }}>{APP_NAME}</span>
      </div>
      {isOwnerEmail(account?.email)
        ? <ProfileSetup key={account?.uid} defaultName={account?.displayName || ""} colorSeed={account?.uid || ""} onSave={handleProfileSave} />
        : <FriendSetup key={account?.uid} defaultName={account?.displayName || ""} colorSeed={account?.uid || ""} initial={profile} onSave={handleProfileSave} />}
    </div></>;

  const user = { ...profile, uid: account?.uid, email: account?.email, isOwner: isOwnerEmail(account?.email) };
  // profile은 저장된 원본(name·height·age·targetFat) — user와 달리 uid·email이 섞이지 않는다.
  // 백업 파일은 클라우드·메일로 옮겨지므로 계정 식별자가 실리면 안 된다(감사 R-07·R-43).
  return <><GlobalStyles /><MainApp key={account?.uid} user={user} profile={profile} onProfileRestore={setProfile} onLogout={handleLogout} onWithdraw={() => openWithdraw(account?.uid, false)} />{logoutCover}</>;
}

// 맨 바깥 안전망 — 탭 줄이나 계산까지 고장 나 앱이 통째로 못 뜰 때도 흰 화면 대신 안내를 보인다
export default function App() {
  return <ErrorBoundary name="앱" whole render={() => <AppRoot />} />;
}

// 메인 앱
function MainApp({ user, profile, onProfileRestore, onLogout, onWithdraw }) {
  // 이 화면의 주인 — 화면이 뜬 때의 계정에 묶는다. 계정이 바뀌면 App 이 이 화면을 새로 만든다(key).
  const [myUid] = useState(() => getCurrentUserId());
  const store = useMemo(() => (rootStore.forUser ? rootStore.forUser(myUid) : rootStore), [myUid]);
  const [tab, setTab] = useState("home");
  // 설정의 "Firestore 동기화" 줄(코드 검수 #22) — 화면이 그려질 때마다 대기열을 읽는다(작은 JSON 하나)
  const syncStatus = (() => {
    const n = store.unsentCount?.(user?.uid) || 0;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (n > 0) return { ok: false, text: offline ? `오프라인 · 올릴 기록 ${n}건 대기` : `올릴 기록 ${n}건 대기 중` };
    return offline ? { ok: false, text: "오프라인 · 대기 중인 기록 없음" } : { ok: true, text: "모두 올라감" };
  })();
  const [date, setDate] = useState(today());
  const [meals, setMeals] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [bodyLog, setBodyLog] = useState([]);
  const [bodyDrafts, setBodyDrafts] = useState({}); // 체성분 완성 대기 초안 — bodylog 밖 별도 키(body-drafts)
  const [allDays, setAllDays] = useState({});
  const [customFoods, setCustomFoods] = useState([]);
  const [customEx, setCustomEx] = useState([]);
  const [search, setSearch] = useState("");
  const [exSearch, setExSearch] = useState("");
  const [qty, setQty] = useState({});
  const [exMin, setExMin] = useState({});
  const [loaded, setLoaded] = useState(false);
  // 이 계정의 기록이 하나도 없는 기기(새 폰·로그아웃 뒤 다시 로그인)는 서버 기록이 화면에 들어올 때까지 입력을 막는다
  // (#135 Codex 1 재확인: 조회는 끝났지만 공용 목록을 기다리는 사이, 또는 목표·직접 추가 음식을 저장하면 서버 기록이
  // 덮였다). 기록이 있는 평소 기기는 그대로다.
  const [hydrating, setHydrating] = useState(() => store.isFreshBeforeSync?.() === true);
  const [hydrateFailed, setHydrateFailed] = useState(false);
  const [mealHour, setMealHour] = useState(nowHour());
  const [exHour, setExHour] = useState(nowHour());
  const [showAddFood, setShowAddFood] = useState(false);
  const [showAddEx, setShowAddEx] = useState(false);
  const [editMealIdx, setEditMealIdx] = useState(null);
  const [editEx, setEditEx] = useState(null);            // 열어 둔 운동 { date, id } — 순번이 아니라 이름표(itemId)로 기억
  const lpMeal = useLongPress(400);
  const [foodSheet, setFoodSheet] = useState(false);     // R2: 음식 넣기 시트
  const [closedSlots, setClosedSlots] = useState({});    // R2: 접은 끼니 칸(기본은 모두 펼침)
  const [exSheet, setExSheet] = useState(false);         // R3: 운동 넣기 시트
  const [showManage, setShowManage] = useState(false);
  const [manageTab, setManageTab] = useState("freq");
  const [lastBackup, setLastBackup] = useState(null);
  const [justBacked, setJustBacked] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);   // 친구: 개인정보 안내 다시 보기
  const [showWithdraw, setShowWithdraw] = useState(false); // 친구: 탈퇴 안내 창
  const [welcome, setWelcome] = useState(() => welcomePending(myUid)); // 친구 가입 직후 안내 한 번
  const [shareTab, setShareTab] = useState(null);         // 친구에게 보내기 창: null | "card" | "nudge"
  const [shareExOnly, setShareExOnly] = useState(false);  // 알림 띠로 열면 운동만 고른 채 시작
  const [showCalendar, setShowCalendar] = useState(false);
  const closeCalendar = useCallback(() => setShowCalendar(false), []);
  const [calMonth, setCalMonth] = useState(() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); });
  const [yesterdayData, setYesterdayData] = useState({ meals: [], exercises: [] });
  const [dateCopyType, setDateCopyType] = useState(null); // null | "diet" | "exercise"
  const [dateCopySrc, setDateCopySrc] = useState(null);   // 복사 소스 날짜
  const [copyUndo, setCopyUndo] = useState(null);         // { kind, date, keys, text } — 되돌리기 스낵바
  // 레거시(프로필 선택 시절) 데이터 가져오기 — 운영자 전용 (경로 B 전환 후 1회성)
  const [showMigrate, setShowMigrate] = useState(false);
  const [migrateId, setMigrateId] = useState("daniel");
  const [migrateBusy, setMigrateBusy] = useState(false);
  const [migrateMsg, setMigrateMsg] = useState(null);     // { ok, text }
  // 72·15·36 은 운영자의 목표다. 다른 계정은 스스로 정할 때까지 비워 둔다(체성분 탭이 "목표를 정해 주세요"를 보여 준다)
  const [goals, setGoals] = useState(() => (user.isOwner ? { weight: 72, fatPct: 15, muscle: 36 } : {}));
  const [sharedFoods, setSharedFoods] = useState([]);
  const [sharedExercises, setSharedExercises] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiError, setAiError] = useState("");
  // 사진 분석 상태
  const [photoMode, setPhotoMode] = useState(false); // 사진 분석 화면 표시
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoResults, setPhotoResults] = useState(null); // [{n, u, g, p, c, f, k, checked, adjG}]
  const [photoError, setPhotoError] = useState("");
  const [photoPreview, setPhotoPreview] = useState(null); // base64 미리보기
  const [aiExLoading, setAiExLoading] = useState(false);
  const [aiExResults, setAiExResults] = useState(null);
  const [aiExError, setAiExError] = useState("");

  const FOOD_DB = useMemo(() => [...DEFAULT_FOODS, ...customFoods], [customFoods]);
  const SHARED_DB = useMemo(() => sharedFoods.filter(f => !FOOD_DB.some(d => d.n === f.n)), [sharedFoods, FOOD_DB]);
  const EX_DB = useMemo(() => [...DEFAULT_EX, ...customEx], [customEx]);
  const SHARED_EX_DB = useMemo(() => sharedExercises.filter(e => !EX_DB.some(d => d.n === e.n)), [sharedExercises, EX_DB]);

  // 어제 날짜 계산
  const getYesterday = useCallback((d) => {
    const dt = new Date(d);
    dt.setDate(dt.getDate() - 1);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }, []);

  // 탭 변경 시 Long Press 선택 해제
  useEffect(() => { lpMeal.clear(); setShowHeaderMenu(false); setShowCalendar(false); }, [tab]);

  // ── 초기 로드: localStorage-first + Firestore 백그라운드 동기화 ──
  useEffect(() => {
    // Phase 1: localStorage에서 즉시 표시 (동기 — 네트워크 대기 없음)
    const local = store.getLocalAll();
    if (local["custom-foods"]) setCustomFoods(local["custom-foods"]);
    if (local["custom-exercises"]) setCustomEx(local["custom-exercises"]);
    if (local["bodylog"]) setBodyLog([...local["bodylog"]].sort((a, b) => a.date.localeCompare(b.date)));
    if (local["body-drafts"]) setBodyDrafts(local["body-drafts"]);
    if (local["lastBackup"]) setLastBackup(local["lastBackup"]);
    if (local["goals"]) setGoals(local["goals"]);
    const localDays = {};
    for (const k in local) { if (k.startsWith("day:")) localDays[k.slice(4)] = local[k]; }
    if (Object.keys(localDays).length > 0) setAllDays(localDays);
    try { const lsf = localStorage.getItem("dt_shared_foods"); if (lsf) setSharedFoods(JSON.parse(lsf)); } catch {}
    try { const lse = localStorage.getItem("dt_shared_exercises"); if (lse) setSharedExercises(JSON.parse(lse)); } catch {}
    // 계정 생성일 기록 (최초 1회)
    const uid = myUid;
    if (uid && !localStorage.getItem("dt_" + uid + "_createdAt")) {
      localStorage.setItem("dt_" + uid + "_createdAt", today());
    }
    setLoaded(true);

    // Phase 2: 오프라인 대기분을 먼저 밀어올린 뒤(순서 필수 — getAllData가 Firestore 옛값으로
    // localStorage/state를 덮기 전에 최신 로컬 값을 서버에 반영), 전체 동기화 (ONE getDocs)
    resyncAll().catch(e => { console.error("Sync error:", e); setHydrateFailed(true); });
  }, []);
  const retryHydrate = () => { setHydrateFailed(false); resyncAll().catch(e => { console.error("Sync error:", e); setHydrateFailed(true); }); };

  // 전체 재동기화 — 시작 시 + 클로드 내보내기 패널을 열 때(오래된 로컬 스냅샷으로
  // 패키지가 만들어지는 것 방지: 다른 기기 기록·미완 동기화가 빠진 채 복사되는 사고).
  // 마지막에 워치 사서함 동기화(syncImports)를 이어 실행한다 — 원격 스냅샷을 받은 "뒤"에
  // 병합해야 병합 결과가 setAllDays(remoteDays)로 되돌려지지 않는다. (정의가 목표 계산부
  // 아래라 ref로 배선 — syncImports가 monthWeight·mode를 쓰기 때문)
  const syncImportsRef = useRef(null);
  const resyncAll = useCallback(async () => {
    try { await store.flushPendingSync?.(); } catch { /* flush 실패는 동기화를 막지 않음 — 큐에 남아 재시도 */ }
    const mark = store.writeMark?.();
    const [remote, sf, se] = await Promise.all([store.getAllData(), getSharedFoods(), getSharedExercises()]);
    if (getCurrentUserId() !== myUid) return; // 기다리는 사이 계정이 바뀌었다 — 앞사람 화면은 더 하지 않는다
    // 조회하는 동안 화면이 저장한 키는 폰 값으로(공용 목록을 기다리는 사이 포함, 서버에 없던 새 날도) — #131 Codex 3
    if (mark && remote && store.writtenSince) keepLocalWritten(remote, store.getLocalAll(), (k) => store.writtenSince(mark, k));
    // 앞 세션의 복원이 끝나지 않았으면 남은 부분은 보내지 않았다 — 같은 백업을 다시 넣어 달라고 알린다(#132 Codex 최종 1·2)
    if (store.takeRestoreIncomplete?.()) { try { window.alert("지난번 백업 복원이 끝나지 않았어요.\n다른 기기에서 새로 적은 기록을 덮지 않도록 남은 부분은 보내지 않았어요.\n같은 백업 파일로 한 번 더 복원해 주세요."); } catch { /* 알림 창 없음 */ } }
    if (sf) setSharedFoods(sf);
    if (se) setSharedExercises(se);
    if (remote && Object.keys(remote).length > 0) {
      if (remote["custom-foods"]) setCustomFoods(remote["custom-foods"]);
      if (remote["custom-exercises"]) setCustomEx(remote["custom-exercises"]);
      if (remote["bodylog"]) setBodyLog([...remote["bodylog"]].sort((a, b) => a.date.localeCompare(b.date)));
      if (remote["body-drafts"]) setBodyDrafts(remote["body-drafts"]);
      if (remote["lastBackup"]) setLastBackup(remote["lastBackup"]);
      if (remote["goals"]) setGoals(remote["goals"]);
      const remoteDays = {};
      for (const k in remote) { if (k.startsWith("day:")) remoteDays[k.slice(4)] = remote[k]; }
      if (Object.keys(remoteDays).length > 0) setAllDays(remoteDays);
      // 화면에 서버 값을 넣은 뒤에야 "옛 바탕" 표시를 푼다(#131 재검수 3차 3)
      try { store.settleRebase?.(Object.keys(remote)); } catch { /* 다음 동기화에 */ }
    }
    // 빈 기기 입력 막기 — 서버 조회가 성공해 값이 화면에 들어간 뒤에 푼다. 조회가 실패했으면 "다시 시도"
    if (store.isFreshBeforeSync?.() === true) setHydrateFailed(true);
    else { setHydrating(false); setHydrateFailed(false); }
    try { await syncImportsRef.current?.(); } catch { /* 오프라인 등 — 다음 시작에 재시도 */ }
  }, []);

  // 온라인 복귀 시 오프라인 대기분 재전송 (세션 중에는 localStorage가 항상 최신이라 순서 무관)
  useEffect(() => {
    const onOnline = () => { Promise.resolve().then(() => store.flushPendingSync?.()).catch(() => {}); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // 코드 검수 #5 — 앱을 닫지 않고 밤을 넘기면 선택 날짜가 어제에 머물렀다. 화면이 다시 보일 때와
  // 1분마다 오늘을 확인해, "어제의 오늘"을 보고 있었으면 새 오늘로 옮기고 입력 시각도 지금으로 맞춘다.
  // 일부러 지난 날을 열어 둔 경우는 건드리지 않는다(rolloverDate).
  const lastTodayRef = useRef(today());
  const closeEditorsRef = useRef(null);
  useEffect(() => {
    closeEditorsRef.current = () => {
      setEditMealIdx(null); setEditEx(null);
      lpMeal.clear();
    };
  });
  const dateRef = useRef(date);
  useEffect(() => { dateRef.current = date; }, [date]);
  useEffect(() => {
    const check = () => {
      const t = today();
      const last = lastTodayRef.current;
      if (t === last) return;
      lastTodayRef.current = t;
      const prev = dateRef.current;
      const next = rolloverDate(prev, last, t);
      if (next !== prev) {
        // 열린 수정 창·길게 누르기 선택은 "어제 목록의 몇 번째"를 가리킨다 — 날짜를 넘기면 오늘 목록의
        // 같은 번째가 고쳐지거나 지워졌다(교차 검수 #131 C). 넘기기 전에 모두 닫는다.
        closeEditorsRef.current?.();
        setDate(next); setMealHour(nowHour()); setExHour(nowHour());
      }
    };
    const onVis = () => { if (document.visibilityState !== "hidden") check(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", check);
    const iv = setInterval(check, 60000);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", check); clearInterval(iv); };
  }, []);

  // 코드 검수 #4 — 폰 저장 공간이 차서 기록을 폰에 못 적으면 한 번 알린다(서버 저장은 계속 시도).
  useEffect(() => {
    let warned = false;
    const onWarn = (ev) => {
      if (!ev || !ev.detail || ev.detail.kind !== "local-full" || warned) return;
      warned = true;
      alert("폰 저장 공간이 부족해 기록을 폰에 저장하지 못했어요.\n서버 저장은 계속 시도하지만, 통신이 끊긴 상태라면 이 기록이 사라질 수 있어요.\n저장 공간을 비우거나 JSON 백업을 해 두세요.");
    };
    window.addEventListener("dt-store-warning", onWarn);
    return () => window.removeEventListener("dt-store-warning", onWarn);
  }, []);

  // 날짜 변경 시 allDays에서 해당 날 데이터 추출 (Firestore 호출 없음)
  useEffect(() => {
    if (!loaded) return;
    const d = allDays[date];
    setMeals(sortByHour(d?.meals || []));
    setExercises(sortByHour(d?.exercises || []));
    const yd = getYesterday(date);
    const y = allDays[yd];
    setYesterdayData({ meals: y?.meals || [], exercises: y?.exercises || [] });
  }, [date, loaded, allDays, getYesterday]);

  const saveDay = async (d, m, e) => {
    // 그 날의 목표 모드를 기록에 스탬프해 둔다(달력/통계가 그 날 기준으로 판정).
    // 오늘은 현재 모드로, 과거 날 보정은 기존 스탬프를 보존(없으면 cut 폴백).
    const dayMode = d === today() ? mode : allDays[d]?.mode;
    // 휴식일 도장(dayType)은 식단·운동 편집과 무관하게 보존 — rec가 통째 교체라 명시 이월 필수.
    const dayType = allDays[d]?.dayType;
    const rec = { meals: m, exercises: e, ...(dayMode ? { mode: dayMode } : {}), ...(dayType ? { dayType } : {}) };
    setAllDays(prev => ({ ...prev, [d]: rec }));
    await store.set(`day:${d}`, rec);
  };

  // 휴식일 도장 설정/해제 — 기록 유무와 무관하게 그 날 레코드에 dayType만 스탬프.
  //  t: "rest"(휴식일) | "train"(예약값 — 판정은 도장 없음과 동일) | null(도장 제거)
  const setDayType = async (d, t) => {
    const cur = allDays[d] || {};
    const dayMode = d === today() ? mode : cur.mode;
    const rec = { meals: cur.meals || [], exercises: cur.exercises || [], ...(dayMode ? { mode: dayMode } : {}), ...(t ? { dayType: t } : {}) };
    setAllDays(prev => ({ ...prev, [d]: rec }));
    await store.set(`day:${d}`, rec);
  };

  const addMeal = (food, q) => {
    const serving = parseFloat(q) || 1;
    const hour = parseInt(mealHour) || nowHour();
    const entry = { ...food, serving, ts: Date.now(), hour };
    const nm = sortByHour([...meals, entry]);
    setMeals(nm); saveDay(date, nm, exercises);
    setSearch(""); setQty({});
  };
  const removeMeal = (idx) => { const nm = meals.filter((_, i) => i !== idx); setMeals(nm); saveDay(date, nm, exercises); };
  const editMeal = (idx, updated) => {
    const nm = sortByHour(meals.map((m, i) => i === idx ? { ...m, ...updated } : m));
    setMeals(nm); saveDay(date, nm, exercises); setEditMealIdx(null);
  };

  const addExercise = (ex, min) => {
    const duration = parseInt(min) || 30;
    const kcal = Math.round((ex.m * TARGETS.weight * duration) / 60);
    const hour = parseInt(exHour) || nowHour();
    // 워치가 이미 올린 운동을 손으로 또 넣으면 소모가 두 번 계산되고, 그 값은 잔여 칼로리와
    // 적응형 TDEE 역산까지 흘러간다(감사 R-18). 다만 **막지는 않는다** — 진짜로 두 번 운동한
    // 날이 있으므로 차단하면 정상 기록을 막게 된다. 판단 근거만 주고 선택은 사용자가 한다.
    const dup = findWatchOverlap(exercises, { ...ex, hour }, hour);
    if (dup && !confirm(`⌚ 같은 시간대에 자동 수신된 운동이 이미 있어요.\n\n  ${String(dup.hour).padStart(2, "0")}시 ${dup.n} ${dup.duration}분 ${Math.round(dup.kcal)}kcal\n\n그래도 추가하면 소모 칼로리가 두 번 계산됩니다.\n(정말 두 번 운동했다면 그대로 추가하세요)`)) return;
    const entry = { ...ex, duration, kcal, ts: Date.now(), hour };
    const ne = sortByHour([...exercises, entry]);
    setExercises(ne); saveDay(date, meals, ne);
    setExSearch(""); setExMin({});
  };
  const removeExercise = (idx) => { const ne = exercises.filter((_, i) => i !== idx); setExercises(ne); saveDay(date, meals, ne); };
  const editExercise = (idx, updated) => {
    // 워치 실측 항목은 kcal을 MET 근사로 덮지 않는다(감사 R-42) — applyExerciseEdit 참조
    const ne = sortByHour(exercises.map((e, i) => i === idx ? applyExerciseEdit(e, updated, TARGETS.weight) : e));
    setExercises(ne); saveDay(date, meals, ne); setEditEx(null);
  };
  // 창에서 보는 운동의 지금 자리. 날짜가 바뀌었거나 그 운동이 사라졌으면 -1(창이 닫힘)
  const editExIdx = editEx && editEx.date === date ? indexOfItem(exercises, editEx.id) : -1;

  const addBody = async (w, muscle, fatPct, score) => {
    // 같은 날 기록이 있으면 빈 칸은 그 값을 유지한다(코드 검수 #3 — 체중만 다시 적으면 골격근·체지방이 0 이 되던 것)
    const entry = buildBodyEntry(date, bodyLog.find(b => b.date === date), w, muscle, fatPct, score);
    const nl = [...bodyLog.filter(b => b.date !== date), entry].sort((a, b) => a.date.localeCompare(b.date));
    setBodyLog(nl); await store.set("bodylog", nl);
  };

  const editBody = async (idx, updated) => {
    // 사용자가 직접 편집하면 자동 갱신 대상에서 뺀다(auto·sampleTs 제거) — 손댄 값을 이후
    // 클라우드 자동 측정이 덮지 않게(잠금). 자동 확정분만 갱신 대상이다
    // (2026-12-08~ 날짜는 "더 이른 측정이면 갱신", 그 전 날짜는 "더 최신이면 갱신" — bodyDraft.js).
    const nl = bodyLog.map((b, i) => {
      if (i !== idx) return b;
      const m = { ...b, ...updated }; delete m.auto; delete m.sampleTs; return m;
    }).sort((a, b) => a.date.localeCompare(b.date));
    setBodyLog(nl); await store.set("bodylog", nl);
  };

  const deleteBody = async (idx) => {
    // 삭제 흔적을 남긴다 — 오프라인 대기분을 나중에 재전송할 때 원격과 합치는데(감사 R-02),
    // 흔적이 없으면 "다른 기기엔 아직 남아 있는 그 기록"이 되살아난다.
    const removed = bodyLog[idx];
    if (removed && removed.date) addTombstone(myUid, "bodylog", removed.date);
    const nl = bodyLog.filter((_, i) => i !== idx);
    setBodyLog(nl); await store.set("bodylog", nl);
  };

  // 완성 대기 초안 확정 — 골격근(+점수) 입력 시 정식 bodylog 레코드로 승격 + 초안 제거.
  // 날짜는 명시 인자(선택 날짜 클로저 아님 — 자정 넘김·과거 초안에도 초안 날짜로 기록).
  // muscle 없으면 draftToRecord가 null — muscle:0이 bodylog에 들어가는 경로를 계약으로 차단.
  // 기준은 localStorage 미러 — 다른 기기의 확정을 낡은 state로 되덮는 사고 방지.
  const confirmBodyDraft = async (d, muscle, score) => {
    const local = store.getLocalAll();
    const drafts = local["body-drafts"] || bodyDrafts;
    const entry = draftToRecord(d, drafts[d], muscle, score);
    if (!entry) return;
    const base = Array.isArray(local["bodylog"]) ? local["bodylog"] : bodyLog;
    const nl = [...base.filter(b => b.date !== d), entry].sort((a, b) => a.date.localeCompare(b.date));
    setBodyLog(nl); await store.set("bodylog", nl);
    // 확정본이 폰에도 서버에도 남지 않았으면 초안을 지우지 않는다 — 지우면 다시 켰을 때 둘 다 없었다(#131 Codex 2)
    if (store.isDurable?.("bodylog") === false) return;
    const nd = { ...drafts }; delete nd[d];
    setBodyDrafts(nd); await store.set("body-drafts", nd);
  };

  // 초안 폐기 — 확정하지 않고 버린다(잘못 도착한 측정·옷 입고 잰 값 등). bodylog는 건드리지
  // 않으므로 골격근 0 오염 경로가 아니다. 사서함 항목은 병합 시점에 이미 ack되었고 접수 도장
  // (import:body-seen, TTL 없음)이 영구라 같은 측정이 되돌아오지 않는다 — 그날 다시 재면
  // 새 sampleTs라 새 초안으로 도착한다. 기준은 confirmBodyDraft와 동일하게 localStorage 미러.
  const discardBodyDraft = async (d) => {
    const local = store.getLocalAll();
    const drafts = local["body-drafts"] || bodyDrafts;
    if (!drafts || !(d in drafts)) return;
    // 명시적 폐기 — 흔적을 남긴다. 재전송 병합(R-02)과 사서함 재착지(R-27) 양쪽에서 쓰인다.
    // 날짜가 아니라 **측정 단위**(date|sampleTs)로 기억한다 — 같은 날 다시 재면 새 측정이므로
    // 정상적으로 들어와야 한다.
    const discardTs = drafts[d] && drafts[d].sampleTs;
    addTombstone(myUid, "body-drafts", `${d}|${discardTs}`);
    const nd = { ...drafts }; delete nd[d];
    setBodyDrafts(nd); await store.set("body-drafts", nd);
  };

  const saveCustomFood = async (food) => {
    const nf = [...customFoods, { ...food, custom: true }];
    setCustomFoods(nf); await store.set("custom-foods", nf); setShowAddFood(false);
    // 공용 DB 쓰기는 운영자만 (경로 B: 읽기 전용 공유 — 규칙도 차단하지만 헛요청·콘솔 오류 방지)
    if (user.isOwner) {
      const updated = await addSharedFood({ ...food, source: "manual", addedBy: user.name });
      if (updated) setSharedFoods(updated);
    }
  };
  const deleteCustomFood = async (idx) => {
    const nf = customFoods.filter((_, i) => i !== idx);
    setCustomFoods(nf); await store.set("custom-foods", nf);
  };
  const saveCustomEx = async (ex) => {
    const ne = [...customEx, { ...ex, custom: true }];
    setCustomEx(ne); await store.set("custom-exercises", ne); setShowAddEx(false);
  };
  const deleteCustomEx = async (idx) => {
    const ne = customEx.filter((_, i) => i !== idx);
    setCustomEx(ne); await store.set("custom-exercises", ne);
  };

  const saveGoals = async (newGoals) => {
    setGoals(newGoals);
    await store.set("goals", newGoals);
  };

  // 레거시 uid → 현재 Auth uid 데이터 복사. 완료 후 새로고침으로 전체 재동기화.
  const runMigrate = async () => {
    const oldUid = migrateId.trim();
    if (!oldUid || migrateBusy) return;
    setMigrateBusy(true); setMigrateMsg(null);
    try {
      const r = await store.migrateFrom(oldUid);
      if (!r.copied && !r.photos && !r.local) {
        setMigrateMsg({ ok: false, text: `"${oldUid}"에서 가져올 데이터가 없어요. ID를 확인해주세요.` });
      } else {
        setMigrateMsg({ ok: true, text: `완료 — 문서 ${r.copied}개${r.photos ? `, 사진 ${r.photos}장` : ""}${r.local ? `, 미동기화 ${r.local}건 승계` : ""}. 새로고침합니다...` });
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (e) {
      setMigrateMsg({ ok: false, text: e?.code === "permission-denied" ? "권한이 없어요 — firestore.rules의 운영자 이메일을 확인하세요." : `가져오기 실패: ${e?.message || "오류"}` });
    }
    setMigrateBusy(false);
  };

  // 어제 기록 복사 (개별) — 식단/운동만 추가, 시간은 현재 선택 시간 사용
  const copyMealFromYesterday = (meal) => {
    const entry = { ...meal, ts: Date.now(), hour: parseInt(mealHour) || nowHour() };
    const nm = sortByHour([...meals, entry]);
    setMeals(nm); saveDay(date, nm, exercises);
  };

  const copyExFromYesterday = (ex) => {
    const entry = { ...asManualCopy(ex), ts: Date.now(), hour: parseInt(exHour) || nowHour() };
    const ne = sortByHour([...exercises, entry]);
    setExercises(ne); saveDay(date, meals, ne);
  };

  // 어제 전체 복사 — 각 항목의 어제 원래 시간 유지
  const copyAllMealsFromYesterday = () => {
    const fallback = parseInt(mealHour) || nowHour();
    // 한꺼번에 넣는 항목은 시각(ts)을 1씩 다르게 — 같은 이름·같은 시각이면 동기화 합치기가 한 항목으로 본다(#131 재검수 4차 2)
    const newMeals = yesterdayData.meals.map((m, i) => ({ ...m, ts: Date.now() + i, hour: m.hour ?? fallback }));
    const nm = sortByHour([...meals, ...newMeals]);
    setMeals(nm); saveDay(date, nm, exercises);
  };

  const copyAllExFromYesterday = () => {
    const fallback = parseInt(exHour) || nowHour();
    const newEx = yesterdayData.exercises.map((e, i) => ({ ...asManualCopy(e), ts: Date.now() + i, hour: e.hour ?? fallback }));
    const ne = sortByHour([...exercises, ...newEx]);
    setExercises(ne); saveDay(date, meals, ne);
  };

  // ── 날짜별 복사 (컨셉 3 끼니 시트 + 컨셉 4 되돌리기 스낵바) ──
  // 시간 규칙은 기존 계승: 개별=현재 선택 시간(preserveTime=false) / 묶음·전체=원본 시간(true)
  const copyToastText = (items, dup) => items.length === 1
    ? `${items[0].n} 추가됨${dup > 0 ? " · 중복" : ""}`
    : `${items.length}건 복사${dup > 0 ? ` (${dup}건 중복)` : ""}`;
  const openDateCopy = (type) => {
    const days = recentCopyDays(allDays, type, today());
    setDateCopySrc(days[0] ? days[0].ds : getYesterday(date));
    setDateCopyType(type);
  };
  const addMealsBatch = (items, preserveTime) => {
    const fallback = parseInt(mealHour) || nowHour();
    const add = items.map(({ _idx, ...m }, i) => ({ ...m, ts: Date.now() + i, hour: preserveTime ? (m.hour ?? fallback) : fallback }));
    const dup = copyDupCount(meals, items, "diet");
    const nm = sortByHour([...meals, ...add]);
    setMeals(nm); saveDay(date, nm, exercises);
    setCopyUndo({ kind: "diet", date, keys: add.map(copyKey), text: copyToastText(items, dup) });
  };
  const addExBatch = (items, preserveTime) => {
    const fallback = parseInt(exHour) || nowHour();
    const add = items.map(({ _idx, ...e }, i) => ({ ...asManualCopy(e), ts: Date.now() + i, hour: preserveTime ? (e.hour ?? fallback) : fallback }));
    const dup = copyDupCount(exercises, items, "exercise");
    const ne = sortByHour([...exercises, ...add]);
    setExercises(ne); saveDay(date, meals, ne);
    setCopyUndo({ kind: "exercise", date, keys: add.map(copyKey), text: copyToastText(items, dup) });
  };
  const copyDateItem = (it) => (dateCopyType === "diet" ? addMealsBatch([it], false) : addExBatch([it], false));
  const copyDateGroup = (its) => (dateCopyType === "diet" ? addMealsBatch(its, true) : addExBatch(its, true));
  const undoCopy = () => {
    if (!copyUndo) return;
    // 코드 검수 #2 — 복사한 **그 날짜**에서 복사로 넣은 항목만 뺀다. 지금 보는 날짜가 달라도
    // 그 날을 덮지 않는다. 보고 있는 날이면 화면 목록(meals·exercises)이 가장 최신이다.
    const d = copyUndo.date || date;
    const onScreen = d === date;
    const cur = allDays[d] || {};
    const dm = onScreen ? meals : (cur.meals || []);
    const de = onScreen ? exercises : (cur.exercises || []);
    if (copyUndo.kind === "diet") {
      const nm = removeCopied(dm, copyUndo.keys);
      if (onScreen) setMeals(nm);
      saveDay(d, nm, de);
    } else {
      const ne = removeCopied(de, copyUndo.keys);
      if (onScreen) setExercises(ne);
      saveDay(d, dm, ne);
    }
    setCopyUndo(null);
  };
  // 되돌리기 스낵바 6초 후 자동 사라짐
  useEffect(() => {
    if (!copyUndo) return;
    const t = setTimeout(() => setCopyUndo(null), 6000);
    return () => clearTimeout(t);
  }, [copyUndo]);
  // 날짜복사 진입버튼 노출 여부 — allDays 불변 시 매 렌더 전체 순회 방지
  const hasDietCopySrc = useMemo(() => recentCopyDays(allDays, "diet", today()).length > 0, [allDays]);
  const hasExCopySrc = useMemo(() => recentCopyDays(allDays, "exercise", today()).length > 0, [allDays]);

  // CSV 내보내기(열람용 — 백업 날짜는 기록하지 않음, 코드 검수 #9)
  const doBackup = async () => {
    // CSV 생성
    const rows = [];
    rows.push(["=== 일별 요약 ==="]); rows.push(["날짜","P(g)","C(g)","F(g)","K(kcal)","운동(kcal)","Net(kcal)","휴식일"]);
    Object.entries(allDays).sort().forEach(([d, data]) => { const a = aggregateDay(data); rows.push([d, Math.round(a.p), Math.round(a.c), Math.round(a.f), Math.round(a.k), Math.round(a.ex), Math.round(a.net), isRestStamp(data) ? "rest" : ""]); });
    rows.push([]); rows.push(["=== 식단 상세 ==="]); rows.push(["날짜","시간","음식","수량","P(g)","C(g)","F(g)","K(kcal)"]);
    Object.entries(allDays).sort().forEach(([d, data]) => (data.meals || []).forEach(m => rows.push([d, `${String(m.hour||0).padStart(2,"0")}:00`, m.n, m.serving, (m.p*m.serving).toFixed(1), (m.c*m.serving).toFixed(1), (m.f*m.serving).toFixed(1), Math.round(m.k*m.serving)])));
    // 출처(source·device)와 체성분 점수를 함께 싣는다 — 표 형태 산출물은 이것 하나뿐인데
    // 자동 수신분과 손입력을 구분할 근거가 전혀 없었다(감사 R-48). 분석 계약(analysisExport)은
    // 이미 [자동확정]/[자동수신]을 표기한다 — CSV만 뒤처져 있었다.
    rows.push([]); rows.push(["=== 운동 상세 ==="]); rows.push(["날짜","시간","운동","시간(분)","소모(kcal)","MET","출처","기기"]);
    Object.entries(allDays).sort().forEach(([d, data]) => (data.exercises || []).forEach(e => rows.push([d, `${String(e.hour||0).padStart(2,"0")}:00`, e.n, e.duration, e.kcal, e.m, e.source === "watch" ? "워치" : "손입력", e.device || ""])));
    rows.push([]); rows.push(["=== 체성분 ==="]); rows.push(["날짜","체중(kg)","골격근량(kg)","체지방률(%)","점수","출처"]);
    bodyLog.forEach(b => rows.push([b.date, b.weight, b.muscle, b.fatPct, b.score ?? "", b.auto ? "자동확정" : b.source === "import" ? "자동수신" : "손입력"]));
    const csv = "\uFEFF" + rows.map(r => r.map(v => { const s = String(v ?? ""); return s.includes(",") || s.includes('"') ? `"${s.replace(/"/g,'""')}"` : s; }).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `bodyplan_${today()}.csv`; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);

    // 코드 검수 #9 — CSV 는 열람용이라 복원할 수 없다. 예전에는 CSV 만 내려받아도 "백업함"으로 쳐서
    // 15일 백업 알림이 미뤄졌다(복원되는 JSON 은 오래된 채). 이제 백업 날짜는 JSON 백업만 기록한다.
  };

  // 파일 다운로드 공통
  const downloadFile = (content, name, type) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  // JSON 전체 백업 — 복원 가능한 유일한 형태 (CSV는 열람용)
  const exportJson = async () => {
    const backup = buildBackup({ allDays, bodyLog, goals, customFoods, customExercises: customEx, bodyDrafts, profile }, new Date().toISOString());
    downloadFile(JSON.stringify(backup, null, 2), `bodyplan_backup_${today()}.json`, "application/json");
    const now = today();
    setLastBackup(now); setJustBacked(true);
    await store.set("lastBackup", now);
    setTimeout(() => setJustBacked(false), 5000);
  };

  // JSON 복원 — 검증 → 확인 → 현재 데이터 안전본 자동 저장 → 전체 교체(상태+store)
  const importJsonFile = async (file) => {
    // 오프라인 가드 — Firestore setDoc은 오프라인에서 무한 대기라(store.js 주석) 복원
    // 루프가 중간에 멈춰 localStorage가 부분 갱신될 수 있다. 복원은 온라인 전용.
    if (typeof navigator !== "undefined" && navigator.onLine === false) { alert("복원은 온라인 상태에서만 가능해요."); return; }
    let obj;
    try { obj = JSON.parse(await file.text()); }
    catch { alert("복원 실패: JSON 파일을 읽을 수 없어요"); return; }
    if (getCurrentUserId() !== myUid) return; // 파일을 읽는 사이 계정이 바뀌었다
    const v = validateBackup(obj);
    if (!v.ok) { alert(`복원할 수 없어요: ${v.error}`); return; }
    const s = summarizeBackup(obj);
    const ok = confirm(
      `이 백업으로 전체 복원할까요?\n\n` +
      `백업 내용: ${s.days}일 (${s.firstDay || "-"} ~ ${s.lastDay || "-"}) · 체성분 ${s.bodyLog}건\n` +
      `백업 생성일: ${s.exportedAt ? s.exportedAt.slice(0, 10) : "알 수 없음"}\n\n` +
      `현재 기록(${Object.keys(allDays).length}일 · 체성분 ${bodyLog.length}건)을 위 내용으로 덮어씁니다.\n` +
      `복원 직전, 현재 데이터가 안전본(JSON)으로 자동 다운로드됩니다.`
    );
    if (!ok) return;
    // 1) 현재 상태 안전본 — 실수로 옛 백업을 넣어도 되돌릴 길을 남긴다.
    // 지울 날은 화면과 폰을 모두 보고 정하므로, 안전본도 폰에만 있는 날을 담는다(#132 Codex 1 — 워치 운동이
    // 들어오는 중에 복원하면 폰에만 있던 날이 안전본 없이 지워졌다).
    const localNow = store.getLocalAll?.() || {};
    const localDayObjs = {};
    for (const k of Object.keys(localNow)) if (k.startsWith("day:") && localNow[k] && typeof localNow[k] === "object") localDayObjs[k.slice(4)] = localNow[k];
    // 같은 날은 폰 값(저장할 때 먼저 적히는 최신 값)을 쓴다 — 워치 운동이 들어오는 중이면 화면 값에 그 운동이 빠졌다(#132 Codex 2차 2)
    const safetyDays = { ...allDays, ...localDayObjs };
    const safety = buildBackup({ allDays: safetyDays, bodyLog, goals, customFoods, customExercises: customEx, bodyDrafts, profile }, new Date().toISOString());
    downloadFile(JSON.stringify(safety), `bodyplan_safety_${today()}.json`, "application/json");
    // 2) 적용 — 상태 즉시 교체 후 store 반영(로컬 우선이라 즉시 안전)
    const d = obj.data;
    const newDays = d.days || {};
    const sortedLog = [...d.bodylog].sort((a, b) => a.date.localeCompare(b.date));
    // 지울 날 = 백업에 없는 날. 화면 상태뿐 아니라 폰에 실제로 남은 날도 본다 — 앞 복원에서 지우기가 실패한
    // 날은 화면 목록에서는 이미 빠져 있어, 같은 백업을 다시 넣으면 0건으로 세고 "완료"라고 했다(#132 검수 3)
    const localDays = Object.keys(localNow).filter((k) => k.startsWith("day:")).map((k) => k.slice(4));
    const staleDays = [...new Set([...Object.keys(allDays), ...localDays])].filter((k) => !newDays[k]);
    setAllDays(newDays);
    setBodyLog(sortedLog);
    setBodyDrafts(d.bodyDrafts || {});
    // 백업에는 공유 링크가 담기지 않는다(감사 R-07 — 토큰 유출 방지). 그래서 복원이
    // 지금 살아 있는 링크를 지우지 않도록 현재 값을 그대로 이월한다.
    const restoredGoals = { ...(d.goals || {}), ...(goals.shareLink ? { shareLink: goals.shareLink } : {}) };
    setGoals(restoredGoals);
    setCustomFoods(d.customFoods || []);
    setCustomEx(d.customExercises || []);
    // 코드 검수 #7 — 예전에는 store.set 실패(false)를 보지 않아 일부가 서버에 못 가도 "복원 완료"가 떴고,
    // 하나씩 차례로 보내다 앱이 닫히면 앞쪽만 바뀐 채 남았다. 이제는
    //  ① 바꿀 값을 모두 폰에 먼저 적고 재전송 목록에 올린다(닫혀도 다음 시작에 마저 보냄)
    //  ② 서버로 보내며 실패·시간 초과(20초)를 센다  ③ 결과를 있는 그대로 알린다.
    const newProfile = d.profile && typeof d.profile === "object" ? restoreProfile(profile, d.profile, user.isOwner) : null;
    const writes = [
      ...Object.entries(newDays).map(([k, rec]) => [`day:${k}`, rec]),
      ["bodylog", sortedLog],
      ["body-drafts", d.bodyDrafts || {}],
      ["goals", restoredGoals],
      ["custom-foods", d.customFoods || []],
      ["custom-exercises", d.customExercises || []],
      ...(newProfile ? [["profile", newProfile]] : []),
    ];
    if (newProfile) onProfileRestore(newProfile);
    let localFail = 0;
    // 체성분·초안은 "통째 교체"로 표시한다 — 중간에 끊겨 재전송될 때 서버 값과 합치면 백업에 없어 지워야 할
    // 기록이 되살아났다(#132 검수 2)
    // 복원할 때 알던 날짜(화면·폰·백업) — 복원이 끊긴 뒤 다른 기기에서 새로 잰 날짜는 재전송이 지우지 않는다(#132 Codex 2)
    const datesOf = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r.date === "string").map((r) => r.date) : (v && typeof v === "object" ? Object.keys(v) : []));
    const knownOf = {
      bodylog: [...new Set([...datesOf(bodyLog), ...datesOf(localNow.bodylog), ...datesOf(sortedLog)])],
      "body-drafts": [...new Set([...datesOf(bodyDrafts), ...datesOf(localNow["body-drafts"]), ...datesOf(d.bodyDrafts || {})])],
    };
    for (const [k, v] of writes) { if (store.stage && store.stage(k, v, { replace: true, known: knownOf[k] }) === false) localFail++; }
    // 복원 시작 시점의 쓰기 순번 — 보내기 전에 사용자가 새로 적은 키는 백업 값으로 덮지 않는다(#132 검수 1)
    const seqOf = (k) => (typeof store.writeSeq === "function" ? store.writeSeq(k) : undefined);
    const sendWrites = writes.map(([k, v]) => [k, v, seqOf(k)]);
    const sendStale = staleDays.map((d) => [d, seqOf(`day:${d}`)]);
    setCopyUndo(null); // 복원 뒤의 "되돌리기"는 복원 값을 옛 복사 전 값으로 덮는다 — 덮는 화면 위로도 뜨므로 닫는다(#132 재검수 2차 7)
    setRestoring({ done: 0, total: sendWrites.length + sendStale.length });
    let r;
    try {
      r = await restoreSend(store, sendWrites, sendStale, { onProgress: (done, total) => setRestoring({ done, total }) });
    } finally { setRestoring(null); }
    if (!r.setFail && !r.delFail && !localFail && !r.unsent) {
      alert(`복원 완료 — ${s.days}일 · 체성분 ${s.bodyLog}건` + (r.skipped ? `\n(복원 중에 새로 적은 ${r.skipped}건은 그대로 두었어요)` : ""));
    } else {
      const parts = [];
      if (r.setFail) parts.push(`서버 저장 ${r.setFail}건`);
      if (r.delFail) parts.push(`백업에 없는 날 지우기 ${r.delFail}건`);
      if (r.unsent) parts.push(`통신이 끊겨 못 보낸 ${r.unsent}건`);
      if (localFail) parts.push(`폰 저장 ${localFail}건`);
      alert(
        `복원이 다 끝나지 않았어요 — ${parts.join(" · ")} 실패.\n\n` +
        // 폰에도 못 적었으면 "자동으로 다시 보낸다"는 거짓이다(#132 검수 4)
        (localFail
          ? ((r.setFail || r.unsent)
            ? "폰 저장 공간이 부족해 일부는 지금 앱 안에만 있어요. 앱을 닫으면 사라져요 — 공간을 비우고 같은 백업으로 다시 복원해 주세요.\n"
            // 서버에는 다 보냈다 — 폰에만 못 적은 것(#132 Codex 6)
            : "서버에는 모두 저장됐어요. 폰 저장 공간이 부족해 폰에는 일부를 못 적었어요 — 앱을 다시 열면 서버에서 받아 옵니다.\n")
          : ((r.setFail || r.unsent) ? "서버에 못 보낸 기록은 폰에 적혀 있고, 온라인에서 앱을 다시 열면 자동으로 다시 보냅니다. 다시 연 뒤에도 복원 전 기록이 보이면 같은 백업으로 한 번 더 복원해 주세요.\n" : "")) +
        (r.delFail ? "지우지 못한 날은 다음에 앱을 열 때 다시 보일 수 있어요 — 같은 백업으로 한 번 더 복원해 주세요.\n" : "") +
        "직전 상태는 방금 내려받은 안전본(JSON)에 있어요."
      );
    }
  };
  // 복원 진행 표시 — 보내는 동안 화면을 덮어 입력을 막는다(#132 검수 1·6)
  const [restoring, setRestoring] = useState(null); // null | { done, total }

  // ── 자동 유입분 기간 일괄 삭제 (감사 R-19) ──────────────────────────
  // 단축어 오설정·계정 혼선으로 몇 주치가 잘못 들어오면, 되돌릴 방법이 "1건씩" 아니면
  // "백업 복원"뿐이었다. 둘 다 현실적이지 않다.
  // 파괴적 동작이므로 순서를 지킨다: ① 무엇이 지워지는지 먼저 계산해 보여주고
  // ② 안전본을 자동으로 내려받은 뒤 ③ 확인을 받고 지운다. 삭제 흔적(tombstone)도 남겨
  // 오프라인 대기분 재전송이나 사서함 재착지로 되살아나지 않게 한다(R-02·R-27).
  const [bulkRange, setBulkRange] = useState(null);   // null=닫힘 | {start, end}
  const bulkPlan = useMemo(
    () => (bulkRange ? planAutoDelete({ allDays, bodyLog, bodyDrafts, start: bulkRange.start, end: bulkRange.end }) : null),
    [bulkRange, allDays, bodyLog, bodyDrafts]
  );
  const runBulkDelete = async () => {
    if (!bulkPlan) return;
    const { exercises, bodyRecords, drafts } = bulkPlan.counts;
    if (exercises + bodyRecords + drafts === 0) { alert("이 기간에 지울 자동 수신분이 없어요."); return; }
    if (!confirm(`${bulkRange.start} ~ ${bulkRange.end}\n\n운동 ${exercises}건 · 체성분 ${bodyRecords}건 · 초안 ${drafts}건을 지웁니다.\n손으로 입력한 기록은 지우지 않아요.\n\n안전본(JSON)을 먼저 내려받은 뒤 진행합니다.`)) return;

    // 안전본 먼저 — 지우기 전 상태 그대로. 되돌리려면 이 파일을 복원하면 된다.
    const safety = buildBackup({ allDays, bodyLog, goals, customFoods, customExercises: customEx, bodyDrafts, profile }, new Date().toISOString());
    downloadFile(JSON.stringify(safety), `bodyplan_safety_${today()}.json`, "application/json");

    const uid = myUid;
    for (const d of bulkPlan.bodyDates) addTombstone(uid, "bodylog", d);
    for (const k of bulkPlan.draftKeys) addTombstone(uid, "body-drafts", k);

    for (const [d, rec] of Object.entries(bulkPlan.updatedDays)) await store.set(`day:${d}`, rec);
    if (Object.keys(bulkPlan.updatedDays).length) setAllDays(prev => ({ ...prev, ...bulkPlan.updatedDays }));
    if (bodyRecords) { setBodyLog(bulkPlan.bodyLog); await store.set("bodylog", bulkPlan.bodyLog); }
    if (drafts) { setBodyDrafts(bulkPlan.bodyDrafts); await store.set("body-drafts", bulkPlan.bodyDrafts); }

    setBulkRange(null);
    alert(`삭제 완료 — 운동 ${exercises}건 · 체성분 ${bodyRecords}건 · 초안 ${drafts}건\n안전본을 내려받았으니 되돌리려면 그 파일을 복원하세요.`);
  };

  // 백업 경과 일수 계산
  const backupDaysAgo = useMemo(() => {
    if (!lastBackup) return 999;
    const diff = (new Date(today()) - new Date(lastBackup)) / 86400000;
    return Math.floor(diff);
  }, [lastBackup]);

  // 계정 생성 후 15일 이상인지 확인 — 백업 리마인더의 전제(갓 시작한 계정은 백업을 안 채근).
  // createdAt은 **기기 로컬 값**이라 새 기기·브라우저 데이터 삭제 후에는 비어 있다. 없다고
  // false로 두면 정작 "기록은 많은데 이 기기엔 백업 이력이 없는" 상황에서 15일간 침묵한다 —
  // 백업이 가장 필요한 바로 그때다(감사 R-46). 로컬 값이 없으면 **기록 자체**로 나이를 센다:
  // 첫 기록일이 15일 이상 전이면 그 계정은 이미 성숙한 것이다(기록은 기기 간 동기화된다).
  const accountMature = useMemo(() => {
    const matureSince = (ds) => ds && (new Date(today()) - new Date(ds)) / 86400000 >= 15;
    try {
      const created = localStorage.getItem("dt_" + myUid + "_createdAt");
      if (created) return matureSince(created.slice(0, 10));
    } catch { /* 저장소 접근 불가 — 아래 기록 기준으로 판단 */ }
    const firstRecord = Object.keys(allDays).sort()[0];
    const firstWeigh = bodyLog.length ? bodyLog[0].date : null;
    const earliest = [firstRecord, firstWeigh].filter(Boolean).sort()[0];
    return matureSince(earliest);
  }, [allDays, bodyLog]);

  // 인앱 리마인더 — 앱을 열 때 상태에 맞춰 홈 배너로 알림. goals.reminders 토글로 켬/끔.
  const saveReminders = (next) => saveGoals({ ...goals, reminders: next });
  const pendingRmd = useMemo(() => {
    const td = allDays[today()];
    const recordedToday = !!(td && (((td.meals || []).length) || ((td.exercises || []).length)));
    // 미확정 초안도 "잰 날"이다 — 자동 확정만 막힌 상황에서 틀린 독촉을 막는다(감사 R-21)
    const lastWeighDate = lastMeasuredDate(bodyLog, bodyDrafts);
    return pendingReminders({ reminders: goals.reminders, recordedToday, lastWeighDate, todayStr: today(), accountMature, backupDaysAgo });
  }, [allDays, bodyLog, bodyDrafts, goals.reminders, accountMature, backupDaysAgo]);
  const rmdOn = (k) => goals.reminders?.[k] !== false;

  // 건강 이벤트(부상·질병·휴식) — goals.healthEvents. 계산 제외 판정은 적응형 TDEE에 주입.
  const healthEvents = useMemo(() => goals.healthEvents || [], [goals.healthEvents]);
  const saveHealthEvents = (events) => saveGoals({ ...goals, healthEvents: events });
  const isExcludedCalc = useCallback((ds) => isExcludedDate(healthEvents, ds), [healthEvents]);
  const activeHealth = useMemo(() => activeEvents(healthEvents, today()), [healthEvents]);

  // 푸시 클릭으로 앱이 포커스될 때 해당 탭으로 이동 (서비스워커 postMessage)
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = (e) => { if (e.data && e.data.type === "nav" && e.data.tab) setTab(e.data.tab); };
    navigator.serviceWorker.addEventListener("message", onMsg);
    try { const t = new URLSearchParams(window.location.search).get("tab"); if (t && ["home", "diet", "exercise", "body", "stats"].includes(t)) setTab(t); } catch { /* 무시 */ }
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, []);

  // 현재 목표 모드 (cut=감량 / maintain=유지). 기존 사용자·손상값은 cut로 폴백(화이트리스트).
  // 화이트리스트라 targetsByMode[mode]가 항상 유효 — 홈 TARGETS 무가드 접근도 안전.
  const mode = goals.mode === "maintain" ? "maintain" : "cut";

  // 적응형 유지칼로리 — 이력 기반 보정치. 마스터 토글 OFF는 "**오늘부터** 보정 0"이다.
  // 옛 동작은 이력을 통째로 []로 만들어 **과거 판정까지 소급 변경**했다(감사 R-29):
  // 7월에 +68을 적용해 그때 ✓였던 날이, 나중에 토글을 끄는 것만으로 ✗로 바뀌었다.
  // 이제 과거는 그때의 보정을 유지하고 오늘·이후만 0이 된다. 오늘의 목표는 이전과 동일하다.
  const adaptiveOn = !!goals.adaptiveOn;
  const tdeeHistory = useMemo(
    () => effectiveTdeeHistory(goals.tdeeHistory, adaptiveOn, today()),
    [adaptiveOn, goals.tdeeHistory]
  );
  const appAdjust = adjustForDate(tdeeHistory, today());

  // 월 평균 체중 + BMR (목표·적응형 역산 공용).
  // ⚠️ 기준은 "오늘"의 달이다 — 예전에는 사용자가 보고 있는 날짜(date)의 달을 썼는데,
  // 그러면 달력을 지난달로 넘기는 것만으로 저장되는 운동 kcal(addExercise)과 적응형 역산의
  // bmr까지 바뀌었다. 즉 UI 상태가 저장값에 샜다(2026-08 감사 R-10).
  // 과거 날짜의 "판정"은 아래 dayTargets가 그 날짜의 달로 따로 계산한다.
  // 친구(friendCalc 가 있는 사람)는 날짜별 목표와 같은 규칙으로 고르고, 체성분 기록이 없으면 가입 때 적은 체중을 쓴다.
  const friend = useMemo(() => friendCalc(user), [profile, user.isOwner]);
  const monthWeight = useMemo(() => {
    const currentMonth = today().slice(0, 7);
    if (friend) return weightForMonth(monthAvgWeights(bodyLog), currentMonth, user.startWeight);
    const monthEntries = bodyLog.filter(b => b.date.startsWith(currentMonth));
    if (monthEntries.length > 0) return monthEntries.reduce((s, b) => s + b.weight, 0) / monthEntries.length;
    if (bodyLog.length > 0) return bodyLog[bodyLog.length - 1].weight;
    return DEFAULT_TARGETS.weight;
  }, [bodyLog, friend]);
  const bmr = friend ? friendBmr(monthWeight, user) : 10 * monthWeight + 6.25 * (user.height || 175) - 5 * (user.age || 35) + 5;

  // 같은 체중으로 두 모드 목표를 모두 산출(홈은 현재 모드, 달력/통계는 그 날의 모드). 보정치 반영.
  const targetsByMode = useMemo(() => {
    if (friend) return Object.fromEntries(["cut", "maintain", "rest"].map((m) => [m, friend(monthWeight, m, appAdjust)]));
    const h = user.height || 175, a = user.age || 35;
    return {
      cut: calcTargets(monthWeight, h, a, "cut", appAdjust),
      maintain: calcTargets(monthWeight, h, a, "maintain", appAdjust),
      rest: restTargets(monthWeight), // 휴식일 프리셋 — K 고정 1,675, 보정(adjust) 무관
    };
  }, [monthWeight, user, appAdjust]);
  const TARGETS = targetsByMode[mode];

  // 실측 유지칼로리 역산(최근 4주) — 설정 목표 탭 카드/제안에 사용
  const tdeeEstimate = useMemo(() => estimateTDEE(bodyLog, allDays, today(), bmr, 28, isExcludedCalc, friend ? FRIEND_ACTIVITY : undefined), [bodyLog, allDays, bmr, today(), isExcludedCalc, friend]);

  // 그 날짜 기준 목표 세트 — 체중은 "그 날짜가 속한 달"의 평균, 보정은 그 날 유효 보정치.
  // 단일 출처(utils.makeDayTargets)라 App·StatsTab·내보내기가 같은 값을 본다(감사 R-10·R-34).
  const dayTargets = useMemo(() => makeDayTargets({
    bodyLog,
    height: user.height || 175,
    age: user.age || 35,
    fallbackWeight: friend ? user.startWeight : DEFAULT_TARGETS.weight,
    tdeeHistory,
    calc: friend,
  }), [bodyLog, user, tdeeHistory]);
  const dayTargetK = (m, ds) => dayTargets(m, ds).k;

  // "나중에" 누른 제안 — 같은 보정값 제안은 7일 동안 숨긴다(코드 검수 #15). 기기 로컬(데이터 키 밖).
  const snoozeKey = "dt_tdeeSnooze_" + (myUid || "");
  const [tdeeSnooze, setTdeeSnooze] = useState(() => { try { return JSON.parse(localStorage.getItem(snoozeKey) || "null"); } catch { return null; } });
  const snoozeTdee = (delta) => {
    const v = { delta, until: shiftDays(today(), 7) };
    setTdeeSnooze(v);
    try { localStorage.setItem(snoozeKey, JSON.stringify(v)); } catch { /* 무시 — 이번 화면에서는 숨겨짐 */ }
  };
  // 친구에게 보내기 — 알림 띠를 닫은(또는 오늘 카드를 내보낸) 날짜. 기기 로컬: `dt_<uid>_` 로 시작하면
  // 기록으로 읽혀 계정 이전 때 서버로 올라가므로 이름 앞을 다르게 짓는다.
  const shareBandKey = "dt_shareBand_" + (myUid || "");
  const [shareBandDay, setShareBandDay] = useState(() => { try { return localStorage.getItem(shareBandKey); } catch { return null; } });
  const closeShareBand = () => {
    setShareBandDay(today());
    try { localStorage.setItem(shareBandKey, today()); } catch { /* 무시 — 이번 화면에서는 숨겨짐 */ }
  };
  const nudges = useMemo(() => readNudges(goals.nudges), [goals.nudges]);
  const openShare = (exOnly) => { setShareExOnly(exOnly); setShareTab("card"); };

  // 보정 제안: 켜짐 + 신뢰도 높음 + 현재 보정과 40kcal↑ 벌어질 때만
  const adaptiveProposal = useMemo(() => {
    if (!adaptiveOn || !tdeeEstimate.valid || !tdeeEstimate.confident) return null;
    // "나중에"는 **비슷한 제안**(같은 방향, 50kcal 안쪽)까지 7일 숨긴다 — 정확히 같을 때만 숨기면
    // 하루 사이 −55 → −54 로만 바뀌어도 다시 떴다(#134 교차 검수 4)
    if (tdeeSnooze && today() < tdeeSnooze.until && isSimilarDelta(tdeeSnooze.delta, tdeeEstimate.delta)) return null;
    if (Math.abs(tdeeEstimate.delta - appAdjust) < 40) return null;
    const h = user.height || 175, a = user.age || 35;
    return { delta: tdeeEstimate.delta, current: targetsByMode[mode], proposed: friend ? friend(monthWeight, mode, tdeeEstimate.delta) : calcTargets(monthWeight, h, a, mode, tdeeEstimate.delta) };
  }, [adaptiveOn, tdeeEstimate, appAdjust, targetsByMode, mode, monthWeight, user, tdeeSnooze]);

  // 백그라운드 푸시(매일 밤 8시 크론)용 상태 — 크론이 KV에서 읽어 조건 판단.
  // (targetsByMode·dayTargetK 정의 이후에 위치해야 함 — weekReport가 참조)
  const pushReady = useMemo(() => pushConfigured(), []);
  const pushState = useMemo(() => {
    const recordedDates = Object.keys(allDays).filter(d => { const x = allDays[d]; return x && (((x.meals || []).length) || ((x.exercises || []).length)); }).sort();
    // 로컬 createdAt이 없으면 첫 기록일로 대체한다 — 새 기기에서 null을 올리면 크론이
    // accountMature=false로 읽어 백업 리마인더가 조용히 꺼진다(감사 R-46).
    // 서버 쪽에서도 기존 값을 null로 덮지 않도록 막아 뒀다(mergePushState, R-44).
    let accountCreatedAt = null;
    try { accountCreatedAt = localStorage.getItem("dt_" + myUid + "_createdAt") || null; } catch { /* 무시 */ }
    if (!accountCreatedAt) {
      const firstRecord = Object.keys(allDays).sort()[0];
      const firstWeigh = bodyLog.length ? bodyLog[0].date : null;
      accountCreatedAt = [firstRecord, firstWeigh].filter(Boolean).sort()[0] || null;
    }
    // 지난 주(월~일) 요약 — 월요일 저녁 성적표 푸시용. 주 시작은 통계 탭과 동일(월요일).
    const lastMon = (() => { const d = new Date(today() + "T12:00:00"); const dow = d.getDay(); d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow) - 7); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
    let recorded = 0, workouts = 0, calOk = 0, protHit = 0;
    for (let i = 0; i < 7; i++) {
      const dd = new Date(lastMon + "T12:00:00"); dd.setDate(dd.getDate() + i);
      const ds = dd.getFullYear() + "-" + String(dd.getMonth() + 1).padStart(2, "0") + "-" + String(dd.getDate()).padStart(2, "0");
      const day = allDays[ds]; if (!day) continue;
      const a = aggregateDay(day);
      const hasAny = ((day.meals || []).length) || ((day.exercises || []).length);
      if (hasAny) recorded++;
      if ((day.exercises || []).length) workouts++;
      const dM = effectiveDayMode(day, a.ex, day.mode || "cut"); // 휴식일 도장이면 고정 1,675 기준
      if (a.k > 0 && isCalOk(a.k, a.ex, dayTargetK(dM, ds), dM)) calOk++;
      if (Math.round(a.p) >= dayTargets(dM, ds).p) protHit++; // 통계 탭과 같은 반올림 기준(코드 검수 #10)
    }
    return {
      lastRecordDate: recordedDates.length ? recordedDates[recordedDates.length - 1] : null,
      lastWeighDate: lastMeasuredDate(bodyLog, bodyDrafts),   // 초안 포함 — 크론 푸시도 같은 기준(감사 R-21)
      lastBackup: lastBackup || null,
      accountCreatedAt: accountCreatedAt ? accountCreatedAt.slice(0, 10) : null,
      weekReport: { weekStart: lastMon, recorded, calOk, protHit, workouts },
    };
    // dayTargets가 의존성에 있어야 한다 — 키·나이(user)를 고치면 목표가 바뀌는데, 이것이
    // 빠져 있으면 주간 성적표의 단백질 달성일이 옛 기준으로 굳어 크론 푸시까지 옛 값으로 나간다.
    // bodyDrafts도 마찬가지 — lastWeighDate가 초안을 포함하므로(R-21), 빠지면 초안이 들어와도
    // KV 스냅샷이 갱신되지 않아 밤 크론이 옛 날짜로 "체중 재세요"를 보낸다.
  }, [allDays, bodyLog, bodyDrafts, lastBackup, targetsByMode, dayTargets, appAdjust, tdeeHistory]);
  const doEnablePush = () => enablePush({ state: pushState, reminders: goals.reminders });
  const doDisablePush = () => disablePush();
  // 구독돼 있으면 상태·토글 변화 시 KV 갱신(구독 없으면 no-op).
  // 내용이 같으면 다시 보내지 않는다 — pushState 는 기록을 고칠 때마다 새 객체라, 예전에는 알림과 상관없는
  // 음식 한 줄을 고쳐도 서버로 보냈다(코드 검수 — 알림 상태 중복 전송). 앱을 켠 뒤 첫 번은 늘 보낸다
  // (구독 정보 재등록 목적, push.js syncPushState 주석).
  // 실패한 알림 상태는 온라인 복귀·화면 복귀 때 다시 보낸다 — 예전에는 다음 기록이 생겨야 다시 보내,
  // 오프라인에서 그날 마지막 기록을 하면 밤 8시에 잘못된 알림이 갈 수 있었다(#134 재검수 2차 12).
  // 보낸 내용이 같으면 문지기가 막으므로 성공한 뒤에는 다시 보내지 않는다.
  // 보내기에 **성공했을 때만** "보낸 내용"으로 기억한다(#134 교차 검수 1), 늦게 끝난 옛 전송은 지금 내용으로
  // 다시 보낸다(#134 재검수 3차 10·4차 4 — src/pushSyncGate.js).
  const [pushRetry, setPushRetry] = useState(0);
  const pushGate = useRef(null);
  if (!pushGate.current) pushGate.current = createPushSyncGate({ send: (p) => syncPushState(p), retry: () => setPushRetry((n) => n + 1) });
  useEffect(() => {
    const retry = () => { if (document.visibilityState !== "hidden") setPushRetry((n) => n + 1); };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => { window.removeEventListener("online", retry); document.removeEventListener("visibilitychange", retry); };
  }, []);
  useEffect(() => {
    pushGate.current.update(JSON.stringify([pushState, goals.reminders || null]), { state: pushState, reminders: goals.reminders });
  }, [pushState, goals.reminders, pushRetry]);

  // ── 워치 자동 가져오기(사서함): pull → 기존 saveDay 경로로 병합 → ack ──
  // 서버(검문소)는 검증·중복 차단·보관까지만. day 문서를 쓰는 주체는 앱 하나로 유지돼
  // 유효목표·휴식일 복귀·통계가 수동 입력과 같은 단일 출처 경로로 자동 반영된다.
  // 병합은 importKey 멱등 — ack 유실·다중 기기 동시 병합에도 중복이 생기지 않는다.
  const [importInfo, setImportInfo] = useState(null); // 설정 카드용 { cutover, log, enabled }
  const [syncingImports, setSyncingImports] = useState(false); // '지금 확인' 진행 표시(무반응 오인 방지)
  // opts.force: 설정 카드 "지금 확인" — 서버가 인바디 클라우드 스로틀(30분)을 건너뛰고 즉시 당긴다
  const syncImports = useCallback(async (opts) => {
    if (!user.isOwner) return; // 자동 수신은 운영자 한 사람용 — 다른 계정은 요청도 보내지 않는다
    const force = !!(opts && opts.force === true);
    const uid = myUid;
    if (!uid || getCurrentUserId() !== uid) return; // 계정이 바뀐 뒤의 옛 화면은 새 계정 수신함을 건드리지 않는다
    // 빈 기기에서 서버 기록을 아직 못 받았으면 워치·인바디 자동 수신을 미룬다 — 그 사이 생긴 하루 기록 때문에 다시 켰을 때
    // "평소 기기"로 보여 덮개가 안 떴다(#135 Codex 최종 2). 수신함에서 지우지 않았으니 받은 뒤에 그대로 온다.
    if (store.isFreshBeforeSync?.() === true) return;
    const idToken = await getIdToken();
    if (!idToken) return; // 미로그인·오프라인 — 조용히 스킵(다음 시작에 재시도)
    let data;
    if (force) setSyncingImports(true);
    try {
      const r = await fetch("/api/import-inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, idToken, action: "pull", ...(force ? { force: true } : {}) }) });
      if (!r.ok) return;
      data = await r.json();
    } catch { return; }
    finally { if (force) setSyncingImports(false); }
    // 코드 검수 2026-12-17 #19: 받아 오는 사이 계정이 바뀌었으면 여기서 멈춘다 — 예전에는 A 계정의
    // 워치 기록이 B 계정 저장소에 적혔다(store.set은 "지금" 로그인한 계정에 쓴다).
    const sameUser = () => getCurrentUserId() === uid;
    if (!sameUser()) return;
    setImportInfo({
      cutover: data.cutover || null, log: Array.isArray(data.log) ? data.log : [], enabled: !!data.enabled,
      bodyCutover: data.bodyCutover || null, bodyLog: Array.isArray(data.bodyLog) ? data.bodyLog : [], bodyEnabled: !!data.bodyEnabled,
      // bodyCloudEnabled가 두 번 적혀 있었다(값이 같아 무해했지만, 뒤엣것이 앞엣것을 덮는다 —
      // 값이 달랐다면 조용히 틀렸을 자리다). 정적 검사로는 안 걸린다: ESLint 활성 규칙이
      // no-undef·jsx-no-undef·rules-of-hooks 3개뿐이라 no-dupe-keys가 없다(감사 R-32).
      // 규칙 추가는 CLAUDE.md상 사용자 지시가 필요한 별도 단계 — 여기서는 중복만 제거한다.
      bodyCloudEnabled: !!data.bodyCloudEnabled, bodyCloudStatus: data.bodyCloudStatus || "off",
    });
    // 병합 기준은 localStorage 미러(세션 중 항상 최신 진실) — state 스냅샷 지연과 무관
    const local = store.getLocalAll();
    const entries = Array.isArray(data.entries) ? data.entries : [];
    if (entries.length) {
      const days = {};
      for (const k in local) { if (k.startsWith("day:")) days[k.slice(4)] = local[k]; }
      const { updatedDays, ackKeys } = mergeImports(days, entries, { weight: monthWeight, todayStr: today(), mode });
      // 서버에도 폰에도 못 남긴 날이 있으면(폰 공간 부족 + 서버 거절) 수신함 원본을 지우지 않는다 —
      // 지우면 그 운동은 메모리에만 남았다가 앱을 닫을 때 사라진다(교차 검수 #131 G). 다음 확인 때 다시 받는다.
      // 재검수 1: "이미 반영됨"으로 건너뛴 항목도 같은 규칙 — 반영된 날이 메모리에만 있으면(폰 공간 부족 +
      // 서버 미전송) 지우지 않는다. 항목마다 그 날이 폰이나 서버에 확실히 남았는지(store.isDurable) 본다.
      for (const d of Object.keys(updatedDays)) {
        if (!sameUser()) return; // #19
        await store.set(`day:${d}`, updatedDays[d]);
      }
      // #135 검수 5: 화면 반영도 계정 확인 뒤에 — 앞 사람 기록이 화면에 섞이지 않게
      if (!sameUser()) return; // #19 — 남의 저장소에 못 적었으니 수신함도 지우지 않는다
      if (Object.keys(updatedDays).length > 0) setAllDays(prev => ({ ...prev, ...updatedDays }));
      const dateOf = new Map(entries.filter(e => e && typeof e.importKey === "string").map(e => [e.importKey, e.date]));
      const safeAck = ackKeys.filter(k => {
        const d = dateOf.get(k);
        return !(typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) || store.isDurable?.(`day:${d}`) !== false;
      });
      if (safeAck.length) {
        try {
          await fetch("/api/import-inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, idToken, action: "ack", keys: safeAck }) });
        } catch { /* ack 실패 → 사서함에 남아 다음 pull에서 멱등 재처리 */ }
      }
    }
    // 체성분 초안 병합(별도 사서함·별도 저장 키) — 잠금·스윕은 순수 모듈(bodyDraft.js).
    // 항목이 없어도 스윕은 돈다: 다른 기기가 확정한 날짜의 잔존 초안(유령)을 재동기화마다 청소.
    if (!sameUser()) return; // #19
    const bodyEntries = Array.isArray(data.bodyEntries) ? data.bodyEntries : [];
    const curDrafts = local["body-drafts"] || {};
    const curLog = Array.isArray(local["bodylog"]) ? local["bodylog"] : [];
    if (bodyEntries.length || Object.keys(curDrafts).length) {
      const bd = mergeBodyDrafts(curDrafts, curLog, bodyEntries, {
        todayStr: today(),
        discarded: getTombstoneIds(uid, "body-drafts"),   // 버린 측정은 다시 안 받는다(R-27)
      });
      // 자동 확정(A안): 클라우드 직수신으로 4종 실측이 완비되고 LBM 가드를 통과한 초안은
      // 사용자 입력 없이 확정. 가드 보류분은 초안으로 남아 기존 카드(수동 확정)로 폴백.
      // 체성분 기록이 폰·서버 어디에도 안 남았으면(직접 확정이 저장에 실패한 뒤 등) 초안 청소·자동 확정을
      // 통째로 건너뛴다 — 메모리에만 있는 확정본을 보고 초안을 지우면 다시 켰을 때 둘 다 없었다
      // (#131 Codex 2차 4 · 재확인). 새 초안은 수신함에서 지우지 않았으니(아래 bodyKept) 다음에 다시 온다.
      if (store.isDurable?.("bodylog") !== false) {
        const ac = autoConfirmDrafts(bd.drafts, curLog);
        if (ac.changed) { if (!sameUser()) return; setBodyLog(ac.bodyLog); await store.set("bodylog", ac.bodyLog); } // #19
        if (!sameUser()) return; // #19
        // 자동 확정본이 폰·서버 어디에도 안 남았으면 초안을 지우지 않는다 — 다시 켜면 둘 다 없었다(#131 Codex 2차 4)
        const logKept = !ac.changed || store.isDurable?.("bodylog") !== false;
        const nextDrafts = logKept ? ac.drafts : bd.drafts;
        if (bd.changed || (ac.changed && logKept)) { setBodyDrafts(nextDrafts); await store.set("body-drafts", nextDrafts); }
        if (!sameUser()) return; // #19
      }
      // 위 운동과 같은 규칙(#131 G·재검수 1) — 체성분·초안이 폰이나 서버에 확실히 남았을 때만 지운다
      const bodyKept = store.isDurable?.("bodylog") !== false && store.isDurable?.("body-drafts") !== false;
      if (bd.ackKeys.length && bodyKept) {
        try {
          await fetch("/api/import-inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, idToken, action: "ack", bodyKeys: bd.ackKeys }) });
        } catch { /* ack 실패 → 다음 pull에서 멱등 재처리 */ }
      }
    }
    // 운동보다 늦게 온 길 — 폰에 있던 그날 기록이 아니라 서버의 지금 기록에 길만 얹는다. 폰 값이 옛것이면 다른 기기가
    // 고친 분·메모·끼니를 덮었다(감사 #140 F1). 서버를 못 봤으면 길을 사서함에 두고 다음에 다시 한다(F2).
    // 서버 기록을 봤는데 그 운동이 없으면 지운 운동이라 길도 지운다.
    const routes = (Array.isArray(data.routes) ? data.routes : []).filter(r => r && typeof r.importKey === "string" && r.importKey);
    const routeKeys = [];
    for (const d of new Set(routes.map(r => r.date))) {
      const list = routes.filter(r => r.date === d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d || "")) {
        const rec = await store.changeOnServer?.(`day:${d}`, cur => fillRoutes(cur, list));
        if (!sameUser()) return; // #19
        if (!rec) continue;
        setAllDays(prev => ({ ...prev, [d]: rec }));
      }
      routeKeys.push(...list.map(r => r.importKey));
    }
    if (routeKeys.length) {
      try {
        await fetch("/api/import-inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, idToken, action: "ack", keys: [], routeKeys }) });
      } catch { /* ack 실패 → 다음 pull에서 멱등 재처리 */ }
    }
  }, [monthWeight, mode, user.isOwner]);
  useEffect(() => { syncImportsRef.current = syncImports; }, [syncImports]);

  // 적응형 핸들러 (전부 비파괴적·되돌리기 가능)
  // 끄기는 이력에 "오늘부터 0"을 **기록**한다 — 읽는 쪽 보정(effectiveTdeeHistory)에만 기대면
  // 끈 시점이 데이터에 남지 않아 기기마다 오늘이 달라질 수 있다. 과거 항목은 지우지 않는다.
  const setAdaptiveOn = (on) => {
    if (on) return saveGoals({ ...goals, adaptiveOn: true });
    const t = today();
    const prev = Array.isArray(goals.tdeeHistory) ? goals.tdeeHistory : [];
    const hist = [...prev.filter(h => h && h.from !== t), { from: t, adjust: 0 }]
      .sort((x, y) => (x.from < y.from ? -1 : 1));
    saveGoals({ ...goals, adaptiveOn: false, tdeeHistory: hist });
  };
  const applyAdaptive = (delta) => {
    const t = today();
    const prev = Array.isArray(goals.tdeeHistory) ? goals.tdeeHistory : [];
    const hist = [...prev.filter(h => h && h.from !== t), { from: t, adjust: delta }]
      .sort((x, y) => (x.from < y.from ? -1 : 1));
    saveGoals({ ...goals, adaptiveOn: true, tdeeHistory: hist });
  };
  const revertAdaptive = () => applyAdaptive(0); // 오늘부터 보정 0 (과거 이력·판정 보존)

  const totals = useMemo(() => {
    let p = 0, c = 0, f = 0, k = 0;
    meals.forEach(m => { const s = m.serving; p += m.p * s; c += m.c * s; f += m.f * s; k += m.k * s; });
    return { p: Math.round(p), c: Math.round(c), f: Math.round(f), k: Math.round(k) };
  }, [meals]);
  const exTotal = useMemo(() => exercises.reduce((s, e) => s + (e.kcal || 0), 0), [exercises]);

  // 선택 날짜의 유효 모드 — 휴식일 도장(+운동 ≤300kcal)이면 "rest"(고정 1,675).
  // 홈 요약·도넛·진행바·NetCalCard·식단 팁이 전부 이 기준 하나를 따라간다(판정 단일 기준).
  const dayRec = allDays[date];
  const restStamped = isRestStamp(dayRec);
  const homeMode = effectiveDayMode(dayRec, exTotal, mode);
  const restReverted = restStamped && mode !== "maintain" && homeMode !== "rest"; // 운동 300 초과 → 훈련일 공식 복귀 중
  // 선택 날짜 기준 목표 — 지난달 날짜를 보면 그 달 기준으로 판정한다(감사 R-10)
  const HOME_TARGETS = dayTargets(homeMode, date);

  // 운동 되먹기: 감량 50% / 유지 100% / 휴식일 0(고정 목표)을 그날 탄수·섭취 목표로 보충
  const carbBonus = useMemo(() => Math.round((exTotal * exFeedback(homeMode)) / 4), [exTotal, homeMode]);
  const adjustedC = useMemo(() => HOME_TARGETS.c + carbBonus, [HOME_TARGETS.c, carbBonus]);
  // 그날 섭취 목표 = 기초 목표 + 운동 되먹기(kcal). 휴식일은 되먹기 0이라 1,675 그대로.
  const effectiveTargetK = useMemo(() => HOME_TARGETS.k + Math.round(exTotal * exFeedback(homeMode)), [HOME_TARGETS.k, exTotal, homeMode]);

  const filteredFoods = useMemo(() => {
    if (!search.trim()) return [];
    return FOOD_DB.filter(f => f.n.toLowerCase().includes(search.toLowerCase()));
  }, [search, FOOD_DB]);
  const filteredShared = useMemo(() => {
    if (!search.trim()) return [];
    return SHARED_DB.filter(f => f.n.toLowerCase().includes(search.toLowerCase()));
  }, [search, SHARED_DB]);
  const filteredEx = useMemo(() => {
    if (!exSearch.trim()) return [];
    return EX_DB.filter(e => e.n.toLowerCase().includes(exSearch.toLowerCase()));
  }, [exSearch, EX_DB]);
  const filteredSharedEx = useMemo(() => {
    if (!exSearch.trim()) return [];
    return SHARED_EX_DB.filter(e => e.n.toLowerCase().includes(exSearch.toLowerCase()));
  }, [exSearch, SHARED_EX_DB]);

  // AI 음식 분석
  const analyzeFood = async (query) => {
    setAiLoading(true); setAiError(""); setAiResult(null);
    try {
      const res = await postAI("/api/analyze-food", { query });
      const data = await res.json();
      if (data.success && data.food) {
        setAiResult(data.food);
      } else {
        setAiError(data.error || "분석 실패");
      }
    } catch (e) {
      setAiError("네트워크 오류 — 온라인 상태를 확인하세요");
    }
    setAiLoading(false);
  };

  // AI·사진 분석 결과 보존 — 운영자는 공용 DB(전원 공유), 그 외 계정은 개인 DB에 저장해 재사용.
  // (경로 B: 공용 DB는 읽기 전용 공유. 이름 중복은 양쪽 모두 추가하지 않음)
  const sameName = (list, n) => list.some(x => (x.n || "").trim().toLowerCase() === n.trim().toLowerCase());
  const keepAnalyzedFood = (food) => {
    if (user.isOwner) {
      addSharedFood({ ...food, addedBy: user.name }).then(updated => { if (updated) setSharedFoods(updated); });
    } else {
      setCustomFoods(prev => {
        // 기본 DB와 겹치면 목록에 이중 표시되므로 기본+개인 양쪽 대상으로 중복 검사
        if (sameName(DEFAULT_FOODS, food.n) || sameName(prev, food.n)) return prev;
        const nf = [...prev, { ...food, custom: true }];
        store.set("custom-foods", nf);
        return nf;
      });
    }
  };
  const keepAnalyzedEx = (ex) => {
    if (user.isOwner) {
      addSharedExercise({ ...ex, addedBy: user.name }).then(updated => { if (updated) setSharedExercises(updated); });
    } else {
      setCustomEx(prev => {
        if (sameName(DEFAULT_EX, ex.n) || sameName(prev, ex.n)) return prev;
        const ne = [...prev, { ...ex, custom: true }];
        store.set("custom-exercises", ne);
        return ne;
      });
    }
  };

  // AI 결과 → 식단 추가 + DB 보존
  const addMealFromAI = (food, q) => {
    const serving = parseFloat(q) || 1;
    const hour = parseInt(mealHour) || nowHour();
    const entry = { ...food, serving, ts: Date.now(), hour, source: "ai" };
    const nm = sortByHour([...meals, entry]);
    setMeals(nm); saveDay(date, nm, exercises);
    keepAnalyzedFood({ n: food.n, u: food.u || "1인분", p: food.p, c: food.c, f: food.f, k: food.k, source: "ai" });
    setAiResult(null); setSearch("");
  };

  // 이미지 압축 (Canvas API)
  const compressImage = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxSize = 800;
        let w = img.width, h = img.height;
        if (w > h) { if (w > maxSize) { h = h * maxSize / w; w = maxSize; } }
        else { if (h > maxSize) { w = w * maxSize / h; h = maxSize; } }
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        const base64 = dataUrl.split(",")[1];
        resolve({ base64, preview: dataUrl });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });

  // 사진으로 음식 분석
  const analyzePhoto = async (file) => {
    setPhotoMode(true); setPhotoLoading(true); setPhotoError(""); setPhotoResults(null);
    try {
      const { base64, preview } = await compressImage(file);
      setPhotoPreview(preview);
      const res = await postAI("/api/analyze-food", { image: base64, mediaType: "image/jpeg" });
      const data = await res.json();
      if (data.success && data.foods) {
        setPhotoResults(data.foods.map(f => ({ ...f, checked: true, adjG: f.g || 100 })));
      } else {
        setPhotoError(data.error || "분석에 실패했어요. 다시 시도해주세요.");
      }
    } catch (e) {
      setPhotoError("네트워크 오류: " + e.message);
    }
    setPhotoLoading(false);
  };

  // 사진 결과에서 중량 조절 시 영양소 재계산
  const adjustPhotoWeight = (idx, newG) => {
    setPhotoResults(prev => prev.map((f, i) => {
      if (i !== idx) return f;
      const ratio = newG / (f.g || 100);
      return { ...f, adjG: newG, adjP: Math.round(f.p * ratio), adjC: Math.round(f.c * ratio), adjF: Math.round(f.f * ratio), adjK: Math.round(f.k * ratio) };
    }));
  };

  // 사진 결과 체크 토글
  const togglePhotoCheck = (idx) => {
    setPhotoResults(prev => prev.map((f, i) => i === idx ? { ...f, checked: !f.checked } : f));
  };

  // 선택된 항목 일괄 추가
  const addPhotoMeals = () => {
    const hour = parseInt(mealHour) || nowHour();
    const selected = photoResults.filter(f => f.checked);
    const newMeals = selected.map(f => ({
      n: f.n, u: f.u || "1인분",
      p: f.adjP ?? f.p, c: f.adjC ?? f.c, f: f.adjF ?? f.f, k: f.adjK ?? f.k,
      serving: 1, ts: Date.now(), hour, source: "photo"
    }));
    const nm = sortByHour([...meals, ...newMeals]);
    setMeals(nm); saveDay(date, nm, exercises);
    // DB 보존 (운영자=공용 / 그 외=개인)
    selected.forEach(f => {
      keepAnalyzedFood({ n: f.n, u: f.u || "1인분", p: f.adjP ?? f.p, c: f.adjC ?? f.c, f: f.adjF ?? f.f, k: f.adjK ?? f.k, source: "photo" });
    });
    setPhotoMode(false); setPhotoResults(null); setPhotoPreview(null); setSearch("");
  };

  // AI 운동 분석
  const analyzeExercise = async (query) => {
    setAiExLoading(true); setAiExError(""); setAiExResults(null);
    try {
      const res = await postAI("/api/analyze-exercise", { query });
      const data = await res.json();
      if (data.success && data.exercises && data.exercises.length > 0) {
        setAiExResults(data.exercises);
      } else {
        setAiExError(data.error || "분석 실패");
      }
    } catch (e) {
      setAiExError("네트워크 오류 — 온라인 상태를 확인하세요");
    }
    setAiExLoading(false);
  };

  // AI 운동 결과 → 운동 추가 + DB 보존
  const addExerciseFromAI = (ex, min) => {
    const duration = parseInt(min) || 30;
    const kcal = Math.round((ex.m * TARGETS.weight * duration) / 60);
    const hour = parseInt(exHour) || nowHour();
    const entry = { ...ex, duration, kcal, ts: Date.now(), hour, source: "ai" };
    const ne = sortByHour([...exercises, entry]);
    setExercises(ne); saveDay(date, meals, ne);
    keepAnalyzedEx({ n: ex.n, m: ex.m, memo: ex.memo || "", source: "ai" });
    setExSearch(""); setExMin({});
  };

  // 가로모드 여부 — true면 하단 탭바 대신 좌측 레일 + 넓은 콘텐츠 레이아웃 (세로 UI는 불변)
  const landscape = useOrientation();

  // 아래 탭 메뉴(R1) — 떠 있는 알약. 아이콘 5개, 선택된 탭만 밝은 바탕에 글자 표시.
  // 선택 안 된 탭의 이름은 화면에서 숨긴 글자로 남겨 둔다(화면 읽기·테스트가 이름으로 찾는다).
  // ⚠️ iOS 사파리: border 축약형과 개별형을 섞으면 UA 테두리가 되살아난다(IMG_2861) — 변별 속성 + appearance none.
  const NAV_TABS = [["home", "홈"], ["diet", "식단"], ["exercise", "운동"], ["body", "체성분"], ["stats", "통계"]];
  const navReset = { WebkitAppearance: "none", appearance: "none", margin: 0, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", cursor: "pointer", fontFamily: THEME.font };
  const srOnly = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 };
  const tabStyle = (t) => ({
    ...navReset, height: 44, padding: tab === t ? "0 16px" : "0 14px", borderRadius: 22,
    display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 500,
    background: tab === t ? UI.text : "transparent", color: tab === t ? UI.bg : UI.muted,
    transition: "background-color 0.15s ease, color 0.15s ease",
  });
  // 가로모드 좌측 레일 버튼 — 아이콘 위, 이름 아래. 선택된 탭만 밝은 둥근 바탕.
  const railStyle = (t) => ({
    ...navReset, width: 56, height: 56, borderRadius: 18, padding: 0,
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, fontSize: 11, fontWeight: 500,
    background: tab === t ? UI.text : "transparent", color: tab === t ? UI.bg : UI.muted,
    transition: "background-color 0.15s ease, color 0.15s ease",
  });
  const navIcon = { home: "home", diet: "diet", exercise: "exercise", body: "body", stats: "stats" };

  // 자주 사용하는 음식/운동 집계
  const freqData = useMemo(() => {
    const fc = {}, ec = {};
    Object.values(allDays).forEach(d => {
      (d.meals || []).forEach(m => { const k = m.n; fc[k] = (fc[k] || { ...m, count: 0 }); fc[k].count++; });
      (d.exercises || []).forEach(e => { const k = e.n; ec[k] = (ec[k] || { ...e, count: 0 }); ec[k].count++; });
    });
    return {
      foods: Object.values(fc).sort((a, b) => b.count - a.count).slice(0, 7),
      exercises: Object.values(ec).sort((a, b) => b.count - a.count).slice(0, 5)
    };
  }, [allDays]);
  const cs = { background: "#1e1e1e", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 16, padding: 16, marginBottom: 12, boxShadow: "0 4px 24px rgba(0,0,0,0.4), 0 1px 6px rgba(0,0,0,0.2)" };

  if (!loaded) return <div style={{ color: "#888", padding: 40, textAlign: "center" }}>Loading...</div>;

  return (
    <div style={{ background: UI.bg, color: THEME.text, minHeight: "100vh", ...(landscape ? { paddingLeft: 68 } : { maxWidth: 480, margin: "0 auto" }) }}>
      {hydrating && (
        // 키보드로도 뒤 화면을 못 누르게 — 로그아웃 덮개와 같은 방식(다시 시도 버튼만 누를 수 있음)
        <div role="alertdialog" aria-modal="true" aria-label="기록 불러오는 중" tabIndex={-1}
          ref={(el) => { if (el && !el.contains(document.activeElement)) el.focus(); }}
          onKeyDown={(e) => { if (!(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); } }}
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", color: THEME.text, fontSize: 14, textAlign: "center", lineHeight: 1.7 }}>
          {hydrateFailed
            ? <div>서버에서 기록을 불러오지 못했어요<br /><span style={{ fontSize: 12, color: THEME.sub }}>이 기기에는 아직 기록이 없어서, 불러온 뒤에 적을 수 있어요</span><br />
                <button onClick={retryHydrate} style={{ marginTop: 12, padding: "8px 18px", borderRadius: 999, border: "none", background: THEME.gold, color: "#111", fontSize: 14, cursor: "pointer" }}>다시 시도</button></div>
            : <div>서버에서 기록을 불러오는 중이에요<br /><span style={{ fontSize: 12, color: THEME.sub }}>이 기기에서 처음 여는 계정이라 잠시만 기다려 주세요</span></div>}
        </div>
      )}
      {restoring && (
        <div role="alertdialog" aria-live="polite" aria-label="복원 중" style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", color: THEME.text, fontSize: 14, textAlign: "center", lineHeight: 1.7 }}>
          <div>백업을 복원하고 있어요<br /><span style={{ fontVariantNumeric: "tabular-nums" }}>{restoring.done} / {restoring.total}</span><br /><span style={{ fontSize: 12, color: THEME.sub }}>끝날 때까지 앱을 닫지 말아 주세요</span></div>
        </div>
      )}
      {/* 머리줄 — "C 채운 원"(2026-12): 상태 줄 + 큰 날짜 제목. 제목을 누르면 아래에서 달력 창이 올라온다.
          가로모드에선 한 줄로 줄여 세로 공간 절약 */}
      <AppHeader appName={APP_NAME} mode={mode} targetFat={user.targetFat || (friend ? null : 15)} userName={user.name} date={date} todayStr={today()}
        calOpen={showCalendar} landscape={landscape}
        onToggleCal={() => { setShowCalendar(v => { if (!v) setCalMonth(date.slice(0, 7)); return !v; }); }}>
          <div style={{ position: "relative", display: "flex", flexShrink: 0 }}>
            <button type="button" aria-label="친구에게 보내기" aria-haspopup="dialog" onClick={() => openShare(false)} style={{ width: UI.hit, height: UI.hit, borderRadius: UI.hit / 2, display: "flex", alignItems: "center", justifyContent: "center", color: UI.text, cursor: "pointer", background: "transparent", border: "none", padding: 0 }}><Icon name="send" size={22} /></button>
            <button type="button" aria-label="메뉴" aria-expanded={showHeaderMenu} onClick={() => setShowHeaderMenu(v => !v)} style={{ width: UI.hit, height: UI.hit, borderRadius: UI.hit / 2, display: "flex", alignItems: "center", justifyContent: "center", color: UI.sub, cursor: "pointer", background: showHeaderMenu ? UI.chip : "transparent", border: "none", padding: 0 }}><Icon name="more" /></button>
            {showHeaderMenu && (<>
              <div onClick={() => setShowHeaderMenu(false)} style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }} />
              {/* 헤더 메뉴 — R6: 장식 기호를 선 아이콘으로(D2, 컨디션 🩹은 내용 이모지라 유지), 줄 높이 44 */}
              <div role="menu" style={{ position: "absolute", right: 0, top: 44, background: UI.chip, borderRadius: 20, padding: 6, zIndex: 100, minWidth: 196, boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}>
                {[
                  { k: "manage", icon: "gear", label: "설정 / 데이터", on: () => setShowManage(true) },
                  { k: "health", emoji: "🩹", label: "컨디션 기록", on: () => setShowHealth(true) },
                  { k: "csv", icon: "backup", label: "CSV 내보내기", on: () => doBackup() },
                  ...(user.isOwner ? [{ k: "migrate", icon: "import", label: "기존 데이터 가져오기", on: () => setShowMigrate(true) }] : []),
                  { k: "logout", icon: "logout", label: "로그아웃", on: () => onLogout(), warn: true },
                ].map((it) => (
                  <button key={it.k} type="button" role="menuitem" onClick={() => { it.on(); setShowHeaderMenu(false); }}
                    style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", borderRadius: 14, border: "none", background: "transparent", fontSize: UI.fs.base, fontFamily: "inherit", color: it.warn ? UI.warn : UI.text, cursor: "pointer", textAlign: "left" }}>
                    {it.emoji ? <span aria-hidden="true" style={{ width: 20, textAlign: "center", fontSize: 15 }}>{it.emoji}</span> : <span style={{ display: "flex", color: it.warn ? UI.warn : UI.sub }}><Icon name={it.icon} /></span>}
                    {it.label}
                  </button>
                ))}
              </div>
            </>)}
          </div>
      </AppHeader>

      {/* 월간 달력 — 적정=채운 원, 초과=빨간 테, 탄·단·지=점 3개. 판정은 예전 링 달력과 같은 calDay(그 날의 모드 → 목표 → isCalOk) */}
      <ErrorBoundary name="달력" open={showCalendar} onClose={closeCalendar} render={() => (
      <CalendarSheet open={showCalendar} onClose={closeCalendar} calMonth={calMonth} setCalMonth={setCalMonth}
        date={date} todayStr={today()} maintain={mode === "maintain"}
        getDay={(ds) => calDay({ ds, dd: allDays[ds], todayStr: today(), targetsByMode, dayTargetK, dayTargets, healthEvents })}
        onPick={(ds) => { setDate(ds); setShowCalendar(false); }}
        onToday={() => { setDate(today()); setShowCalendar(false); }} />
      )} />

      {/* 하단 여백: 세로=떠 있는 탭 메뉴(아래 16 + 높이 54 + 여유) / 가로=레일이라 불필요(40) */}
      <div style={{ padding: landscape ? "14px 24px 40px" : "16px 20px 112px" }}>
        {/* HOME — "H 둥근 링"(R1). 모양은 HomeTab, 상태·동작은 여기서 props로 넘긴다.
            가로모드: 배너(전폭) 아래 [요약 | 시간순 기록] 2컬럼 */}
        {tab === "home" && welcome && <WelcomeNote onClose={() => { doneWelcome(myUid); setWelcome(false); }} />}
        {tab === "home" && <ErrorBoundary key="home" name="홈" resetKey={date} render={() => (
          <HomeTab
            landscape={landscape} date={date} todayStr={today()} mode={mode} targetFat={user.targetFat || (friend ? null : 15)} allDays={allDays}
            restStamped={restStamped} restReverted={restReverted} onToggleRest={() => setDayType(date, restStamped ? null : "rest")}
            activeHealth={activeHealth} onOpenHealth={() => setShowHealth(true)}
            pendingRmd={pendingRmd} onGoTab={setTab}
            justBacked={justBacked} showBackupBanner={!!(rmdOn("backup") && accountMature && backupDaysAgo >= 15)} lastBackup={lastBackup} backupDaysAgo={backupDaysAgo} onBackup={exportJson}
            totals={totals} exTotal={exTotal} effectiveTargetK={effectiveTargetK} homeMode={homeMode} homeTargets={HOME_TARGETS} adjustedC={adjustedC} carbBonus={carbBonus}
            meals={meals} exercises={exercises}
            shareBandClosed={shareBandDay === today()} onShareBand={() => openShare(true)} onCloseShareBand={closeShareBand}
            onOpenExercise={(id) => setEditEx({ date, id })}
          />
        )} />}

        {/* DIET — "4 끼니 칸"(R2). 시간대 5칸(빈 새벽·야간은 접힘), 칸마다 비중 링·합계·+ 버튼.
            입력(시간·검색·사진·AI·직접 입력·이전 기록 가져오기)은 아래에서 올라오는 시트로. 핸들러·저장은 그대로.
            가로: [요약·끼니 칸 | 살펴보기] 2컬럼 */}
        {tab === "diet" && <ErrorBoundary key="diet" name="식단" resetKey={date} render={() => {
          const dn = netCalStatus({ intake: totals.k, exercise: exTotal, targetK: effectiveTargetK, mode: homeMode });
          const intakeK = Math.round(totals.k);
          const slots = TIME_PERIODS.map((p) => ({ ...p, items: meals.map((m, idx) => ({ ...m, _idx: idx })).filter((m) => periodOf(m.hour).key === p.key) }));
          const shownSlots = slots.filter((g) => g.items.length || ["morning", "lunch", "dinner"].includes(g.key));
          const hiddenSlots = slots.filter((g) => !shownSlots.includes(g));
          const slotHour = (g) => ({ dawn: 5, morning: 8, lunch: 12, dinner: 19, night: 21 }[g.key] ?? nowHour());
          // 끼니 칸 + 는 그 칸 대표 시각, 맨 위 검색 알약은 "지금" 시각으로 연다(감사 #114 F1: 칸 시각이 남아 다음 입력이 엉뚱한 칸에 저장되던 문제).
          const openFood = (hour) => { setMealHour(hour); setFoodSheet(true); };
          const closeFoodSheet = () => { setFoodSheet(false); setPhotoMode(false); setPhotoResults(null); setPhotoPreview(null); setPhotoError(""); };
          const sumOf = (ms, k) => Math.round(ms.reduce((s, m) => s + m[k] * m.serving, 0));
          const dbRow = (f, key, onAdd, tone = "solid", badge = null) => (
            <div key={key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 4px", minHeight: 56 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 15, color: UI.text }}>{f.n}{badge}</span>
                <span style={{ display: "block", fontSize: 12, color: UI.muted, marginTop: 2, ...NUM }}>단 {f.p} · 탄 {f.c} · 지 {f.f} · {f.k} kcal</span>
              </span>
              <input type="number" step="0.1" min="0.1" placeholder="1" aria-label={`${f.n} 수량`} value={qty[key] || ""} onChange={e => setQty({ ...qty, [key]: e.target.value })} style={NUM_FIELD} />
              <IconButton icon="plus" label={`${f.n} 추가`} tone={tone} onClick={() => onAdd(qty[key] || "1")} />
            </div>
          );
          const srcLabel = (color, text) => <div style={{ fontSize: 12, color: UI.sub, margin: "16px 4px 4px", display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: color }} />{text}</div>;
          const summary = (
            <div className="bp-rise" style={rise(0)}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "0 4px" }}>
                <span style={NUM}><span style={{ fontSize: 40, fontWeight: 400, letterSpacing: "-0.03em", color: UI.text }}>{intakeK.toLocaleString()}</span><span style={{ fontSize: 14, color: UI.muted }}> kcal 섭취</span></span>
                <span style={{ fontSize: 13, color: dn.left < 0 ? UI.warn : UI.sub, ...NUM }}>{dn.left >= 0 ? `목표까지 ${dn.left.toLocaleString()}` : `${(-dn.left).toLocaleString()} 초과`}</span>
              </div>
              <div role="img" aria-label={`보정 섭취 ${dn.adj} / 목표 ${dn.t}`} style={{ height: 16, borderRadius: 8, background: UI.tile, marginTop: 12, overflow: "hidden" }}>
                <div style={{ width: `${Math.max(0, Math.min(100, (dn.adj / dn.t) * 100))}%`, height: "100%", borderRadius: 8, background: dn.left < 0 ? UI.warn : UI.text }} />
              </div>
              <div style={{ fontSize: 12, color: UI.muted, marginTop: 8, padding: "0 4px", ...NUM }}>보정 섭취 {dn.adj.toLocaleString()} / 목표 {dn.t.toLocaleString()} · {dn.status}</div>
              <button type="button" onClick={() => openFood(nowHour())} style={{ ...FIELD, height: 52, borderRadius: 26, background: UI.tile, color: UI.sub, display: "flex", alignItems: "center", gap: 12, marginTop: 20, cursor: "pointer", textAlign: "left" }}>
                <Icon name="search" />{user.isOwner ? "음식 검색 · 사진 · 직접 입력" : "음식 검색 · 직접 입력"}
              </button>
            </div>
          );
          const slotList = (
            <div className="bp-rise" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16, ...rise(1) }}>
              {shownSlots.map((g) => {
                if (!g.items.length) return (
                  <div key={g.key} role="button" tabIndex={0} onClick={() => openFood(slotHour(g))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFood(slotHour(g)); } }}
                    style={{ borderRadius: UI.radius.tile, padding: 16, display: "flex", alignItems: "center", gap: 16, border: `1.5px dashed ${UI.fill}`, cursor: "pointer" }}>
                    <span style={{ width: 52, height: 52, borderRadius: 26, background: UI.chip, color: UI.text, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name="plus" size={24} sw={2} /></span>
                    <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 600, color: UI.text }}>{g.name}</span><span style={{ display: "block", fontSize: 12, color: UI.sub, marginTop: 2 }}>아직 기록 없음</span></span>
                  </div>
                );
                const k = sumOf(g.items, "k");
                const open = !closedSlots[g.key];
                return (
                  <Tile key={g.key}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <button type="button" onClick={() => setClosedSlots({ ...closedSlots, [g.key]: open })} aria-expanded={open}
                        style={{ ...FIELD, height: "auto", padding: 0, background: "transparent", display: "flex", alignItems: "center", gap: 16, flex: 1, minWidth: 0, cursor: "pointer", textAlign: "left" }}>
                        <Ring value={k} max={intakeK || 1} size={52} stroke={6} label={`${g.name} 비중`}>
                          <span style={{ fontSize: 11, color: UI.sub, ...NUM }}>{intakeK ? Math.round((k / intakeK) * 100) : 0}%</span>
                        </Ring>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: "block", fontSize: 15, fontWeight: 600, color: UI.text }}>{g.name} <span style={{ fontSize: 12, color: UI.muted, fontWeight: 400 }}>{g.items.length}건</span></span>
                          <span style={{ display: "block", fontSize: 12, color: UI.muted, marginTop: 2, ...NUM }}>P{sumOf(g.items, "p")} C{sumOf(g.items, "c")} F{sumOf(g.items, "f")}</span>
                        </span>
                        <span style={{ fontSize: 18, fontWeight: 600, color: UI.text, ...NUM }}>{k.toLocaleString()}</span>
                      </button>
                      <IconButton icon="plus" label={`${g.name}에 넣기`} onClick={() => openFood(slotHour(g))} />
                    </div>
                    {open && (
                      <div style={{ marginTop: 12, borderTop: `1px solid ${UI.line}`, paddingTop: 4 }}>
                        {g.items.map((m) => (
                          <div key={m._idx}>
                            <div className="dbp-lp-item" {...lpMeal.bind(m._idx)} onClick={() => { if (!lpMeal.wasLongPress()) setEditMealIdx(m._idx); }}
                              style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 52, cursor: "pointer", borderRadius: 12, background: lpMeal.selectedIdx === m._idx ? UI.goldSoft : "transparent" }}>
                              <span style={{ width: 36, fontSize: 12, color: UI.muted, flexShrink: 0, ...NUM }}>{String(m.hour || 0).padStart(2, "0")}시</span>
                              <span style={{ flex: 1, minWidth: 0 }}>
                                <span style={{ display: "block", fontSize: 14, color: UI.text }}>{m.n}<span style={{ color: UI.muted, fontSize: 12, marginLeft: 4, ...NUM }}>×{m.serving}</span></span>
                                <span style={{ display: "block", fontSize: 11, color: UI.muted, marginTop: 2, ...NUM }}>P{Math.round(m.p * m.serving)} C{Math.round(m.c * m.serving)} F{Math.round(m.f * m.serving)}</span>
                              </span>
                              <span style={{ fontSize: 14, color: UI.text, ...NUM }}>{Math.round(m.k * m.serving)}</span>
                              <span style={{ color: UI.muted, display: "inline-flex" }}><Icon name="right" size={16} /></span>
                            </div>
                            {lpMeal.selectedIdx === m._idx && (
                              <LongPressActionBar onEdit={() => { lpMeal.clear(); setEditMealIdx(m._idx); }} onDelete={() => { lpMeal.clear(); removeMeal(m._idx); }} onCancel={lpMeal.clear} />
                            )}
                          </div>
                        ))}
                        <div style={{ fontSize: 11, color: UI.muted, marginTop: 4 }}>누르면 수정 · 꾹 눌러서 수정/삭제</div>
                      </div>
                    )}
                  </Tile>
                );
              })}
              {hiddenSlots.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {hiddenSlots.map((g) => <PillButton key={g.key} tone="soft" size="sm" onClick={() => openFood(slotHour(g))} style={{ background: UI.tile, color: UI.sub }}><Icon name="plus" size={14} />{g.name}에 넣기</PillButton>)}
                </div>
              )}
            </div>
          );
          const insights = (
            <div className="bp-rise" style={rise(2)}>
              <NextMealTip totals={totals} meals={meals} nowHour={nowHour()} tP={HOME_TARGETS.p} tC={adjustedC} tK={effectiveTargetK} />
              {/* 머리말은 아래 막대와 같은 조건(탄단지 열량 합 > 0)일 때만 — kcal 만 있는 음식만 적은 날 머리말만 뜨던 것(감사 #114 F4) */}
              {totals.p * 4 + totals.c * 4 + totals.f * 9 > 0 && <SectionHeader right="열량 비율 / 목표" style={{ paddingTop: 20 }}>오늘 구성</SectionHeader>}
              <MacroRatioBar totals={totals} targets={HOME_TARGETS} />
              {meals.length > 0 && <SectionHeader right="kcal · 단백질" style={{ paddingTop: 20 }}>시간대</SectionHeader>}
              <IntakeRhythm meals={meals} />
              <SectionHeader style={{ paddingTop: 20 }}>기간</SectionHeader>
              <CalorieBandChart allDays={allDays} targetsByMode={targetsByMode} mode={mode} dayTargets={dayTargets} />
            </div>
          );
          return (
            <div style={{ color: UI.text, ...(landscape ? { maxWidth: 960, margin: "0 auto" } : null) }}>
              <div style={landscape ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, alignItems: "start" } : undefined}>
                <div>{summary}{slotList}</div>
                <div style={landscape ? undefined : { marginTop: 32 }}>{insights}</div>
              </div>

              {/* 음식 넣기 시트 — 옛 입력 영역 전체(동작 동일) */}
              <ErrorBoundary name="음식 넣기" open={foodSheet} onClose={closeFoodSheet} render={() => (
              <Sheet open={foodSheet} onClose={closeFoodSheet} title={photoMode ? "사진으로 넣기" : "음식 넣기"}>
                <div style={{ fontSize: 12, color: UI.muted, margin: "-8px 4px 12px", ...NUM }}>오늘 {meals.length}건 · {intakeK.toLocaleString()} kcal</div>
                {/* 시간 선택 (먼저) */}
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, color: UI.sub, flexShrink: 0 }}>식사 시간</span>
                  <select value={mealHour} onChange={e => setMealHour(parseInt(e.target.value))} aria-label="식사 시간" style={{ ...FIELD, flex: 1, height: 44, ...NUM }}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>{String(h).padStart(2, "0")}:00 {periodOf(h).name}</option>
                    ))}
                  </select>
                  <PillButton tone="soft" onClick={() => setMealHour(nowHour())} style={{ color: UI.sub }}>지금</PillButton>
                </div>

                {/* 검색 + 카메라 */}
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <input type="text" placeholder="음식 검색... (예: 앤티앤스 프레즐 1개)" aria-label="음식 검색" value={search} onChange={e => { setSearch(e.target.value); setAiResult(null); setAiError(""); }} style={{ ...FIELD, flex: 1 }} />
                  {/* AI 분석(글·사진)은 운영자에게만 — 요금이 운영자에게 나간다 */}
                  {user.isOwner && <IconButton icon="camera" label="사진으로 넣기" tone="solid" size={48} onClick={() => document.getElementById("photoInput").click()} />}
                </div>
                {user.isOwner && aiQueryHint(search) && <div role="status" data-ai-hint="food" style={{ fontSize: 12, color: UI.warn, marginTop: 6 }}>{aiQueryHint(search)}</div>}

                {/* 사진 분석 모드 */}
                {photoMode && (
                  <div style={{ marginTop: 16 }}>
                    {photoPreview && (
                      <div style={{ display: "flex", gap: 12, marginBottom: 12, alignItems: "center" }}>
                        <img src={photoPreview} alt="음식 사진" style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 16, background: UI.chip }} />
                        <div style={{ display: "flex", gap: 8 }}>
                          <PillButton tone="soft" size="sm" onClick={() => document.getElementById("photoInput").click()}>다시 촬영</PillButton>
                          <PillButton tone="ghost" size="sm" onClick={() => { setPhotoMode(false); setPhotoResults(null); setPhotoPreview(null); setPhotoError(""); }}>취소</PillButton>
                        </div>
                      </div>
                    )}
                    {photoLoading && (
                      <div style={{ textAlign: "center", padding: "24px 0" }}>
                        <div style={{ fontSize: 14, color: UI.text, fontWeight: 500, marginBottom: 6 }}>음식을 분석하고 있어요...</div>
                        <div style={{ fontSize: 12, color: UI.muted }}>음식 인식 + 영양소 계산 중</div>
                      </div>
                    )}
                    {photoError && (
                      <div style={{ background: "rgba(229,72,77,0.12)", borderRadius: 16, padding: 16, marginBottom: 8 }}>
                        <div style={{ fontSize: 13, color: UI.warn }}>{photoError}</div>
                        <button type="button" onClick={() => document.getElementById("photoInput").click()} style={{ ...FIELD, height: "auto", padding: 0, background: "transparent", color: UI.sub, fontSize: 12, marginTop: 8, cursor: "pointer", textAlign: "left", textDecoration: "underline" }}>다른 사진으로 다시 시도</button>
                      </div>
                    )}
                    {photoResults && photoResults.length > 0 && (
                      <div>
                        <div style={{ fontSize: 13, color: UI.sub, marginBottom: 8 }}>{photoResults.length}개 인식 — 추가할 항목을 선택하세요</div>
                        {photoResults.map((f, i) => {
                          const grams = f.adjG ?? f.g ?? 100;
                          const p = f.adjP ?? f.p, c = f.adjC ?? f.c, fat = f.adjF ?? f.f, k = f.adjK ?? f.k;
                          return (
                            <div key={i} style={{ padding: "8px 4px", opacity: f.checked ? 1 : 0.45 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                <button type="button" onClick={() => togglePhotoCheck(i)} aria-pressed={!!f.checked} aria-label={`${f.n} 선택`}
                                  style={{ width: 28, height: 28, borderRadius: 14, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", boxShadow: f.checked ? "none" : `inset 0 0 0 1.5px ${UI.muted}`, background: f.checked ? UI.gold : "transparent", color: UI.bg, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, padding: 0 }}>
                                  {f.checked && <Icon name="check" size={16} sw={2} />}
                                </button>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span style={{ fontSize: 15, color: UI.text }}>{f.n}</span><span style={{ fontSize: 13, color: UI.text, ...NUM }}>{k}kcal</span></span>
                                  <span style={{ display: "block", fontSize: 12, color: UI.muted, marginTop: 2, ...NUM }}>단 {p}g · 탄 {c}g · 지 {fat}g</span>
                                </span>
                              </div>
                              {f.checked && (
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, marginLeft: 40 }}>
                                  <span style={{ fontSize: 12, color: UI.muted }}>중량</span>
                                  <span style={{ display: "inline-flex", alignItems: "center", height: 40, borderRadius: 20, background: UI.chip, ...NUM }}>
                                    <button type="button" aria-label="10g 줄이기" onClick={() => adjustPhotoWeight(i, Math.max(10, grams - 10))} style={{ width: 40, height: 40, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", background: "none", color: UI.sub, fontSize: 20, cursor: "pointer" }}>−</button>
                                    <span style={{ minWidth: 48, textAlign: "center", fontSize: 14, color: UI.text }}>{grams}g</span>
                                    <button type="button" aria-label="10g 늘리기" onClick={() => adjustPhotoWeight(i, grams + 10)} style={{ width: 40, height: 40, borderTop: "none", borderRight: "none", borderBottom: "none", borderLeft: "none", background: "none", color: UI.sub, fontSize: 20, cursor: "pointer" }}>+</button>
                                  </span>
                                  <span style={{ fontSize: 11, color: UI.muted }}>AI 추정</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, padding: "8px 4px 0", borderTop: `1px solid ${UI.line}` }}>
                          <span style={{ fontSize: 12, color: UI.sub }}>선택 합계</span>
                          <span style={{ fontSize: 14, color: UI.text, fontWeight: 500, ...NUM }}>{photoResults.filter(f => f.checked).reduce((s, f) => s + (f.adjK ?? f.k), 0)}kcal</span>
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                          <PillButton tone="soft" onClick={() => { setPhotoMode(false); setPhotoResults(null); setPhotoPreview(null); }} style={{ flex: 1, height: 52, borderRadius: 26 }}>취소</PillButton>
                          <PillButton tone="gold" onClick={addPhotoMeals} disabled={!photoResults.some(f => f.checked)} style={{ flex: 2, height: 52, borderRadius: 26, opacity: photoResults.some(f => f.checked) ? 1 : 0.4, cursor: photoResults.some(f => f.checked) ? "pointer" : "not-allowed" }}>
                            {photoResults.filter(f => f.checked).length}개 추가 ({photoResults.filter(f => f.checked).reduce((s, f) => s + (f.adjK ?? f.k), 0)}kcal)
                          </PillButton>
                        </div>
                        <div style={{ fontSize: 11, color: UI.muted, textAlign: "center", marginTop: 8 }}>중량은 AI 추정값입니다. −/+ 버튼으로 수정하세요</div>
                      </div>
                    )}
                  </div>
                )}

                {!photoMode && <div>
                  {/* 1단계: 로컬 DB */}
                  {filteredFoods.length > 0 && (<>
                    {srcLabel("#5a9e6f", `내 DB (${filteredFoods.length})`)}
                    {filteredFoods.map((f, i) => dbRow(f, i, (q) => addMeal(f, q)))}
                  </>)}
                  {/* 2단계: 공용 DB */}
                  {filteredShared.length > 0 && (<>
                    {srcLabel(UI.gold, `공용 DB (${filteredShared.length})`)}
                    {filteredShared.map((f, i) => dbRow(f, "s" + i, (q) => addMeal(f, q), "gold", f.source === "ai" ? <span style={{ fontSize: 11, color: UI.gold, marginLeft: 6 }}>AI</span> : null))}
                  </>)}
                  {/* 3단계: AI 분석 */}
                  {search.trim() && filteredFoods.length === 0 && filteredShared.length === 0 && !aiResult && (
                    <div style={{ textAlign: "center", padding: "16px 0 0" }}>
                      <div style={{ fontSize: 13, color: UI.muted, marginBottom: 12 }}>{user.isOwner ? "DB에서 찾을 수 없습니다" : "목록에 없으면 직접 추가해 주세요"}</div>
                      {user.isOwner && <PillButton tone="soft" onClick={() => analyzeFood(search.trim())} disabled={aiLoading} style={{ width: "100%", color: aiLoading ? UI.muted : UI.gold, cursor: aiLoading ? "wait" : "pointer" }}>
                        {aiLoading ? "AI 분석 중..." : `"${search.trim()}" AI 분석`}
                      </PillButton>}
                      {aiError && <div style={{ fontSize: 12, color: UI.warn, marginTop: 8 }}>{aiError}</div>}
                    </div>
                  )}
                  {/* 검색 결과가 있어도 원하는 게 없으면 AI 분석 */}
                  {user.isOwner && search.trim() && (filteredFoods.length > 0 || filteredShared.length > 0) && !aiResult && (
                    <PillButton tone="soft" onClick={() => analyzeFood(search.trim())} disabled={aiLoading} style={{ width: "100%", marginTop: 12, color: UI.gold, cursor: aiLoading ? "wait" : "pointer" }}>
                      {aiLoading ? "분석 중..." : "원하는 음식이 없나요? AI 분석"}
                    </PillButton>
                  )}
                  {/* AI 분석 결과 */}
                  {aiResult && (<>
                    {srcLabel(UI.gold, "AI 분석 결과")}
                    {dbRow(aiResult, "ai", (q) => addMealFromAI(aiResult, q), "gold")}
                    <div style={{ fontSize: 11, color: UI.muted, padding: "0 4px" }}>공용 DB에 자동 저장됩니다</div>
                  </>)}
                  {/* 직접 추가 */}
                  {search.trim() && !aiLoading && (
                    <PillButton tone="soft" onClick={() => setShowAddFood(true)} style={{ width: "100%", marginTop: 8, color: UI.sub }}>직접 입력하기</PillButton>
                  )}

                  {/* 이전 기록 가져오기 — 검색어가 없을 때 */}
                  {!search.trim() && yesterdayData.meals.length > 0 && (<>
                    <FieldLabel>어제 먹은 것</FieldLabel>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {[...new Map(yesterdayData.meals.map(m => [m.n + "_" + m.serving, m])).values()].map((m, i) => (
                        <PillButton key={i} tone="soft" size="sm" onClick={() => copyMealFromYesterday(m)} style={{ height: 36, borderRadius: 18 }}>
                          {m.n}{m.serving !== 1 ? ` ×${m.serving}` : ""}<span style={{ color: UI.muted, display: "inline-flex" }}><Icon name="plus" size={14} /></span>
                        </PillButton>
                      ))}
                    </div>
                  </>)}
                  {!search.trim() && (yesterdayData.meals.length > 0 || hasDietCopySrc) && (
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      {yesterdayData.meals.length > 0 && <PillButton tone="soft" onClick={copyAllMealsFromYesterday} title="어제 식단 전체 복사" style={{ flex: 1 }}>어제 전체 가져오기</PillButton>}
                      {hasDietCopySrc && <PillButton tone="soft" onClick={() => openDateCopy("diet")} style={{ flex: 1 }}><Icon name="calendar" size={16} />날짜 골라 가져오기</PillButton>}
                    </div>
                  )}
                </div>}
              </Sheet>
              )} />
            </div>
          );
        }} />}

        {/* EXERCISE — "3 일주일 링"(R3). 주인공은 최근 7일 링과 연속 일수(WorkoutStamp).
            입력(시간·검색·AI 강도·직접 입력·어제/날짜 가져오기)은 아래 시트로, 핸들러·저장 그대로.
            가로: [링·오늘 운동 | 살펴보기] 2컬럼 */}
        {tab === "exercise" && <ErrorBoundary key="exercise" name="운동" resetKey={date} render={() => {
          const exMinTotal = exercises.reduce((s, e) => s + (e.duration || 0), 0);
          const exRow = (e, key, onAdd, tone = "solid", badge = null, sub = null) => (
            <div key={key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 4px", minHeight: 56 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 15, color: UI.text }}>{e.n}{badge}</span>
                <span style={{ display: "block", fontSize: 12, color: UI.muted, marginTop: 2, ...NUM }}>{sub || <>MET {e.m}{e.memo ? ` · ${e.memo}` : ""}</>}</span>
              </span>
              <input type="number" min="5" step="5" placeholder="30" aria-label={`${e.n} 시간(분)`} value={exMin[key] || ""} onChange={ev => setExMin({ ...exMin, [key]: ev.target.value })} style={NUM_FIELD} />
              <span style={{ fontSize: 12, color: UI.muted }}>분</span>
              <IconButton icon="plus" label={`${e.n} 추가`} tone={tone} onClick={() => onAdd(exMin[key] || "30")} />
            </div>
          );
          const srcLabel = (color, text) => <div style={{ fontSize: 12, color: UI.sub, margin: "16px 4px 4px", display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: color }} />{text}</div>;
          const main = (
            <div>
              <div className="bp-rise" style={rise(0)}>
                <WorkoutStamp date={date} exercises={exercises} exTotal={exTotal} allDays={allDays} todayStr={today()} />
              </div>
              <PillButton tone="gold" onClick={() => setExSheet(true)} style={{ width: "100%", height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600, marginTop: 4 }}><Icon name="plus" sw={2} />운동 넣기</PillButton>
              <div className="bp-rise" style={{ marginTop: 32, ...rise(1) }}>
                <SectionHeader right={`${exMinTotal}분 · 소모 ${exTotal.toLocaleString()} kcal`}>오늘 운동</SectionHeader>
                <ExerciseList exercises={exercises} onOpen={(id) => setEditEx({ date, id })} onDelete={(id) => removeExercise(indexOfItem(exercises, id))} />
              </div>
            </div>
          );
          const insights = (
            <div className="bp-rise" style={rise(2)}>
              {exercises.length > 0 && <SectionHeader right="kcal · 분">오늘 시간대</SectionHeader>}
              <ExerciseRhythm exercises={exercises} />
              <SectionHeader style={{ paddingTop: exercises.length ? 20 : 0 }}>요일별</SectionHeader>
              <WeekdayRadar allDays={allDays} />
            </div>
          );
          return (
            <div style={{ color: UI.text, ...(landscape ? { maxWidth: 960, margin: "0 auto" } : null) }}>
              <div style={landscape ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, alignItems: "start" } : undefined}>
                {main}
                <div style={landscape ? undefined : { marginTop: 32 }}>{insights}</div>
              </div>

              {/* 운동 넣기 시트 — 옛 입력 영역 전체(동작 동일) */}
              <ErrorBoundary name="운동 넣기" open={exSheet} onClose={() => setExSheet(false)} render={() => (
              <Sheet open={exSheet} onClose={() => setExSheet(false)} title="운동 넣기">
                <div style={{ fontSize: 12, color: UI.muted, margin: "-8px 4px 12px", ...NUM }}>오늘 {exercises.length}건 · {exMinTotal}분 · 소모 {exTotal.toLocaleString()} kcal</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, color: UI.sub, flexShrink: 0 }}>운동 시간</span>
                  <select value={exHour} onChange={e => setExHour(parseInt(e.target.value))} aria-label="운동 시간" style={{ ...FIELD, flex: 1, height: 44, ...NUM }}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>{String(h).padStart(2, "0")}:00 {periodOf(h).name}</option>
                    ))}
                  </select>
                  <PillButton tone="soft" onClick={() => setExHour(nowHour())} style={{ color: UI.sub }}>지금</PillButton>
                </div>
                <input type="text" placeholder="운동 검색..." aria-label="운동 검색" value={exSearch} onChange={e => setExSearch(e.target.value)} style={{ ...FIELD, marginTop: 12 }} />
                {user.isOwner && aiQueryHint(exSearch) && <div role="status" data-ai-hint="exercise" style={{ fontSize: 12, color: UI.warn, marginTop: 6 }}>{aiQueryHint(exSearch)}</div>}

                {filteredEx.length > 0 && (<>
                  {srcLabel("#5a9e6f", `내 DB (${filteredEx.length})`)}
                  {filteredEx.map((e, i) => exRow(e, "db_" + i, (m) => addExercise(e, m)))}
                </>)}
                {filteredSharedEx.length > 0 && (<>
                  {srcLabel(UI.gold, `공용 DB (${filteredSharedEx.length})`)}
                  {filteredSharedEx.map((e, i) => exRow(e, "sh_" + i, (m) => addExercise(e, m), "solid", e.source === "ai" ? <span style={{ fontSize: 11, color: UI.gold, marginLeft: 6 }}>AI</span> : null))}
                </>)}
                {exSearch.trim() && filteredEx.length === 0 && filteredSharedEx.length === 0 && !aiExResults && (
                  <div style={{ textAlign: "center", padding: "16px 0 0" }}>
                    <div style={{ fontSize: 13, color: UI.muted, marginBottom: 12 }}>{user.isOwner ? "DB에서 찾을 수 없습니다" : "목록에 없으면 직접 추가해 주세요"}</div>
                    {user.isOwner && <PillButton tone="soft" onClick={() => analyzeExercise(exSearch.trim())} disabled={aiExLoading} style={{ width: "100%", color: aiExLoading ? UI.muted : UI.gold, cursor: aiExLoading ? "wait" : "pointer" }}>
                      {aiExLoading ? "AI 분석 중..." : `"${exSearch.trim()}" AI 분석`}
                    </PillButton>}
                    {aiExError && <div style={{ fontSize: 12, color: UI.warn, marginTop: 8 }}>{aiExError}</div>}
                  </div>
                )}
                {user.isOwner && exSearch.trim() && (filteredEx.length > 0 || filteredSharedEx.length > 0) && !aiExResults && (
                  <PillButton tone="soft" onClick={() => analyzeExercise(exSearch.trim())} disabled={aiExLoading} style={{ width: "100%", marginTop: 12, color: UI.gold, cursor: aiExLoading ? "wait" : "pointer" }}>
                    {aiExLoading ? "분석 중..." : "원하는 운동이 없나요? AI 분석"}
                  </PillButton>
                )}
                {aiExResults && (<>
                  {srcLabel(UI.gold, `AI 분석 결과 (${aiExResults.length}개 강도)`)}
                  {aiExResults.map((ex, i) => exRow(ex, "ai_" + i, (m) => { addExerciseFromAI(ex, m); setAiExResults(null); }, "gold", null,
                    <>MET {ex.m} · 30분 시 약 {Math.round((ex.m * TARGETS.weight * 30) / 60)}kcal{ex.memo ? ` · ${ex.memo}` : ""}</>))}
                  <div style={{ fontSize: 11, color: UI.muted, padding: "0 4px" }}>선택한 운동이 공용 DB에 자동 저장됩니다</div>
                </>)}
                {exSearch.trim() && !aiExLoading && (
                  <PillButton tone="soft" onClick={() => setShowAddEx(true)} style={{ width: "100%", marginTop: 8, color: UI.sub }}>직접 입력하기</PillButton>
                )}

                {!exSearch.trim() && yesterdayData.exercises.length > 0 && (<>
                  <FieldLabel>어제 운동</FieldLabel>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {yesterdayData.exercises.map((e, i) => (
                      <PillButton key={i} tone="soft" size="sm" onClick={() => copyExFromYesterday(e)} style={{ height: 36, borderRadius: 18 }}>
                        {e.n} {e.duration}분<span style={{ color: UI.muted, display: "inline-flex" }}><Icon name="plus" size={14} /></span>
                      </PillButton>
                    ))}
                  </div>
                </>)}
                {!exSearch.trim() && (yesterdayData.exercises.length > 0 || hasExCopySrc) && (
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    {yesterdayData.exercises.length > 0 && <PillButton tone="soft" onClick={copyAllExFromYesterday} title="어제 운동 전체 복사" style={{ flex: 1 }}>어제 전체 가져오기</PillButton>}
                    {hasExCopySrc && <PillButton tone="soft" onClick={() => openDateCopy("exercise")} style={{ flex: 1 }}><Icon name="calendar" size={16} />날짜 골라 가져오기</PillButton>}
                  </div>
                )}
              </Sheet>
              )} />
            </div>
          );
        }} />}

        {/* 가로모드 폭 캡(홈과 동일 960) — 초광폭 창에서 히어로 차트·2컬럼 카드 무제한 확장 방지 */}
        {tab === "body" && <ErrorBoundary key="body" name="체성분" resetKey={date} render={() => <div style={landscape ? { maxWidth: 960, margin: "0 auto" } : undefined}><BodyTab bodyLog={bodyLog} addBody={addBody} date={date} onEditBody={editBody} onDeleteBody={deleteBody} user={user} goals={goals} onSaveGoals={saveGoals} allDays={allDays} bodyDrafts={bodyDrafts} onConfirmDraft={confirmBodyDraft} onDiscardDraft={discardBodyDraft} /></div>} />}
        {tab === "stats" && <ErrorBoundary key="stats" name="통계" resetKey={date} render={() => <div style={landscape ? { maxWidth: 960, margin: "0 auto" } : undefined}><StatsTab bodyLog={bodyLog} allDays={allDays} goals={goals} onSaveGoals={saveGoals} user={user} appTargets={TARGETS} targetsByMode={targetsByMode} dayTargets={dayTargets} mode={mode} appAdjust={appAdjust} tdeeHistory={tdeeHistory} /></div>} />}
      </div>

      {/* Nav — 세로: 떠 있는 알약 탭 메뉴 / 가로: 좌측 세로 레일 (같은 탭 목록, 표시만 분기) */}
      {landscape ? (
        <nav aria-label="탭" style={{ position: "fixed", left: 0, top: 0, bottom: 0, width: 68, background: UI.bg, borderRight: `1px solid ${UI.line}`, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 4, zIndex: 10 }}>
          {NAV_TABS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} style={railStyle(k)}><Icon name={navIcon[k]} />{l}</button>
          ))}
        </nav>
      ) : (
        <nav aria-label="탭" style={{ position: "fixed", left: 0, right: 0, bottom: "calc(16px + env(safe-area-inset-bottom, 0px))", display: "flex", justifyContent: "center", zIndex: 10, pointerEvents: "none" }}>
          <div style={{ display: "flex", gap: 4, padding: 4, borderRadius: 26, background: "rgba(34,32,28,0.96)", border: `1px solid ${UI.line}`, boxShadow: "0 8px 24px rgba(0,0,0,0.35)", pointerEvents: "auto" }}>
            {NAV_TABS.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} style={tabStyle(k)}>
                <Icon name={navIcon[k]} />{tab === k ? l : <span style={srOnly}>{l}</span>}
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* 사진 입력 — 시트가 닫혀 있어도 분석 결과를 받을 수 있게 늘 붙여 둔다 */}
      {/* capture 를 빼서 카메라·앨범 중 고를 수 있게(코드 검수 #17 — 예전에는 카메라로만 열릴 수 있었다) */}
      {user.isOwner && <input type="file" accept="image/*" id="photoInput" style={{ display: "none" }}
        onChange={e => { if (e.target.files[0]) { analyzePhoto(e.target.files[0]); e.target.value = ""; } }} />}

      {/* Modals */}
      <ErrorBoundary name="새 음식 추가" open={showAddFood} onClose={() => setShowAddFood(false)} render={() => (
      <Modal open={showAddFood} onClose={() => setShowAddFood(false)} title="새 음식 추가">
        <AddFoodForm initialName={search} onSave={saveCustomFood} onCancel={() => setShowAddFood(false)} />
      </Modal>
      )} />
      <ErrorBoundary name="새 운동 추가" open={showAddEx} onClose={() => setShowAddEx(false)} render={() => (
      <Modal open={showAddEx} onClose={() => setShowAddEx(false)} title="새 운동 추가">
        <AddExForm initialName={exSearch} onSave={saveCustomEx} onCancel={() => setShowAddEx(false)} weight={TARGETS.weight} />
      </Modal>
      )} />
      <ErrorBoundary name="컨디션 기록" open={showHealth} onClose={() => setShowHealth(false)} render={() => (
      <Modal open={showHealth} onClose={() => setShowHealth(false)} title="🩹 컨디션 기록">
        <HealthEvents events={healthEvents} onChange={saveHealthEvents} todayStr={today()} />
      </Modal>
      )} />
      {/* 고장 안내를 닫으면 첫 메뉴로 되돌린다 — 고장 난 메뉴가 그대로면 다시 열 때마다 막혀 백업도 못 한다 */}
      <ErrorBoundary name="설정" open={showManage} onClose={() => { setShowManage(false); setManageTab("freq"); }} render={() => (
      <Modal open={showManage} onClose={() => setShowManage(false)} title="설정 / 데이터">
        <div role="group" aria-label="설정 메뉴" style={{ display: "flex", gap: 4, marginBottom: 16, padding: 4, borderRadius: 22, background: UI.chip }}>
          <button type="button" aria-pressed={manageTab === "goal"} onClick={() => setManageTab("goal")} style={{ flex: 1, minWidth: 0, height: 36, padding: "0 4px", fontSize: UI.fs.md, fontWeight: manageTab === "goal" ? 600 : 500, fontFamily: "inherit", background: manageTab === "goal" ? UI.text : "transparent", color: manageTab === "goal" ? UI.bg : UI.sub, border: "none", borderRadius: 18, cursor: "pointer", whiteSpace: "nowrap" }}>목표</button>
          <button type="button" aria-pressed={manageTab === "freq"} onClick={() => setManageTab("freq")} style={{ flex: 1, minWidth: 0, height: 36, padding: "0 4px", fontSize: UI.fs.md, fontWeight: manageTab === "freq" ? 600 : 500, fontFamily: "inherit", background: manageTab === "freq" ? UI.text : "transparent", color: manageTab === "freq" ? UI.bg : UI.sub, border: "none", borderRadius: 18, cursor: "pointer", whiteSpace: "nowrap" }}>자주 사용</button>
          <button type="button" aria-pressed={manageTab === "food"} onClick={() => setManageTab("food")} style={{ flex: 1, minWidth: 0, height: 36, padding: "0 4px", fontSize: UI.fs.md, fontWeight: manageTab === "food" ? 600 : 500, fontFamily: "inherit", background: manageTab === "food" ? UI.text : "transparent", color: manageTab === "food" ? UI.bg : UI.sub, border: "none", borderRadius: 18, cursor: "pointer", whiteSpace: "nowrap" }}>내 DB</button>
          <button type="button" aria-pressed={manageTab === "data"} onClick={() => setManageTab("data")} style={{ flex: 1, minWidth: 0, height: 36, padding: "0 4px", fontSize: UI.fs.md, fontWeight: manageTab === "data" ? 600 : 500, fontFamily: "inherit", background: manageTab === "data" ? UI.text : "transparent", color: manageTab === "data" ? UI.bg : UI.sub, border: "none", borderRadius: 18, cursor: "pointer", whiteSpace: "nowrap" }}>데이터</button>
          <button type="button" aria-pressed={manageTab === "reminders"} onClick={() => setManageTab("reminders")} style={{ flex: 1, minWidth: 0, height: 36, padding: "0 4px", fontSize: UI.fs.md, fontWeight: manageTab === "reminders" ? 600 : 500, fontFamily: "inherit", background: manageTab === "reminders" ? UI.text : "transparent", color: manageTab === "reminders" ? UI.bg : UI.sub, border: "none", borderRadius: 18, cursor: "pointer", whiteSpace: "nowrap" }}>알림</button>
        </div>

        {/* 탭 0: 목표 모드 (감량/유지) */}
        {manageTab === "goal" && (() => {
          const TC = targetsByMode.cut, TM = targetsByMode.maintain;
          const opt = (key, on, label, t, sub, note) => (
            <div {...pressable(() => saveGoals({ ...goals, mode: key }))}
              style={{ display: "flex", gap: 12, alignItems: "flex-start", cursor: "pointer", padding: 14, marginBottom: 10,
                borderRadius: 14, background: on ? "rgba(212,175,55,0.07)" : "#211f1c",
                border: on ? "1.5px solid #5a9e6f" : "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ width: 18, height: 18, borderRadius: "50%", marginTop: 2, flexShrink: 0, border: `2px solid ${on ? "#d4af37" : "#857f73"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {on && <div style={{ width: 9, height: 9, borderRadius: "50%", background: "#d4af37" }} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 14, fontWeight: on ? 600 : 500, color: on ? "#d4af37" : "#efe9de" }}>{label}</span>
                  <span style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: on ? "#d4af37" : "#b0a99b" }}>목표 {t.k.toLocaleString()} kcal</span>
                </div>
                <div style={{ fontSize: 11, color: "#b0a99b", marginTop: 6, lineHeight: 1.5 }}>{sub}<br/>P {t.p} · C {t.c} · F {t.f} (휴식일 기준)</div>
                <div style={{ fontSize: 10, color: on ? "#d4af37" : "#d4af37", marginTop: 6 }}>{note}</div>
              </div>
            </div>
          );
          return (<>
            <div style={{ fontSize: 11, color: "#857f73", marginBottom: 10 }}>목표 모드 — 칼로리·매크로 계산 방식</div>
            {opt("cut", mode === "cut", "감량 모드", TC, friend ? `하루 소모보다 ${FRIEND_DEFICIT}kcal 적게 · 운동 50% 반영` : "기초적자 −175 · 운동 50% 반영", friend ? "기초대사량 아래로는 내려가지 않아요" : "평균 적자 ~400/일 · 주 약 0.37kg 감량")}
            {opt("maintain", mode === "maintain", "유지 모드", TM, "적자 0 · 운동 100% 반영", user.isOwner ? "에너지 균형 · 체중·근육 유지 (체지방 목표 도달 후)" : "에너지 균형 · 체중을 유지하고 싶을 때")}
            <div style={{ background: "#2e2b27", borderRadius: 10, padding: 12, marginTop: 4 }}>
              <div style={{ fontSize: 11, color: "#b0a99b", lineHeight: 1.6 }}>
                <b style={{ color: "#efe9de" }}>차이는 딱 두 가지</b><br/>
                ① 휴식일 적자 <span style={{ fontVariantNumeric: "tabular-nums", color: "#e5484d" }}>−{friend ? FRIEND_DEFICIT : 175}</span> → <span style={{ fontVariantNumeric: "tabular-nums", color: "#d4af37" }}>0</span><br/>
                ② 운동 반영 <span style={{ fontVariantNumeric: "tabular-nums", color: "#e5484d" }}>×0.5</span> → <span style={{ fontVariantNumeric: "tabular-nums", color: "#d4af37" }}>×1.0</span><br/>
                단백질 {friend ? FRIEND_PROTEIN : 2.2}g/kg · 지방 {friend ? FRIEND_FAT : 0.6}g/kg는 동일. 탄수가 자동으로 늘어납니다(+{TM.c - TC.c}g).
              </div>
              <div style={{ fontSize: 10, color: "#857f73", marginTop: 8, lineHeight: 1.5 }}>전환은 오늘부터 적용됩니다. 과거 기록은 그 날의 모드 그대로 판정돼요.</div>
              <div style={{ fontSize: 10, color: "#857f73", marginTop: 4, lineHeight: 1.5 }}>휴식일 도장은 감량 모드 전용 — 유지 모드에선 적용되지 않아요(유지 목표가 이미 더 여유). 도장은 보존되고, 감량 모드로 돌아오면 다시 적용됩니다.</div>
            </div>
            <div style={{ fontSize: 11, color: "#857f73", margin: "16px 0 10px" }}>실측 자동 보정</div>
            <AdaptiveTdeeCard estimate={tdeeEstimate} adaptiveOn={adaptiveOn} currentAdjust={appAdjust} proposal={adaptiveProposal} onToggle={setAdaptiveOn} onApply={applyAdaptive} onRevert={revertAdaptive} onSnooze={snoozeTdee} activity={friend ? FRIEND_ACTIVITY : undefined} />
          </>);
        })()}

        {/* 탭 1: 자주 사용 */}
        {manageTab === "freq" && (<>
          {freqData.foods.length > 0 ? (<>
            <div style={{ fontSize: 11, color: "#857f73", marginBottom: 6 }}>자주 먹는 음식 TOP {freqData.foods.length}</div>
            <div style={{ background: "#2e2b27", borderRadius: 10, marginBottom: 14 }}>
              {freqData.foods.map((f, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", padding: "8px 12px", borderBottom: i < freqData.foods.length - 1 ? "0.5px solid rgba(255,255,255,0.04)" : "none" }}>
                  <span style={{ fontSize: 11, color: i < 3 ? "#d4af37" : "#857f73", fontWeight: 600, minWidth: 20 }}>{i + 1}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, color: "#efe9de" }}>{f.n}</div>
                    <div style={{ fontSize: 10, color: "#857f73", fontVariantNumeric: "tabular-nums" }}>P{Math.round(f.p)} C{Math.round(f.c)} F{Math.round(f.f)} · {Math.round(f.k)}kcal</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 500, fontVariantNumeric: "tabular-nums", color: i < 3 ? "#d4af37" : "#857f73" }}>{f.count}회</span>
                </div>
              ))}
            </div>
          </>) : <div style={{ fontSize: 12, color: "#857f73", textAlign: "center", padding: 16 }}>식단 기록이 없습니다</div>}
          {freqData.exercises.length > 0 ? (<>
            <div style={{ fontSize: 11, color: "#857f73", marginBottom: 6 }}>자주 하는 운동 TOP {freqData.exercises.length}</div>
            <div style={{ background: "#2e2b27", borderRadius: 10 }}>
              {freqData.exercises.map((e, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", padding: "8px 12px", borderBottom: i < freqData.exercises.length - 1 ? "0.5px solid rgba(255,255,255,0.04)" : "none" }}>
                  <span style={{ fontSize: 11, color: i < 3 ? "#d4af37" : "#857f73", fontWeight: 600, minWidth: 20 }}>{i + 1}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, color: "#efe9de" }}>{e.n}</div>
                    <div style={{ fontSize: 10, color: "#857f73" }}>MET {e.m}</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 500, fontVariantNumeric: "tabular-nums", color: i < 3 ? "#d4af37" : "#857f73" }}>{e.count}회</span>
                </div>
              ))}
            </div>
          </>) : <div style={{ fontSize: 12, color: "#857f73", textAlign: "center", padding: 16 }}>운동 기록이 없습니다</div>}
          <div style={{ fontSize: 9, color: "#857f73", textAlign: "center", marginTop: 8 }}>전체 기록 기반 자동 집계</div>
        </>)}

        {/* 탭 2: 내 DB */}
        {manageTab === "food" && (<>
          <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
            {[
              { l: "기본", v: DEFAULT_FOODS.length, c: "#857f73" },
              { l: "직접 추가", v: customFoods.length, c: "#d4af37" },
              { l: "AI 분석", v: sharedFoods.filter(f => f.source === "ai").length, c: "#d4af37" }
            ].map((x, i) => (
              <div key={i} style={{ flex: 1, background: "#2e2b27", borderRadius: 8, padding: "6px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 9, color: x.c }}>{x.l}</div>
                <div style={{ fontSize: 16, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: x.c === "#857f73" ? "#efe9de" : x.c }}>{x.v}</div>
                <div style={{ fontSize: 9, color: "#857f73" }}>음식</div>
              </div>
            ))}
          </div>
          {customFoods.length > 0 && (<>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 11, color: "#d4af37" }}>직접 추가 ({customFoods.length})</span>
              <span style={{ fontSize: 9, color: "#857f73" }}>삭제 버튼으로 제거</span>
            </div>
            {customFoods.map((f, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "0.5px solid rgba(255,255,255,0.04)", fontSize: 13 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>{f.n}</div>
                  <div style={{ fontSize: 11, color: "#857f73", fontVariantNumeric: "tabular-nums" }}>P{f.p} C{f.c} F{f.f} · {f.k}kcal</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, background: "rgba(212,175,55,0.12)", color: "#d4af37" }}>직접</span>
                  <button onClick={() => deleteCustomFood(i)} style={{ padding: "4px 8px", background: "rgba(229,72,77,0.15)", border: "1px solid rgba(229,72,77,0.3)", borderRadius: 6, color: "#e5484d", fontSize: 10, cursor: "pointer" }}>삭제</button>
                </div>
              </div>
            ))}
          </>)}
          <div style={{ marginTop: 10, marginBottom: 10, height: 0.5, background: "rgba(255,255,255,0.06)" }} />
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 6 }}>운동 DB (기본 {DEFAULT_EX.length} + 직접 {customEx.length})</div>
          {customEx.length > 0 && customEx.map((e, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "0.5px solid rgba(255,255,255,0.04)", fontSize: 13 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500 }}>{e.n}</div>
                <div style={{ fontSize: 11, color: "#857f73" }}>MET {e.m}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 99, background: "rgba(212,175,55,0.12)", color: "#d4af37" }}>직접</span>
                <button onClick={() => deleteCustomEx(i)} style={{ padding: "4px 8px", background: "rgba(229,72,77,0.15)", border: "1px solid rgba(229,72,77,0.3)", borderRadius: 6, color: "#e5484d", fontSize: 10, cursor: "pointer" }}>삭제</button>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
            <button onClick={() => { setShowManage(false); setShowAddFood(true); }} style={{ flex: 1, padding: 10, background: "#d4af37", border: "none", borderRadius: 8, color: "#161513", fontSize: 12, fontWeight: 500, cursor: "pointer" }}>+ 음식 추가</button>
            <button onClick={() => { setShowManage(false); setShowAddEx(true); }} style={{ flex: 1, padding: 10, background: "#d4af37", border: "none", borderRadius: 8, color: "#161513", fontSize: 12, fontWeight: 500, cursor: "pointer" }}>+ 운동 추가</button>
          </div>
        </>)}

        {/* 탭 3: 데이터 */}
        {manageTab === "data" && (<>
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 8 }}>데이터 현황</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6, marginBottom: 14 }}>
            {[
              { l: "기록 일수", v: Object.keys(allDays).length, c: "#efe9de" },
              { l: "체성분", v: bodyLog.length, c: "#d4af37" },
              { l: "음식 DB", v: FOOD_DB.length, c: "#d4af37" },
              { l: "운동 DB", v: EX_DB.length, c: "#d4af37" }
            ].map((x, i) => (
              <div key={i} style={{ background: "#2e2b27", borderRadius: 8, padding: "8px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 16, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: x.c }}>{x.v}</div>
                <div style={{ fontSize: 8, color: "#857f73" }}>{x.l}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 8 }}>백업 / 내보내기</div>
          <div style={{ background: "#2e2b27", borderRadius: 10, marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>Firestore 동기화</div>
                {/* 코드 검수 #22: 예전엔 늘 "실시간 · 정상"이라고 적혀 있었다 — 실제 대기 건수로 보여 준다 */}
                <div style={{ fontSize: 10, color: syncStatus.ok ? "#d4af37" : "#c98a5b", marginTop: 2 }}>{syncStatus.text}</div>
              </div>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: syncStatus.ok ? "#d4af37" : "#c98a5b" }} />
            </div>
            <div {...pressable(exportJson)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)", cursor: "pointer" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>JSON 전체 백업</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>모든 기록·설정 포함(달린 길의 위치도) · 복원 가능한 유일한 형태</div>
              </div>
              <span style={{ fontSize: 12, color: "#d4af37" }}>💾</span>
            </div>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)", cursor: "pointer" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>JSON 복원 (가져오기)</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>백업 파일로 전체 되살리기 · 복원 전 안전본 자동 저장</div>
              </div>
              <span style={{ fontSize: 12, color: "#d4af37" }}>📂</span>
              <input type="file" accept=".json,application/json" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importJsonFile(f); }} />
            </label>
            <div {...pressable(doBackup)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)", cursor: "pointer" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>CSV 내보내기</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>엑셀 열람용 (복원 불가 · 백업 날짜에 안 셈)</div>
              </div>
              <span style={{ fontSize: 12, color: "#d4af37" }}>📥</span>
            </div>
            <ClaudeExport todayStr={today()} onResync={resyncAll}
              shareLink={goals.shareLink || null}
              onShareLinkChange={(link) => saveGoals({ ...goals, shareLink: link })}
              state={{ allDays, bodyLog, goals, user, mode, targets: TARGETS, targetsByMode, dayTargets, appAdjust, tdeeHistory, healthEvents }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>마지막 백업</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>{lastBackup ? `${backupDaysAgo}일 전 · ${lastBackup}` : "없음"}</div>
              </div>
              <div {...pressable(() => { exportJson(); setShowManage(false); })} style={{ background: "#d4af37", borderRadius: 6, padding: "4px 10px", fontSize: 11, color: "#161513", fontWeight: 500, cursor: "pointer" }}>백업</div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: "#857f73", marginBottom: 8 }}>데이터 관리</div>
          <div style={{ background: "#2e2b27", borderRadius: 10 }}>
            {/* localStorage만 지우면 Firestore 사본이 다음 동기화에 그대로 되살아난다 —
                "정리했는데 옛 분석이 그대로"가 된다(감사 R-26). 서버 사본까지 지운다.
                오프라인이면 서버 삭제가 실패하므로 조용히 성공했다고 하지 않는다. */}
            <div {...pressable(async () => {
              const uid = myUid;
              try { localStorage.removeItem("dt_" + uid + "_body-coaching"); } catch { /* 저장소 접근 불가 */ }
              const ok = await store.delete("body-coaching");   // 체성분 탭은 재진입 시 다시 읽으므로 별도 상태 초기화 불필요
              alert(ok ? "AI 코칭 캐시가 초기화되었습니다."
                       : "이 기기에서는 지웠어요. 서버 사본은 지우지 못했으니(오프라인일 수 있어요) 온라인에서 다시 시도해주세요.");
            })} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", cursor: "pointer" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>AI 분석 캐시 정리</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>AI 코칭 캐시 삭제 (재분석 유도)</div>
              </div>
              <span style={{ fontSize: 11, color: "#857f73" }}>→</span>
            </div>
            {/* 자동 유입분 기간 일괄 삭제 (감사 R-19) — 미리보기 → 안전본 → 확인 → 삭제 */}
            {user.isOwner && <div {...pressable(() => setBulkRange(bulkRange ? null : { start: shiftDays(today(), -13), end: today() }))}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderTop: "0.5px solid rgba(255,255,255,0.04)", cursor: "pointer" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>자동 수신분 일괄 삭제</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>기간을 골라 ⌚·인바디 자동 수신분만 제거 (손입력은 유지)</div>
              </div>
              <span style={{ fontSize: 11, color: "#857f73" }}>{bulkRange ? "▲" : "→"}</span>
            </div>}
            {bulkRange && (
              <div style={{ padding: "0 12px 12px", borderTop: "0.5px solid rgba(255,255,255,0.04)" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
                  <input type="date" value={bulkRange.start} max={bulkRange.end}
                    onChange={(e) => setBulkRange({ ...bulkRange, start: e.target.value })}
                    style={{ flex: 1, background: "#211f1c", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#efe9de", fontSize: 12, padding: "8px 10px" }} />
                  <span style={{ color: "#857f73", fontSize: 11 }}>~</span>
                  <input type="date" value={bulkRange.end} min={bulkRange.start} max={today()}
                    onChange={(e) => setBulkRange({ ...bulkRange, end: e.target.value })}
                    style={{ flex: 1, background: "#211f1c", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#efe9de", fontSize: 12, padding: "8px 10px" }} />
                </div>
                {/* 지우기 전에 무엇이 지워지는지 정확히 보여준다 — 파괴적 동작의 최소 예의 */}
                <div style={{ fontSize: 11, color: "#b0a99b", marginTop: 9, lineHeight: 1.6 }}>
                  이 기간의 자동 수신분: <b style={{ color: "#efe9de" }}>운동 {bulkPlan?.counts.exercises ?? 0}건</b> ·
                  {" "}<b style={{ color: "#efe9de" }}>체성분 {bulkPlan?.counts.bodyRecords ?? 0}건</b> ·
                  {" "}<b style={{ color: "#efe9de" }}>초안 {bulkPlan?.counts.drafts ?? 0}건</b>
                </div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 5, lineHeight: 1.5 }}>
                  손으로 입력한 기록은 지우지 않아요. 지우기 직전에 <b style={{ color: "#b0a99b" }}>안전본(JSON)</b>을 자동으로 내려받습니다 — 되돌리려면 그 파일을 복원하세요.
                </div>
                <button onClick={runBulkDelete}
                  style={{ width: "100%", marginTop: 10, padding: 11, borderRadius: 10, fontSize: 12.5, fontWeight: 600, background: "rgba(229,72,77,0.14)", color: "#e5484d", border: "1px solid rgba(229,72,77,0.4)", cursor: "pointer" }}>
                  선택 기간의 자동 수신분 삭제
                </button>
              </div>
            )}
          </div>
          {/* 자동 가져오기(워치 → 검문소 → 사서함) 관측 카드 — 컷오버·최근 수신 5건. 서버가 1인용이라 운영자에게만 */}
          {user.isOwner && (<>
          <div style={{ fontSize: 11, color: "#857f73", margin: "14px 0 8px" }}>자동 가져오기 (애플워치)</div>
          <div style={{ background: "#2e2b27", borderRadius: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>⌚ 워치 운동 자동 수신</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>
                  {importInfo === null ? "상태 미확인 — '지금 확인'을 눌러 주세요"
                    : importInfo.enabled ? `켜짐 · 컷오버 ${importInfo.cutover || "-"} 이후 운동만 수신`
                    : "꺼짐 — 서버 환경변수 설정 필요 (docs/shortcut-recipe.md)"}
                </div>
              </div>
              {/* 진행 중 가드 — 없으면 연타가 동시 요청을 만들고, force는 스로틀을 건너뛰므로
                  그대로 인바디 로그인 시도가 겹친다(감사 R-12). 체성분 카드와 동일 동작. */}
              <div {...pressable(() => { if (!syncingImports) syncImports({ force: true }); })} style={{ background: "#2f2f2f", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "4px 10px", fontSize: 11, color: syncingImports ? "#857f73" : "#efe9de", cursor: syncingImports ? "default" : "pointer", flexShrink: 0 }}>{syncingImports ? "확인 중…" : "지금 확인"}</div>
            </div>
            {(importInfo?.log || []).slice(0, 5).map((g, i, arr) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 12px", borderBottom: i < arr.length - 1 ? "0.5px solid rgba(255,255,255,0.04)" : "none", fontSize: 10, fontVariantNumeric: "tabular-nums", color: "#b0a99b", flexWrap: "wrap" }}>
                <span>{fmtLogAt(g.at)}</span>
                <span>{({ "workout-end": "운동종료", "evening-backup": "저녁백업", "manual-tap": "원탭" })[g.source] || g.source}</span>
                {/* 거리·심박·길이 들어 있던 운동 수 — 이 개수가 없는 옛 기록은 예전 모습 그대로 */}
                <span>+{g.accepted} 중복{g.ignored} 제외{g.filtered} 거부{g.rejected}{Number.isFinite(g.km) && Number.isFinite(g.hr) ? ` 거리${g.km} 심박${g.hr}` : ""}{Number.isFinite(g.route) ? ` 길${g.route}${g.routeBad > 0 ? `(못 읽음${g.routeBad})` : ""}` : ""}</span>
              </div>
            ))}
            {importInfo !== null && (importInfo.log || []).length === 0 && (
              <div style={{ padding: "8px 12px", fontSize: 10, color: "#857f73" }}>아직 수신 기록이 없어요</div>
            )}
          </div>
          {/* 인바디 체성분 자동 수신 관측 — 첫 실전송 확인 3종(§1.4: 매칭 지표명·체지방 수신형·샘플 수)이
              이 로그만으로 판별되도록 표시. 수신 파이프라인은 운동과 완전 분리(별도 함수·사서함·로그) */}
          <div style={{ background: "#2e2b27", borderRadius: 10, marginTop: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "0.5px solid rgba(255,255,255,0.04)" }}>
              <div>
                <div style={{ fontSize: 12, color: "#efe9de" }}>🧬 인바디 체성분 자동 수신</div>
                <div style={{ fontSize: 10, color: "#857f73", marginTop: 2 }}>
                  {importInfo === null ? "상태 미확인 — '지금 확인'을 눌러 주세요"
                    : importInfo.bodyEnabled ? `켜짐 · 컷오버 ${importInfo.bodyCutover || "-"} 이후 · 같은 날 여러 번 재면 가장 이른 측정(12/8~)${importInfo.bodyCloudEnabled ? " · 클라우드 직수신(자동 확정)" : ""}`
                    : "꺼짐 — IMPORT_BODY_CUTOVER_DATE 설정 필요 (docs/inbody-setup.md)"}
                </div>
                {/* 클라우드가 이번에 무엇을 했는지 — "눌러도 아무 반응 없음"을 구분 가능하게 */}
                {importInfo !== null && CLOUD_STATUS_TEXT[importInfo.bodyCloudStatus] && (
                  <div style={{ fontSize: 10, marginTop: 3, color: CLOUD_STATUS_TEXT[importInfo.bodyCloudStatus].c }}>
                    {CLOUD_STATUS_TEXT[importInfo.bodyCloudStatus].t}
                  </div>
                )}
              </div>
              {/* 체성분 전용 '지금 확인' — 클라우드 직수신을 즉시(스로틀 무시) 당긴다. 운동 카드 버튼과 동일 동작 */}
              <div {...pressable(() => { if (!syncingImports) syncImports({ force: true }); })} style={{ background: "#2f2f2f", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "4px 10px", fontSize: 11, color: syncingImports ? "#857f73" : "#efe9de", cursor: syncingImports ? "default" : "pointer", flexShrink: 0 }}>{syncingImports ? "확인 중…" : "지금 확인"}</div>
            </div>
            {(importInfo?.bodyLog || []).slice(0, 5).map((g, i, arr) => (
              <div key={i} style={{ padding: "7px 12px", borderBottom: i < arr.length - 1 ? "0.5px solid rgba(255,255,255,0.04)" : "none", fontSize: 10, fontVariantNumeric: "tabular-nums", color: "#b0a99b" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>{fmtLogAt(g.at)}</span>
                  <span>{({ hae: "단축어", cloud: "클라우드" })[g.source] || ""}</span>
                  {g.error
                    ? <span style={{ color: "#e5484d", overflowWrap: "anywhere" }}>오류 — {g.error}</span>
                    : <span>샘플{g.samplesToday ?? "-"} +{g.accepted} 중복{g.ignored} 거부{g.rejected} 창밖{g.excluded}</span>}
                </div>
                {(g.matchedNames?.length || g.unmatchedNames?.length || g.fatPctForm) && (
                  <div style={{ marginTop: 2, fontSize: 9, color: "#5a5a5a", overflowWrap: "anywhere" }}>
                    {g.matchedNames?.length ? `수신 ${g.matchedNames.join(",")}` : ""}
                    {g.fatPctForm ? ` · 체지방형 ${g.fatPctForm}` : ""}
                    {g.unmatchedNames?.length ? ` · 미매칭 ${g.unmatchedNames.join(",")}` : ""}
                  </div>
                )}
              </div>
            ))}
            {importInfo !== null && (importInfo.bodyLog || []).length === 0 && (
              <div style={{ padding: "8px 12px", fontSize: 10, color: "#857f73" }}>아직 수신 기록이 없어요</div>
            )}
          </div>
          </>)}
        </>)}

        {/* 탭 4: 알림 */}
        {manageTab === "reminders" && (
          <ReminderSettings reminders={goals.reminders} onChange={saveReminders} pushReady={pushReady} onEnablePush={doEnablePush} onDisablePush={doDisablePush} checkSubscribed={hasPushSubscription} onTest={showTestNotification} />
        )}

        {/* 어느 메뉴에서나 맨 아래 — 운영자에게는 없다(동의를 묻지 않고, 탈퇴하면 앱을 돌볼 계정이 사라진다) */}
        {!user.isOwner && (
          <div role="group" aria-label="내 계정" style={{ borderTop: `1px solid ${UI.line}`, marginTop: 20, paddingTop: 8 }}>
            {[
              { label: "개인정보 안내 다시 보기", on: () => setShowPrivacy(true), color: UI.text },
              { label: "탈퇴하기", on: () => setShowWithdraw(true), color: UI.warn },
            ].map((it) => (
              <button key={it.label} type="button" onClick={it.on}
                style={{ width: "100%", minHeight: UI.hit, padding: "0 4px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "transparent", border: "none", color: it.color, fontSize: UI.fs.base, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
                {it.label}<Icon name="right" size={16} style={{ color: UI.muted }} />
              </button>
            ))}
          </div>
        )}
      </Modal>
      )} />
      {!user.isOwner && (<>
        <ErrorBoundary name="개인정보 안내" open={showPrivacy} onClose={() => setShowPrivacy(false)} render={() => (
        <Sheet open={showPrivacy} onClose={() => setShowPrivacy(false)} title="개인정보 안내"><PrivacyText /></Sheet>
        )} />
        <ErrorBoundary name="탈퇴하기" open={showWithdraw} onClose={() => setShowWithdraw(false)} render={() => (
        <WithdrawSheet open={showWithdraw} onClose={() => setShowWithdraw(false)} onDownload={exportJson} onStart={onWithdraw} />
        )} />
      </>)}

      {/* Edit Meal Modal */}
      <ErrorBoundary name="식단 수정" open={editMealIdx !== null} onClose={() => setEditMealIdx(null)} render={() => (
      <Modal open={editMealIdx !== null} onClose={() => setEditMealIdx(null)} title="식단 수정">
        {editMealIdx !== null && meals[editMealIdx] && <EditMealForm meal={meals[editMealIdx]} onSave={(updated) => editMeal(editMealIdx, updated)} onCancel={() => setEditMealIdx(null)} onDelete={() => { removeMeal(editMealIdx); setEditMealIdx(null); }} />}
      </Modal>
      )} />

      {/* 운동 보기·고치기 창 */}
      <ErrorBoundary name="운동 보기" open={!!exercises[editExIdx]} onClose={() => setEditEx(null)} render={() => (
      <ExerciseSheet ex={exercises[editExIdx]} id={editEx?.id} allDays={allDays} date={date} weight={TARGETS.weight} onClose={() => setEditEx(null)}
        onSave={(updated) => editExercise(editExIdx, updated)} onDelete={() => { removeExercise(editExIdx); setEditEx(null); }} />
      )} />

      {/* 날짜별 복사 모달 (컨셉 3 끼니 시트) */}
      <ErrorBoundary name="날짜별 가져오기" open={dateCopyType !== null} onClose={() => setDateCopyType(null)} render={() => (
      <Modal open={dateCopyType !== null} onClose={() => setDateCopyType(null)} title={dateCopyType === "exercise" ? "날짜별 운동 가져오기" : "날짜별 식단 가져오기"}>
        {dateCopyType !== null && (
          <DateCopySheet
            type={dateCopyType}
            allDays={allDays}
            todayStr={today()}
            srcDate={dateCopySrc}
            onPickDate={setDateCopySrc}
            onCopyItem={copyDateItem}
            onCopyGroup={copyDateGroup}
            onCopyAll={copyDateGroup}
          />
        )}
      </Modal>
      )} />

      {/* 친구에게 보내기 — 고른 날짜의 카드 글 | 재촉 문구. 보내는 일은 폰의 공유창이 한다 */}
      <ErrorBoundary name="친구에게 보내기" open={shareTab !== null} onClose={() => setShareTab(null)} render={() => (
      <ShareSheet open={shareTab !== null} onClose={() => setShareTab(null)} tab={shareTab || "card"} setTab={setShareTab}
        date={date} todayStr={today()} meals={meals} exercises={exercises} exOnly={shareExOnly}
        mine={nudges} onSaveMine={(list) => saveGoals({ ...goals, nudges: list })}
        onCardOut={() => { if (date === today()) closeShareBand(); }} />
      )} />

      {/* 레거시 데이터 가져오기 (운영자 전용) — 프로필 선택 시절 uid의 데이터를 Auth uid로 병합 복사 */}
      <ErrorBoundary name="기존 데이터 가져오기" open={showMigrate} onClose={() => { setShowMigrate(false); setMigrateMsg(null); }} render={() => (
      <Modal open={showMigrate} onClose={() => { setShowMigrate(false); setMigrateMsg(null); }} title="기존 데이터 가져오기">
        <div style={{ fontSize: 12, color: "#857f73", lineHeight: 1.7, marginBottom: 12 }}>
          프로필 선택 방식(구버전)에서 쓰던 ID의 데이터를 현재 계정으로 가져와요.<br />
          기록(일별·체성분·DB)은 <b style={{ color: "#b0a99b" }}>합쳐지고</b>, 설정(목표·모드·알림)은 가져온 값이 우선돼요.
        </div>
        {getMigratedMark() && (
          <div style={{ fontSize: 11, color: "#d4af37", lineHeight: 1.6, marginBottom: 10, background: "rgba(212,175,55,0.08)", border: "1px solid rgba(212,175,55,0.2)", borderRadius: 8, padding: "8px 10px" }}>
            이미 {String(getMigratedMark().at || "").slice(0, 10)}에 가져왔어요. 다시 실행하면 그 후 바꾼 설정(목표·모드·알림)이 이전 값으로 돌아갈 수 있어요.
          </div>
        )}
        <div style={{ fontSize: 12, color: "#857f73", marginBottom: 4 }}>이전 프로필 ID</div>
        <input value={migrateId} onChange={e => { setMigrateId(e.target.value); setMigrateMsg(null); }}
          placeholder="예: daniel"
          style={{ width: "100%", padding: 12, background: "#2e2b27", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#efe9de", fontSize: 15, boxSizing: "border-box", marginBottom: 8 }} />
        {migrateMsg && <div style={{ fontSize: 12, color: migrateMsg.ok ? "#d4af37" : "#e5484d", marginBottom: 8, lineHeight: 1.6 }}>{migrateMsg.text}</div>}
        <button onClick={runMigrate} disabled={migrateBusy || !migrateId.trim()}
          style={{ width: "100%", padding: 13, background: migrateBusy ? "#2e2b27" : "#d4af37", border: "none", borderRadius: 12, color: migrateBusy ? "#857f73" : "#161513", fontSize: 14, fontWeight: 600, cursor: migrateBusy ? "wait" : "pointer" }}>
          {migrateBusy ? "가져오는 중... (닫지 마세요)" : "가져오기 시작"}
        </button>
      </Modal>
      )} />

      {/* 되돌리기 스낵바 (컨셉 4) — 모달 위에도 보이도록 높은 z-index */}
      {copyUndo && (
        <div style={{ position: "fixed", left: landscape ? "calc(50% + 34px)" : "50%", transform: "translateX(-50%)", bottom: landscape ? 24 : "calc(96px + env(safe-area-inset-bottom))", zIndex: 10000, width: "calc(100% - 32px)", maxWidth: 448, background: "#1e2a20", border: "1px solid rgba(212,175,55,0.35)", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", boxShadow: "0 8px 32px rgba(0,0,0,0.6)" }}>
          <span style={{ fontSize: 13, color: "#d4af37" }}>✓ {copyUndo.text}</span>
          <span {...pressable(undoCopy)} style={{ fontSize: 13, color: "#efe9de", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>되돌리기</span>
        </div>
      )}
    </div>
  );
}
