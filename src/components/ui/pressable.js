// div·span 을 누름 단추처럼 — 키보드(Tab 으로 가서 Enter·Space)로도 누를 수 있게 한다(코드 검수 #18).
// 모양은 그대로 두고 역할·포커스·키 처리만 더한다. 진짜 <button> 으로 바꾸면 기본 스타일이 섞여
// 화면이 달라질 수 있어 이 방식을 쓴다.
export function pressable(onPress, { role = "button", label, checked } = {}) {
  return {
    role,
    tabIndex: 0,
    ...(label ? { "aria-label": label } : {}),
    ...(role === "switch" ? { "aria-checked": !!checked } : {}),
    onClick: onPress,
    onKeyDown: (e) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); onPress(e); }
    },
  };
}
