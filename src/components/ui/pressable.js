// div·span 을 누름 단추처럼 — 키보드(Tab 으로 가서 Enter·Space)로도 누를 수 있게 한다(코드 검수 #18).
// 모양은 그대로 두고 역할·포커스·키 처리만 더한다. 진짜 <button> 으로 바꾸면 기본 스타일이 섞여
// 화면이 달라질 수 있어 이 방식을 쓴다.
// Space 는 이 요소에서 눌렀다가 뗄 때만 — 다른 곳에서 누른 채 Tab 으로 옮겨 떼도 눌렸다(#134 재검수 2차 14).
// 다시 그려져도 이어지도록 요소에 묶어 둔다.
const spaceDownOn = new WeakSet();
export function pressable(onPress, { role = "button", label, checked } = {}) {
  return {
    role,
    tabIndex: 0,
    ...(label ? { "aria-label": label } : {}),
    ...(role === "switch" ? { "aria-checked": !!checked } : {}),
    onClick: onPress,
    // 키를 누르고 있으면 브라우저가 keydown 을 반복해 보낸다 — 반복분은 무시한다(#134 교차 검수 3:
    // "그날 전체 복사"에서 스페이스를 길게 누르면 여러 벌 복사됐다). 진짜 <button> 처럼 Space 는 떼는 순간 누른다.
    onKeyDown: (e) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        if (e.repeat) return;
        if (e.key === "Enter") onPress(e); else if (e.currentTarget) spaceDownOn.add(e.currentTarget);
      }
    },
    onKeyUp: (e) => {
      if (e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        if (!e.currentTarget || !spaceDownOn.has(e.currentTarget)) return;
        spaceDownOn.delete(e.currentTarget);
        onPress(e);
      }
    },
    onBlur: (e) => { if (e.currentTarget) spaceDownOn.delete(e.currentTarget); },
  };
}
