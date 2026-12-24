// 카카오맵 불러오기 — 열쇠(VITE_KAKAO_MAP_KEY)가 있고 길이 있는 운동의 창을 열 때만 부른다. 실패하면 부른 쪽이 길 그림을 그대로 둔다.
// 스크립트 주소에 열쇠가 들어 있다 — 주소나 오류 객체를 로그·오류 글에 남기지 않는다.
const WAIT = 8000;
const mapKey = () => (import.meta.env.VITE_KAKAO_MAP_KEY || "").trim();
export const hasMapKey = () => mapKey() !== "";

let pending = null;
// kakao.maps 를 돌려주는 약속. 여러 번 불러도 스크립트는 하나다. 못 받으면 비워서 다음에 다시 시도한다.
export function loadKakaoMap() {
  if (window.kakao?.maps?.Map) return Promise.resolve(window.kakao.maps);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    let done = false;
    const end = (ready) => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (ready) return resolve(window.kakao.maps);
      script.remove(); pending = null;
      reject(new Error("지도를 불러오지 못했어요"));
    };
    const timer = setTimeout(() => end(false), WAIT);
    script.async = true;
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(mapKey())}&autoload=false`;
    script.onerror = () => end(false);
    script.onload = () => { try { window.kakao.maps.load(() => end(true)); } catch { end(false); } };
    document.head.appendChild(script);
  });
  return pending;
}
