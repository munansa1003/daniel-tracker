import { useState, useEffect } from "react";

// 화면 조건(CSS 미디어 쿼리) 하나가 맞는지 — 레이아웃 전용, 계산·데이터와 무관.
// matchMedia가 없는 환경(SSR·renderToStaticMarkup)에서는 항상 false(기존 레이아웃 그대로).
export function useMediaQuery(query) {
  const has = () => typeof window !== "undefined" && typeof window.matchMedia === "function";
  const [match, setMatch] = useState(() => (has() ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (!has()) return undefined;
    const mql = window.matchMedia(query);
    const onChange = (e) => setMatch(e.matches);
    setMatch(mql.matches);
    if (mql.addEventListener) mql.addEventListener("change", onChange);
    else mql.addListener(onChange);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", onChange);
      else mql.removeListener(onChange);
    };
  }, [query]);
  return match;
}
