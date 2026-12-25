// 화면 고장 받기 — 그리다가 오류가 나면 React 는 화면 전체를 지운다(흰 화면). 고장 난 자리만 안내로 바꾸고 나머지는 살린다.
//  name    : 안내에 적을 화면 이름
//  render  : 그 화면을 그리는 함수. App 안에 바로 적힌 화면도 이 부품 안쪽에서 그려져야 고장을 받을 수 있다
//  resetKey: 바뀌면 저절로 다시 그려 본다(날짜를 옮긴 경우 등)
//  open·onClose: 아래에서 올라오는 창에만. 닫혀 있으면 아무것도 그리지 않고, 고장 안내도 창 모양으로 뜬다
//  whole   : 맨 바깥 — 화면 전체 안내와 "앱 다시 열기"
//  onRetry : 다시 그리기 직전에 부른다(선택)
// 오류 원문은 화면에 적지 않는다(기록 값이 섞일 수 있다). 저장소에는 손대지 않고, 저절로 새로 고치지도 않는다.
import { Component } from "react";
import { UI, THEME, NUM, GlobalStyles } from "../theme.jsx";
import { Tile } from "./ui/Tile.jsx";
import { PillButton } from "./ui/Pill.jsx";
import { Sheet } from "./ui/Sheet.jsx";

const Draw = ({ render }) => render();
const reopenApp = () => window.location.reload();
const p2 = (n) => String(n).padStart(2, "0");
const clock = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 ${p2(d.getHours())}:${p2(d.getMinutes())}`;
const wide = { width: "100%", height: 52, borderRadius: 26, fontSize: 15, fontWeight: 600, marginTop: 12 };

function Notice({ name, at, tail, children }) {
  return (
    <div role="alert" style={{ wordBreak: "keep-all" }}>
      <div style={{ fontSize: UI.fs.lg, fontWeight: 600, color: UI.text }}>{name} 화면을 여는 중 문제가 생겼어요</div>
      <p style={{ fontSize: UI.fs.base, lineHeight: 1.6, color: UI.sub, margin: "8px 0 0" }}>기록은 그대로 있습니다. {tail}</p>
      <p style={{ fontSize: UI.fs.sm, color: UI.muted, margin: "8px 0 8px", ...NUM }}>{name} · {clock(at)}</p>
      {children}
    </div>
  );
}

export class ErrorBoundary extends Component {
  state = { at: null, count: 0, key: undefined };

  static getDerivedStateFromError() { return { at: new Date() }; }

  // 날짜가 바뀌거나 창을 여닫으면 고장 표시를 풀고 다시 그려 본다
  static getDerivedStateFromProps(props, state) {
    const key = `${props.open}|${props.resetKey}`;
    return key === state.key ? null : { key, at: null, count: 0 };
  }

  componentDidCatch() { this.setState((s) => ({ count: s.count + 1 })); }

  retry = () => { this.props.onRetry?.(); this.setState({ at: null }); };

  render() {
    const { name, render, open, onClose, whole } = this.props;
    const { at, count } = this.state;
    if (open === false) return null;
    if (!at) return <Draw render={render} />;
    if (whole) return (
      <>
        <GlobalStyles />
        <div style={{ background: UI.bg, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: THEME.font }}>
          <Tile padding={20} style={{ width: "100%", maxWidth: 440 }}>
            <Notice name={name} at={at} tail="앱을 다시 열면 대부분 풀려요.">
              <PillButton tone="gold" onClick={reopenApp} style={wide}>앱 다시 열기</PillButton>
            </Notice>
          </Tile>
        </div>
      </>
    );
    const notice = (
      <Notice name={name} at={at} tail={onClose ? "창을 닫고 다른 화면은 계속 쓸 수 있어요." : "다른 탭은 계속 쓸 수 있어요."}>
        <PillButton tone="gold" onClick={this.retry} style={wide}>다시 시도</PillButton>
        {count > 1 && <PillButton tone="soft" onClick={reopenApp} style={wide}>앱 다시 열기</PillButton>}
      </Notice>
    );
    return onClose
      ? <Sheet open onClose={onClose} title={name}>{notice}</Sheet>
      : <Tile padding={20} style={{ maxWidth: 480, margin: "0 auto" }}>{notice}</Tile>;
  }
}
