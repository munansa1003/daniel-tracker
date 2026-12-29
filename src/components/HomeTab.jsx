// 홈 탭 — "H 둥근 링"(2026-12 R1, docs/design/unslop-audit-2026-12.md §3-1).
// 보여 주는 방식만 담당한다. 상태·저장·계산은 App.jsx에 그대로 있고 props로 받는다.
// 판정은 netCalStatus(NetCalCard와 공용), 연속 일수는 workoutStreak(운동 탭 도장과 공용).
import { UI, NUM, rise } from "../theme.jsx";
import { periodOf, TIME_PERIODS } from "../utils.js";
import { typeMeta } from "../healthEvents.js";
import { netCalStatus } from "../netCal.js";
import { workoutStreak } from "../workoutStreak.js";
import { Icon } from "./ui/Icon.jsx";
import { Tile, IconBadge } from "./ui/Tile.jsx";
import { Chip, PillButton } from "./ui/Pill.jsx";
import { IconButton } from "./ui/Field.jsx";
import { exerciseBandTitle } from "../dayCard.js";
import { kmText, partsText, asksPart } from "../exerciseDetail.js";
import { itemId } from "../recordSafety.js";
import { AskPart } from "./ExerciseList.jsx";
import { SectionHeader } from "./ui/SectionHeader.jsx";
import { Stat } from "./ui/Stat.jsx";
import { Ring } from "./ui/Ring.jsx";
import { Dial } from "./ui/Dial.jsx";
import { useMediaQuery } from "../hooks/useMediaQuery.js";

const fmt = (n) => Math.round(n).toLocaleString();
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
// 시간대 순번 — 범위 밖 hour(예: 24)도 periodOf 가 넣는 시간대 자리로 정렬해 같은 묶음이 두 번 생기지 않게(감사 #113 F3)
const slotIdx = (h) => TIME_PERIODS.findIndex((p) => p.key === periodOf(h).key);
// 눈에는 안 보이고 화면 낭독기만 읽는 글
const srOnly = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 };

