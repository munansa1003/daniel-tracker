// 오늘 운동 목록 — "운동마다 카드"(2026-12-24). 운동 하나가 둥근 카드 하나이고, 거리(없으면 분)가 가장 크게 보인다.
// 순서는 예전 목록과 같다(시간대로 묶은 순서). 시간대 합계는 바로 아래 "오늘 시간대"(ExerciseRhythm)에 있다.
import { useEffect } from "react";
import { UI, NUM } from "../theme.jsx";
import { Tile, IconBadge } from "./ui/Tile.jsx";
import { Icon } from "./ui/Icon.jsx";
import { pressable } from "./ui/pressable.js";
import { LongPressActionBar } from "./LongPressActionBar.jsx";
import { useLongPress } from "../hooks/useLongPress.js";
import { groupExercisesByTime, periodOf } from "../utils.js";
import { copyKey, itemId } from "../recordSafety.js";
import { exCategory, isStrength } from "../analysisExport.js";
import { kmText, paceText, hrText, partNames, readLifts, liftNums, asksPart } from "../exerciseDetail.js";
import { decodeLine } from "../routeLine.js";
import { RouteArt } from "./RouteArt.jsx";

const fmt = (v) => Math.round(Number.isFinite(v) ? v : 0).toLocaleString("ko-KR");
const nowrap = { whiteSpace: "nowrap" };   // 숫자와 단위는 줄 가운데서 끊기지 않게 한 덩어리로

// 아직 안 적은 근력 — 카드(홈에서는 바깥 버튼)가 눌리므로 모양만 낸다
export const AskPart = () => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 30, padding: "0 12px 0 10px", borderRadius: 15, background: UI.goldSoft, color: UI.gold, fontSize: UI.fs.sm, fontWeight: 600, ...nowrap }}><Icon name="plus" size={14} sw={2} />부위 적기</span>
);
// 종목 이름은 길면 줄을 바꾸고, 숫자는 한 덩어리로 둔다
const Lift = ({ l }) => <><span style={{ wordBreak: "keep-all", overflowWrap: "anywhere" }}>{l.n}</span> <span style={{ display: "inline-block" }}>{liftNums(l)}</span></>;

const Big = ({ num, unit, size, style }) => (
  <span style={{ color: UI.gold, ...nowrap, ...NUM, ...style }}>
    <span style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.03em" }}>{num}</span><span style={{ fontSize: size > 30 ? UI.fs.lg : UI.fs.md, marginLeft: 2 }}>{unit}</span>
  </span>
);

