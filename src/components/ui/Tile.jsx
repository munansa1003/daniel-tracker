// 타일 — 테두리 없는 둥근 판(모서리 24). 화면의 묶음 하나를 담는다.
// onClick을 주면 누를 수 있는 판이 된다(키보드 Enter/Space도 동작).
import { UI, rise } from "../../theme.jsx";

export function Tile({ children, padding = 16, riseIndex, onClick, style, ...rest }) {
  const clickable = typeof onClick === "function";
  const a11y = clickable ? {
    role: "button", tabIndex: 0, onClick,
    onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(e); } },
  } : {};
  return (
    <div {...rest} {...a11y} className={riseIndex != null ? "bp-rise" : undefined}
      style={{ background: UI.tile, borderRadius: UI.radius.tile, padding, cursor: clickable ? "pointer" : undefined,
        ...(riseIndex != null ? rise(riseIndex) : null), ...style }}>
      {children}
    </div>
  );
}

// 둥근 아이콘 자리 — 타일 왼쪽에 놓는 40px 원
export function IconBadge({ children, color = UI.text, background = UI.chip, size = 40 }) {
  return (
    <span style={{ width: size, height: size, borderRadius: size / 2, background, color, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {children}
    </span>
  );
}
