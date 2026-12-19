import { useState, useEffect, useRef } from "react";
import { REMINDER_DEFAULTS, IMPORT_SILENCE_DAYS } from "../reminders.js";
import { pressable } from "./ui/pressable.js";

const ITEMS = [
  { key: "record", ico: "🍱", n: "기록 리마인더", d: "오늘 식단·운동을 아직 안 적었으면 밤 8시에 알림 (인앱 배너도)" },
  { key: "weight", ico: "⚖️", n: "체중 측정", d: "7일 이상 체중을 안 쟀으면 알림 (추세·적응형 정확도용)" },
  { key: "backup", ico: "💾", n: "백업 알림", d: "15일 이상 백업이 없으면 알림" },
  { key: "report", ico: "🎯", n: "주간 성적표", d: "월요일 밤 8시, 지난 주 요약(기록·칼로리·단백질·운동)을 푸시로" },
  // 자동화의 고장은 조용하다 — 이 알림이 없으면 단축어·인바디가 죽어도 알아챌 방법이 없다
  { key: "sync", ico: "📡", n: "자동 수신 점검", d: `워치·인바디 자동 수신이 ${IMPORT_SILENCE_DAYS}일 이상 조용하면 알림 (한 번도 안 쓴 경로는 제외)` },
];

// 알림 설정 — 권한/구독 + 테스트 발송 + 켤 리마인더 토글.
//  pushReady   : 백그라운드 푸시 가능(브라우저+VAPID 설정) 여부
//  onEnablePush: 구독 생성+서버 저장 (async → 성공 bool)
//  onDisablePush: 구독 해제
//  checkSubscribed: 이 기기 구독 유무 확인 (async → true|false|null). 코드 검수 #8 — 권한만 보면
//                   "알림 끄기" 뒤에도 "켜짐"으로 보여 다시 켤 방법이 없었다.
//  onTest: 테스트 알림 보내기(아이폰 홈 화면 앱은 서비스워커 알림만 뜬다). 없으면 new Notification.
export function ReminderSettings({ reminders, onChange, pushReady, onEnablePush, onDisablePush, checkSubscribed, onTest }) {
  // 기본값은 reminders.js 단일 출처를 그대로 쓴다 — 여기에 복붙해 두면 새 항목이 추가될 때
  // 화면에서만 조용히 꺼진 것처럼 보인다(크론은 REMINDER_DEFAULTS를 기준으로 판단하므로).
  const cur = { ...REMINDER_DEFAULTS, ...(reminders || {}) };
  const supported = typeof window !== "undefined" && "Notification" in window;
  const [perm, setPerm] = useState(supported ? window.Notification.permission : "unsupported");
  const [busy, setBusy] = useState(false);
  const [subError, setSubError] = useState(""); // 권한은 승인됐는데 서버 구독 저장이 실패한 경우
  // 푸시 구독 유무 — null 은 "모름"(확인 전·미지원). 모를 때는 예전처럼 권한만으로 판단한다.
  const [subscribed, setSubscribed] = useState(null);
  // 켜기·끄기를 누른 뒤에 도착한 처음 확인 답은 버린다 — 늦게 온 "구독 있음"이 방금 끈 화면을
  // 다시 "켜짐"으로 바꿨다(#132 검수 7). 누를 때마다 번호를 올려 확인 시작 때 번호와 비교한다.
  const actionGen = useRef(0);
  useEffect(() => {
    if (!pushReady || !checkSubscribed) return;
    let alive = true;
    const gen = actionGen.current;
    Promise.resolve().then(checkSubscribed).then((v) => { if (alive && gen === actionGen.current && (v === true || v === false)) setSubscribed(v); }).catch(() => {});
    return () => { alive = false; };
  }, [pushReady, checkSubscribed]);

  const requestPerm = async () => {
    if (!supported) return;
    actionGen.current++;
    setBusy(true); setSubError("");
    try {
      if (pushReady && onEnablePush) {
        const ok = await onEnablePush();
        setPerm(ok ? "granted" : window.Notification.permission);
        if (ok) setSubscribed(true);
        // 권한 granted인데 서버 저장 실패 → 그대로 두면 "켜짐 ✓"로 보이면서 크론 푸시는
        // 영영 안 오는 침묵 실패가 됨 — 명시적으로 알린다
        if (!ok && window.Notification.permission === "granted") {
          setSubError("알림 서버 등록에 실패했어요 — 잠시 후 '알림 끄기' 후 다시 켜주세요");
        } else if (!ok && window.Notification.permission === "default") {
          // 서비스워커가 준비되지 않아 켜기가 시간 초과로 끝난 경우 등 — 예전에는 아무 말이 없었다(#135 검수 7)
          setSubError("알림을 켜지 못했어요 — 앱을 새로 고친 뒤 다시 시도해 주세요");
        }
      } else {
        setPerm(await window.Notification.requestPermission());
      }
    } catch { /* 사용자 취소 */ }
    setBusy(false);
  };
  const turnOff = async () => {
    actionGen.current++;
    setBusy(true);
    try { if (onDisablePush) await onDisablePush(); } catch { /* 무시 */ }
    setPerm(supported ? window.Notification.permission : "unsupported");
    // 권한은 브라우저가 쥐고 있어 granted 로 남는다 — 구독이 없어졌음을 따로 기억해 "알림 켜기"를 다시 보인다
    if (pushReady) setSubscribed(false);
    setBusy(false);
  };
  const test = () => {
    if (perm !== "granted") return;
    if (onTest) { Promise.resolve().then(() => onTest("Body Plan", "테스트 알림이에요 🔔")).catch(() => {}); return; }
    try { new window.Notification("Body Plan", { body: "테스트 알림이에요 🔔" }); } catch { /* ignore */ }
  };
  const toggle = (k) => onChange({ ...cur, [k]: !cur[k] });

  const Tog = ({ on, onClick }) => (
    <div {...pressable(onClick, { role: "switch", checked: on })} style={{ width: 42, height: 24, borderRadius: 12, background: on ? "#d4af37" : "#4a453d", position: "relative", cursor: "pointer", flexShrink: 0 }}>
      <div style={{ position: "absolute", top: 3, width: 18, height: 18, borderRadius: "50%", background: "#efe9de", left: on ? 21 : 3 }} />
    </div>
  );

  // 켜짐 = 권한 허용 + (백그라운드 푸시를 쓰는 기기라면) 구독도 있음. 구독 유무를 모르면 권한만으로.
  const granted = perm === "granted" && !(pushReady && subscribed === false);

  return (
    <div>
      {/* 권한 / 구독 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", background: granted ? "rgba(212,175,55,0.08)" : "#2e2b27", border: `1px solid ${granted ? "rgba(212,175,55,0.22)" : "rgba(255,255,255,0.06)"}`, borderRadius: 12, marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: granted ? "#d4af37" : "#efe9de" }}>
            {granted ? "알림 켜짐 ✓" : perm === "denied" ? "알림 차단됨" : perm === "unsupported" ? "이 브라우저는 알림 미지원" : "알림 꺼짐"}
          </div>
          <div style={{ fontSize: 10, color: "#857f73", marginTop: 2, lineHeight: 1.4 }}>
            {perm === "denied" ? "브라우저 설정에서 이 사이트 알림을 허용하세요"
              : granted ? (pushReady ? "밤 8시에 앱을 닫아도 알림이 옵니다" : "인앱 배너로 알려줘요")
              : "켜면 앱을 닫아도 밤 8시에 리마인더가 옵니다"}
          </div>
        </div>
        {granted && <button onClick={test} disabled={busy} style={{ background: "#2e2b27", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#b0a99b", fontSize: 12, padding: "8px 12px", cursor: "pointer", flexShrink: 0 }}>테스트</button>}
        {!granted && perm !== "denied" && perm !== "unsupported" && <button onClick={requestPerm} disabled={busy} style={{ background: "#d4af37", border: "none", borderRadius: 8, color: "#161513", fontSize: 12, fontWeight: 600, padding: "8px 14px", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1, flexShrink: 0 }}>{busy ? "…" : "알림 켜기"}</button>}
      </div>
      {subError && <div style={{ fontSize: 11, color: "#e5484d", margin: "-6px 0 12px", lineHeight: 1.5 }}>{subError}</div>}

      {/* 토글 */}
      <div style={{ background: "#211f1c", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 12, overflow: "hidden" }}>
        {ITEMS.map((it, i) => (
          <div key={it.key} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: 14, borderBottom: i < ITEMS.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: "#2e2b27", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, flexShrink: 0 }}>{it.ico}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>{it.n}</div>
              <div style={{ fontSize: 11, color: "#b0a99b", marginTop: 3, lineHeight: 1.45 }}>{it.d}</div>
            </div>
            <Tog on={cur[it.key] !== false} onClick={() => toggle(it.key)} />
          </div>
        ))}
      </div>

      {granted && pushReady && (
        <div {...pressable(turnOff)} style={{ textAlign: "center", fontSize: 11, color: "#857f73", marginTop: 10, cursor: "pointer", textDecoration: "underline" }}>알림 끄기(구독 해제)</div>
      )}

      <div style={{ fontSize: 10, color: "#857f73", marginTop: 10, lineHeight: 1.6 }}>
        예약 푸시는 <b style={{ color: "#b0a99b" }}>매일 밤 8시(KST)</b>에 한 번, 조건에 맞는 알림만 보냅니다. <b style={{ color: "#b0a99b" }}>아이폰</b>은 홈 화면에 <b style={{ color: "#b0a99b" }}>"설치"</b>해야 알림이 와요(iOS 16.4+). 안드로이드·데스크톱은 설치 없이도 동작.
      </div>
    </div>
  );
}