function Card({ e, lp, onOpen, onDelete }) {
  const points = decodeLine(e.route), art = points.length > 1;   // 길이 있으면 숫자는 왼쪽 아래로, 길 그림은 오른쪽에
  const km = kmText(e), min = `${fmt(e.duration)}분`;
  // 뒤의 단위만 떼어 작게 쓴다. 옛 기록에는 "-5분" 같은 값도 있을 수 있어, 무엇이 와도 카드는 그려져야 한다(그래야 지울 수 있다)
  const big = km || min, unit = /[^\d]*$/.exec(big)[0], num = big.slice(0, big.length - unit.length);
  // 분이 크게 나가면 작은 글자에서는 뺀다
  const small = [`${periodOf(e.hour).name} ${e.hour || 0}시`, km && min, `${fmt(e.kcal)}kcal`].filter(Boolean);
  // 근력은 부위와 대표 종목. 평균 심박은 창에서만 보인다
  const strength = isStrength(e.n);
  const chips = strength ? [...partNames(e), ...readLifts(e).slice(0, 1).map((l) => <Lift l={l} />)] : [paceText(e), hrText(e) && `평균 심박 ${hrText(e)}`].filter(Boolean);
  const picked = lp.selectedIdx === e.id;
  return (
    <Tile padding={0} style={{ marginBottom: 8 }}>
      <div className="dbp-lp-item" {...lp.bind(e.id)} {...pressable(() => { if (!lp.wasLongPress()) onOpen(e.id); })}
        style={{ padding: 16, borderRadius: UI.radius.tile, cursor: "pointer", background: picked ? UI.goldSoft : "transparent" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {!art && <span className="bp-exicon" style={{ display: "inline-flex" }}><IconBadge color={UI.gold} size={44}><Icon name={exCategory(e.n) === "유산소" ? "route" : "exercise"} size={22} /></IconBadge></span>}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: UI.fs.lg, fontWeight: 600, color: UI.text }}>
              <span style={{ minWidth: 0, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{e.n}</span>
              {e.source === "watch" && <span title="워치 자동 기록" aria-label="워치 자동 기록" style={{ color: UI.muted, display: "inline-flex" }}><Icon name="watch" size={14} /></span>}
            </span>
            <span style={{ display: "block", fontSize: UI.fs.sm, color: UI.sub, marginTop: 3, lineHeight: 1.4, ...NUM }}>
              {small.map((t, i) => <span key={i}>{i > 0 && " · "}<span style={nowrap}>{t}</span></span>)}
            </span>
            {art && <Big num={num} unit={unit} size={34} style={{ display: "block", marginTop: 8 }} />}
          </span>
          {art ? <span className="bp-exroute" style={{ width: 132, flexShrink: 0 }}><RouteArt points={points} w={132} h={104} line={3.2} pad={9} /></span> : <Big num={num} unit={unit} size={28} style={{ flexShrink: 0 }} />}
        </div>
        {asksPart(e) && <div style={{ marginTop: 14 }}><AskPart /></div>}
        {chips.length > 0 && (
          <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", gap: 6 }}>
            {chips.map((t, i) => <span key={i} style={{ minWidth: 0, background: UI.chip, borderRadius: 16, padding: "7px 12px", fontSize: UI.fs.md, color: UI.text, lineHeight: 1.4, ...(typeof t === "string" ? nowrap : null), ...NUM }}>{t}</span>)}
          </div>
        )}
        {e.memo && <div style={{ marginTop: 10, fontSize: UI.fs.md, color: UI.sub, lineHeight: 1.5, wordBreak: "keep-all", overflowWrap: "anywhere" }}>{e.memo}</div>}
      </div>
      {/* 누르는 칸의 밖 — 안에 넣으면 "삭제"를 누를 때 수정 창까지 열린다 */}
      {picked && (
        <div style={{ padding: "0 16px 8px" }}>
          <LongPressActionBar onEdit={() => { lp.clear(); onOpen(e.id); }} onDelete={() => { lp.clear(); onDelete(e.id); }} onCancel={lp.clear} />
        </div>
      )}
    </Tile>
  );
}

// onOpen·onDelete 는 순번이 아니라 운동의 이름표(itemId)를 받는다 — 워치 운동이 끼어들어 순서가 바뀌어도 같은 운동을 가리킨다.
export function ExerciseList({ exercises, onOpen, onDelete }) {
  const lp = useLongPress(400);
  const { clear } = lp;
  // 목록이 바뀌면(워치 운동이 들어오거나 지워지면) 떠 있던 수정·삭제 띠를 닫는다
  const sig = exercises.map(copyKey).join("\n");
  useEffect(() => { clear(); }, [sig, clear]);
  if (!exercises.length) return <Tile><div style={{ padding: "8px 0", fontSize: 13, color: UI.muted, textAlign: "center" }}>아직 기록이 없습니다</div></Tile>;
  return (
    <div className="bp-exlist">
      {groupExercisesByTime(exercises).flatMap((g) => g.items).map((e) => {
        const id = itemId(exercises, e._idx);
        return <Card key={id} e={{ ...e, id }} lp={lp} onOpen={onOpen} onDelete={onDelete} />;
      })}
      <div style={{ fontSize: 11, color: UI.muted, padding: "4px 4px 0", wordBreak: "keep-all" }}>누르면 자세히 보고 고칠 수 있어요 · 꾹 누르면 수정/삭제</div>
    </div>
  );
}