export const homeTitle = (ds) => {
  const d = new Date(ds + "T12:00:00");
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`;
};

// 판정 구간별 글자색 — 금색은 '적정'(달성) 한 곳에만, 벗어난 쪽은 경고색
const ZONE_TONE = { low: UI.warn, aggressive: UI.text, ok: UI.gold, over: UI.warn };

// 배너 안 오른쪽 알약(배너 전체가 눌리는 판이라 버튼을 겹치지 않고 모양만 낸다)
const PillLabel = ({ children }) => (
  <span style={{ height: 32, padding: "0 14px", borderRadius: 16, background: UI.text, color: UI.bg, fontSize: UI.fs.sm, fontWeight: 600, display: "inline-flex", alignItems: "center", flexShrink: 0 }}>{children}</span>
);

function Banner({ icon, iconColor, title, sub, action, onClick, riseIndex }) {
  return (
    <Tile onClick={onClick} riseIndex={riseIndex} padding="12px 16px" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
      <IconBadge color={iconColor}><Icon name={icon} /></IconBadge>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: UI.fs.base, fontWeight: 500, color: UI.text }}>{title}</span>
        <span style={{ display: "block", fontSize: UI.fs.sm, color: UI.sub, marginTop: 2, ...NUM }}>{sub}</span>
      </span>
      {action}
    </Tile>
  );
}

// 운동 뒤 알림 띠 — "보내기"와 닫기(×)가 따로라, 전체가 버튼 하나인 Banner 를 쓰지 않는다.
function ShareBand({ title, onSend, onClose }) {
  return (
    <Tile padding="12px 8px 12px 16px" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
      <IconBadge color={UI.gold}><Icon name="exercise" /></IconBadge>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: UI.fs.base, fontWeight: 500, color: UI.text, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{title}</span>
        <span style={{ display: "block", fontSize: UI.fs.sm, color: UI.sub, marginTop: 2, wordBreak: "keep-all" }}>친구들에게 알릴까요?</span>
      </span>
      <span style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
        <PillButton onClick={onSend} style={{ fontWeight: 600 }}>보내기</PillButton>
        <IconButton icon="close" label="오늘은 그만 보기" size={UI.hit} onClick={onClose} style={{ background: "transparent", color: UI.muted }} />
      </span>
    </Tile>
  );
}

// 금색 원 도장 — 운동 연속 일수(서명 요소). 0일이면 흐리게.
function StreakStamp({ days }) {
  const on = days > 0;
  const col = on ? UI.gold : UI.muted;
  return (
    <span role="img" aria-label={`운동 연속 ${days}일`} style={{ width: 68, height: 68, borderRadius: 34, border: `1.5px solid ${col}`, color: col, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", transform: "rotate(10deg)", background: UI.bg, boxShadow: `inset 0 0 0 3px ${UI.bg}, inset 0 0 0 4px ${on ? "rgba(212,175,55,0.5)" : "rgba(133,127,115,0.4)"}` }}>
      <span style={{ fontSize: 18, fontWeight: 600, lineHeight: 1, ...NUM }}>{days}일</span>
      <span style={{ fontSize: 10, marginTop: 2 }}>운동 연속</span>
    </span>
  );
}

function MacroRing({ label, v, t, bonus }) {
  const left = t - v;
  return (
    <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <Ring value={v} max={t} label={`${label} ${v}g / ${t}g`}>
          <span style={{ fontSize: 18, fontWeight: 600, color: UI.text, ...NUM }}>{v}</span>
          <span style={{ fontSize: 10, color: UI.muted, marginTop: 2, ...NUM }}>/ {t}g</span>
        </Ring>
      </div>
      <div style={{ fontSize: UI.fs.md, color: UI.text, marginTop: 12 }}>{label}</div>
      <div style={{ fontSize: UI.fs.xs, color: left < 0 ? UI.warn : UI.muted, marginTop: 4, ...NUM }}>{left < 0 ? `${-left}g 초과` : `${left}g 남음`}</div>
      {bonus > 0 && <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 2, ...NUM }}>운동 보충 +{bonus}g</div>}
    </div>
  );
}

// 식사·운동을 시간순 한 줄로. 시간대(새벽·아침…)가 바뀌는 자리에 조용한 머리줄(그 시간대 합계).
export function buildTimeline(meals, exercises) {
  const events = [
    ...(meals || []).map((m, i) => ({ kind: "meal", h: m.hour || 0, item: m, order: i })),
    ...(exercises || []).map((e, i) => ({ kind: "ex", h: e.hour || 0, item: e, order: 1000 + i })),
  ].sort((a, b) => slotIdx(a.h) - slotIdx(b.h) || a.h - b.h || a.order - b.order);
  const groups = [];
  for (const ev of events) {
    const p = periodOf(ev.h);
    let g = groups[groups.length - 1];
    if (!g || g.key !== p.key) { g = { key: p.key, name: p.name, events: [] }; groups.push(g); }
    g.events.push(ev);
  }
  return groups.map((g) => {
    const ms = g.events.filter((e) => e.kind === "meal").map((e) => e.item);
    const es = g.events.filter((e) => e.kind === "ex").map((e) => e.item);
    const sum = (k) => Math.round(ms.reduce((s, m) => s + m[k] * m.serving, 0));
    return { ...g, mealCount: ms.length, exCount: es.length,
      p: sum("p"), c: sum("c"), f: sum("f"), k: sum("k"),
      exMin: es.reduce((s, e) => s + (e.duration || 0), 0), exKcal: Math.round(es.reduce((s, e) => s + (e.kcal || 0), 0)) };
  });
}

function Timeline({ meals, exercises, onOpenExercise }) {
  const groups = buildTimeline(meals, exercises);
  const rowBase = { display: "flex", alignItems: "center", minHeight: UI.hit, gap: 8 };
  let lastHour = null;
  return (
    <Tile padding="8px 16px">
      {!meals.length && <div style={{ ...rowBase, fontSize: UI.fs.md, color: UI.muted }}>식단 탭에서 기록 추가</div>}
      {!exercises.length && <div style={{ ...rowBase, fontSize: UI.fs.md, color: UI.muted }}>운동 탭에서 기록 추가</div>}
      {groups.map((g, gi) => (
        <div key={g.key} style={{ borderTop: gi === 0 && meals.length && exercises.length ? "none" : `1px solid ${UI.line}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, padding: "12px 0 4px", fontSize: UI.fs.sm, color: UI.muted, ...NUM }}>
            <span style={{ color: UI.sub, fontWeight: 500 }}>{g.name} · {[g.mealCount > 0 && `식사 ${g.mealCount}`, g.exCount > 0 && `운동 ${g.exCount}`].filter(Boolean).join(" · ")}</span>
            <span style={{ textAlign: "right" }}>
              {g.mealCount > 0 && `P${g.p} C${g.c} F${g.f} · ${fmt(g.k)}`}
              {g.mealCount > 0 && g.exCount > 0 && " · "}
              {g.exCount > 0 && `${g.exMin}분 −${fmt(g.exKcal)}`}
            </span>
          </div>
          {g.events.map((ev, i) => {
            const showHour = ev.h !== lastHour; lastHour = ev.h;
            const it = ev.item, ex = ev.kind === "ex";
            return (
              <div key={ev.kind + ev.order + "-" + i} style={rowBase}>
                <span style={{ width: 32, fontSize: UI.fs.sm, color: UI.muted, flexShrink: 0, ...NUM }}>{showHour ? String(ev.h).padStart(2, "0") + "시" : ""}</span>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, flexShrink: 0, background: ex ? UI.gold : "transparent", border: `1px solid ${ex ? UI.gold : UI.sub}` }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: UI.fs.base, color: UI.text, paddingLeft: 4, display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                  {it.n}
                  {!ex && it.serving !== 1 && <span style={{ color: UI.muted, ...NUM }}>×{it.serving}</span>}
                  {ex && it.source === "watch" && <span title="워치 자동 기록" aria-label="워치 자동 기록" style={{ color: UI.muted, display: "inline-flex" }}><Icon name="watch" size={14} /></span>}
                  {ex && <span style={{ color: UI.muted, ...NUM }}>· {[kmText(it), `${it.duration}분`, partsText(it)].filter(Boolean).join(" · ")}</span>}
                  {/* 누르는 칸은 44px, 보이는 알약은 30px */}
                  {ex && onOpenExercise && asksPart(it) && (
                    <button type="button" onClick={() => onOpenExercise(itemId(exercises, ev.order - 1000))}
                      style={{ minHeight: UI.hit, padding: "0 6px", border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center" }}><AskPart /></button>
                  )}
                </span>
                <span style={{ fontSize: UI.fs.md, color: ex ? UI.gold : UI.sub, flexShrink: 0, textAlign: "right", ...NUM }}>
                  {ex ? `−${fmt(it.kcal || 0)}` : fmt(it.k * it.serving)}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </Tile>
  );
}

// 좁은 가로 기준 — 화면 폭 640px 미만(왼쪽 메뉴 68px·여백을 빼면 기록 칸이 230px 아래로 줄어드는 폭)
export const HOME_NARROW_QUERY = "(max-width: 639px)";

export function HomeTab(props) {
  const {
    landscape, date, todayStr, mode, targetFat, allDays,
    restStamped, restReverted, onToggleRest, activeHealth, onOpenHealth,
    pendingRmd, onGoTab, justBacked, showBackupBanner, lastBackup, backupDaysAgo, onBackup,
    totals, exTotal, effectiveTargetK, homeMode, homeTargets, adjustedC, carbBonus,
    meals, exercises, shareBandClosed, onShareBand, onCloseShareBand, onOpenExercise,
  } = props;

  const nc = netCalStatus({ intake: totals.k, exercise: exTotal, targetK: effectiveTargetK, mode: homeMode });
  const streak = workoutStreak(allDays, date);
  const exMin = exercises.reduce((s, e) => s + (e.duration || 0), 0);
  // 다이얼 눈금 범위(표시용): 주의 경계 아래와 목표 위로 같은 여유를 둔다. 판정과 무관.
  const pad = Math.max(1, (nc.t - nc.z1) * 0.7);
  const dMin = nc.z1 - pad, dMax = nc.t + pad;
  const tone = ZONE_TONE[nc.zone.key];
  const leftText = nc.left >= 0 ? `${fmt(nc.left)} 남음` : `${fmt(-nc.left)} 초과`;
  const isToday = date === todayStr;
  // 알림 띠: 오늘 화면이고, 오늘 운동이 있고, 오늘 닫거나 내보내지 않았을 때만
  const bandTitle = isToday && onShareBand && !shareBandClosed ? exerciseBandTitle(exercises) : null;
  // 가로인데 폭이 좁은 화면(작은 폰 가로, 예 568px): 2열로 나누면 오른쪽 "오늘의 기록" 칸이 160px 쯤으로 좁아져
  // 음식 이름이 글자마다 꺾였다(감사 #123 새 발견). 이때만 세로처럼 한 줄로 쌓는다. 640px 이상 가로는 예전 2열 그대로.
  const narrowLandscape = useMediaQuery(HOME_NARROW_QUERY);
  const twoCol = landscape && !narrowLandscape;

  // 모드 뱃지 = 휴식일 토글. 감량 모드에서 누르면 선택 날짜를 감량↔휴식으로 바꾼다(과거 날짜 소급 포함).
  // 유지 모드는 프리셋을 무시하므로 정적 표시. 휴식인데 운동 300 초과로 복귀 중이면 금색.
  const modeBadge = mode === "maintain"
    ? <Chip color="#5a9e6f">유지</Chip>
    : <Chip onClick={onToggleRest} aria-pressed={restStamped} color={restStamped && !restReverted ? "#5a9e6f" : restStamped ? UI.gold : UI.text}>{restStamped ? "휴식" : "감량"}</Chip>;

  const healthBadge = activeHealth.length > 0 && (() => {
    const tm = typeMeta(activeHealth[0].type);
    const multi = activeHealth.length > 1;
    const col = multi ? UI.sub : tm.color;
    return <Chip onClick={(e) => { e.stopPropagation(); onOpenHealth(); }} color={col}>{multi ? `🩹 컨디션 ${activeHealth.length}` : `${tm.ico} ${activeHealth[0].label || tm.name}`}</Chip>;
  })();

  const banners = (
    <>
      {pendingRmd.filter(r => r.key === "record").map(() => (
        <Banner key="rmd-record" icon="pencil" iconColor={UI.gold} title="오늘 기록을 안 했어요" sub="식단·운동을 적어주세요" action={<PillLabel>기록</PillLabel>} onClick={() => onGoTab("diet")} />
      ))}
      {pendingRmd.filter(r => r.key === "weight").map(r => (
        <Banner key="rmd-weight" icon="scale" iconColor={UI.text} title="체중을 재주세요" sub={`${r.days >= 999 ? "측정 기록 없음" : `마지막 측정: ${r.days}일 전`} · 추세·적응형 정확도용`} action={<PillLabel>측정</PillLabel>} onClick={() => onGoTab("body")} />
      ))}
      {justBacked ? (
        <Banner icon="check" iconColor="#5a9e6f" title="백업 완료" sub="마지막 백업: 오늘" />
      ) : showBackupBanner && (
        <Banner icon="backup" iconColor={UI.gold} title="백업을 해주세요" sub={`마지막 백업: ${lastBackup ? `${backupDaysAgo}일 전` : "없음"}`} action={<PillLabel>백업</PillLabel>} onClick={onBackup} />
      )}
      {bandTitle && <ShareBand title={bandTitle} onSend={onShareBand} onClose={onCloseShareBand} />}
    </>
  );

  const summary = (
    <div>
      <div className="bp-rise" style={{ padding: "0 4px", ...rise(0) }}>
        {/* 날짜 제목은 맨 위 머리줄(AppHeader)에만 — 홈에서 같은 날짜가 두 번 겹쳐 보이던 것(감사 #120 알려진 점). 화면 낭독용 제목만 남김 */}
        <h2 style={srOnly}>{homeTitle(date)}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: UI.fs.md, color: UI.sub }}>
          {modeBadge}
          {targetFat ? <span style={NUM}>목표 체지방 {targetFat}%</span> : null}
          {healthBadge}
        </div>
        {/* 휴식일 평상시엔 문구 없음 — 운동 300 초과로 훈련일 공식에 복귀했을 때만 한 줄 */}
        {restReverted && <div style={{ fontSize: UI.fs.sm, color: UI.sub, marginTop: 8, lineHeight: 1.5 }}>운동 300kcal 초과 — 오늘은 훈련일 기준으로 판정돼요.</div>}
      </div>

      <div className="bp-rise" style={{ marginTop: 24, ...rise(1) }}>
        <Dial value={nc.adj} min={dMin} max={dMax} band={[nc.z2, nc.t]}
          marks={[{ v: nc.z1, label: "주의", sub: fmt(nc.z1) }, { v: nc.z2, label: "적정", sub: fmt(nc.z2) }, { v: nc.t, label: "목표", sub: fmt(nc.t) }]}
          label={`보정 섭취 ${fmt(nc.adj)}kcal, ${nc.status}, 목표 ${fmt(nc.t)}`}
          corner={<StreakStamp days={streak.cur} />}>
          <div style={{ fontSize: UI.fs.hero, fontWeight: 400, lineHeight: 1, letterSpacing: "-0.03em", color: UI.text, ...NUM }}>{fmt(nc.adj)}</div>
          <div style={{ fontSize: UI.fs.md, color: nc.left < 0 ? UI.warn : UI.sub, marginTop: 6, ...NUM }}>{leftText}</div>
        </Dial>
        <div style={{ textAlign: "center", fontSize: UI.fs.md, color: UI.sub, marginTop: 12, ...NUM }}>
          보정 섭취 · <span style={{ color: tone, fontWeight: 500 }}>{nc.status}</span> · 목표 {fmt(nc.t)} kcal
        </div>
      </div>

      <div className="bp-rise" style={{ display: "flex", gap: 12, marginTop: 24, ...rise(2) }}>
        {[
          ["diet", "섭취", fmt(totals.k), nc.eatback > 0 ? `운동 포함 목표 ${fmt(effectiveTargetK)}` : `목표 ${fmt(effectiveTargetK)}`],
          ["exercise", "운동 반영", `−${fmt(nc.eatback)}`, exercises.length === 0 ? "운동 기록 없음" : exTotal > 0 ? `소모 ${fmt(exTotal)}의 ${nc.fbPct}% · ${exMin}분` : `소모 0 · ${exMin}분`],
        ].map(([ic, l, v, note]) => (
          <Tile key={l} style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <IconBadge><Icon name={ic} /></IconBadge>
              <Stat label={l} value={v} />
            </div>
            <div style={{ fontSize: UI.fs.xs, color: UI.muted, marginTop: 12, ...NUM }}>{note}</div>
          </Tile>
        ))}
      </div>

      <Tile riseIndex={3} padding="20px 8px" style={{ display: "flex", marginTop: 12 }}>
        <MacroRing label="단백질" v={totals.p} t={homeTargets.p} />
        <MacroRing label="탄수" v={totals.c} t={adjustedC} bonus={carbBonus} />
        <MacroRing label="지방" v={totals.f} t={homeTargets.f} />
      </Tile>
    </div>
  );

  const records = (
    <div className="bp-rise" style={{ marginTop: twoCol ? 0 : 32, ...rise(4) }}>
      <SectionHeader right={`식사 ${meals.length}건 · 운동 ${exercises.length}건`}>{isToday ? "오늘의 기록" : "이날의 기록"}</SectionHeader>
      <Timeline meals={meals} exercises={exercises} onOpenExercise={onOpenExercise} />
    </div>
  );

  return (
    <div style={{ color: UI.text, ...(twoCol ? { maxWidth: 960, margin: "0 auto" } : landscape ? { maxWidth: 480, margin: "0 auto" } : null) }}>
      {banners}
      <div style={twoCol ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, alignItems: "start" } : undefined}>
        {summary}
        {records}
      </div>
    </div>
  );
}
