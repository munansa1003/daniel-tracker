// 달린 길 뒤에 카카오맵 깔기 — 운동 창의 작은 지도와 화면을 채우는 크게 보기.
// 지도 조각이 다 뜨기 전, 그리고 끝내 안 뜨면 길 그림(RouteArt)이 그대로 보인다. 길은 카카오에 보내지 않고 선은 폰이 그린다.
// 카카오 로고·저작권 글자(왼쪽 아래)는 가리거나 바꾸지 않는다. 색 필터도 쓰지 않는다.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UI, NUM } from "../theme.jsx";
import { Icon } from "./ui/Icon.jsx";
import { RouteArt } from "./RouteArt.jsx";
import { loadKakaoMap } from "../kakaoMap.js";
import { pointAt } from "../routeLine.js";

const GAP = 22;   // 표시끼리 이보다 가까우면 뒤의 것을 뺀다(px) — 길 그림과 같은 값
const SMALL_PAD = () => [30, 30, 30, 30];
// 닫기 단추와 아래 한 줄을 피해 길을 맞춘다(위·오른쪽·아래·왼쪽)
const bigPad = (el) => (el.clientHeight < 480 ? [32, 40, 116, 88] : [96, 40, 140, 40]);

function dot(size, css, label = "") {
  const el = document.createElement("div");
  Object.assign(el.style, { width: `${size}px`, height: `${size}px`, borderRadius: "50%", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", ...css });
  el.textContent = label;
  return el;
}

// el 안에 지도·선·표시를 만든다. 떼는 일은 offs 에 쌓아, 중간에 멈춰도 만든 만큼 뗄 수 있다.
function drawRoute(maps, el, { points, marks, big, padOf, onReady }, offs) {
  const at = ([lat, lng]) => new maps.LatLng(lat, lng);
  const path = points.map(at), bounds = new maps.LatLngBounds();
  path.forEach((p) => bounds.extend(p));
  offs.push(() => el.replaceChildren());   // 카카오에는 지도를 없애는 함수가 없다 — 칸을 비운다
  const map = new maps.Map(el, { center: path[0], level: 5, draggable: big, scrollwheel: big, keyboardShortcuts: big, disableDoubleClickZoom: !big });
  const listen = (type, fn) => { maps.event.addListener(map, type, fn); offs.push(() => maps.event.removeListener(map, type, fn)); };
  const fit = () => map.setBounds(bounds, ...padOf(el));
  fit();

  // 어두운 테두리 위에 금색 — 밝은 지도에서도 길이 보인다
  [[8.5, UI.bg], [4.5, UI.gold]].forEach(([strokeWeight, strokeColor], i) => {
    const line = new maps.Polyline({ map, path, strokeWeight, strokeColor, strokeOpacity: 1, strokeStyle: "solid", zIndex: i + 1 });
    offs.push(() => line.setMap(null));
  });

  const spot = (position, content, zIndex) => {
    const o = new maps.CustomOverlay({ position, content, xAnchor: 0.5, yAnchor: 0.5, zIndex });
    let on = false;
    const show = (v) => { if (v !== on) { on = v; o.setMap(v ? map : null); } };
    offs.push(() => show(false));
    return { position, show };
  };
  const last = path[path.length - 1];
  const start = spot(path[0], dot(14, { background: UI.bg, border: `3px solid ${UI.gold}` }), 3);
  const kms = marks.map((m) => spot(at(pointAt(points, m.f)), dot(21, { background: UI.bg, border: `1.5px solid ${UI.gold}`, color: UI.text, font: `600 11px/1 ${UI.font}` }, String(m.label)), 4));
  spot(last, dot(18, { background: UI.text, border: `3px solid ${UI.bg}` }), 5).show(true);
  const place = () => {
    const px = (p) => map.getProjection().containerPointFromCoords(p);
    const far = (a, b, gap) => Math.hypot(a.x - b.x, a.y - b.y) >= gap;
    const end = px(last), kept = [end];
    start.show(far(px(path[0]), end, 11));   // 한 바퀴 돌아온 길은 끝점 하나만
    kms.forEach((k) => { const p = px(k.position), ok = kept.every((q) => far(p, q, GAP)); if (ok) kept.push(p); k.show(ok); });
  };
  place();
  listen("idle", place);   // 키우기·줄이기가 끝나면 다시 고른다
  listen("tilesloaded", onReady);

  // 가로로 돌리면 다시 맞춘다. 크게 보기에서 손으로 옮기거나 키웠으면 보던 곳을 지킨다
  let moved = false, level = map.getLevel();
  if (big) listen("dragstart", () => { moved = true; });
  const resize = () => {
    const center = map.getCenter();
    map.relayout();
    if (moved || map.getLevel() !== level) map.setCenter(center); else { fit(); level = map.getLevel(); }
    place();
  };
  window.addEventListener("resize", resize);
  offs.push(() => window.removeEventListener("resize", resize));
}

// box = 지도를 넣을 칸, ready = 지도 조각이 다 떴는지
function useRouteMap(points, marks, big, padOf) {
  const box = useRef(null), [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (navigator.onLine === false) return;   // 인터넷이 없으면 빈 지도가 뜰 수 있다 — 길 그림을 둔다
    let offs = [], gone = false;
    const stop = () => { gone = true; const list = offs; offs = []; list.reverse().forEach((f) => { try { f(); } catch { /* 이미 떨어진 것 */ } }); };
    loadKakaoMap()
      .then((maps) => { if (!gone) drawRoute(maps, box.current, { points, marks, big, padOf, onReady: () => { if (!gone) setReady(true); } }, offs); })
      .catch(stop);
    return stop;
  }, [points, marks, big, padOf]);
  return [box, ready];
}

const fill = { position: "absolute", inset: 0 };
const roundButton = { width: 48, height: 48, borderRadius: 24, padding: 0, border: "none", background: UI.bg, color: UI.text, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" };

function BigMap({ points, marks, km, facts, onClose }) {
  const [box, ready] = useRouteMap(points, marks, true, bigPad);
  const [size, setSize] = useState([window.innerWidth, window.innerHeight]);
  const closeButton = useRef(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); } };
    const onSize = () => setSize([window.innerWidth, window.innerHeight]);
    document.addEventListener("keydown", onKey, true); window.addEventListener("resize", onSize);
    return () => { document.removeEventListener("keydown", onKey, true); window.removeEventListener("resize", onSize); };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="달린 길 지도" style={{ position: "fixed", inset: 0, zIndex: 200, background: UI.bg, color: UI.text, overflow: "hidden", overscrollBehavior: "contain" }}>
      {/* 화면 아래 막대(safe-area)에 카카오 로고가 가리지 않게 지도를 그 위까지만 깐다 */}
      <div style={{ ...fill, bottom: "env(safe-area-inset-bottom, 0px)", left: "env(safe-area-inset-left, 0px)", isolation: "isolate" }}><div ref={box} style={{ width: "100%", height: "100%" }} /></div>
      {!ready && <RouteArt points={points} w={size[0]} h={size[1]} pad={size[1] < 480 ? 88 : 48} line={4.5} marks={marks} style={{ ...fill, background: UI.bg }} />}
      <button ref={closeButton} type="button" aria-label="지도 닫기" onClick={onClose}
        style={{ ...roundButton, position: "absolute", top: "calc(16px + env(safe-area-inset-top, 0px))", left: "calc(16px + env(safe-area-inset-left, 0px))", boxShadow: "0 4px 16px rgba(0,0,0,0.3)" }}>
        <Icon name="close" />
      </button>
      {(km || facts) && (
        <div style={{ position: "absolute", left: 16, right: 16, bottom: "calc(44px + env(safe-area-inset-bottom, 0px))", maxWidth: 448, margin: "0 auto", minHeight: 56, borderRadius: 28, padding: "8px 20px", background: UI.bg, boxShadow: "0 4px 16px rgba(0,0,0,0.3)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, ...NUM }}>
          {km && <span style={{ fontSize: UI.fs.h2, fontWeight: 600, color: UI.gold, whiteSpace: "nowrap" }}>{km}</span>}
          <span style={{ fontSize: UI.fs.md, whiteSpace: "nowrap" }}>{facts}</span>
        </div>
      )}
    </div>, document.body);
}

// 운동 창의 길 자리. points·marks 는 같은 운동이면 같은 배열이어야 한다(바뀌면 지도를 다시 만든다).
export function RouteMap({ points, marks, km, facts }) {
  const [box, ready] = useRouteMap(points, marks, false, SMALL_PAD);
  const [big, setBig] = useState(false), button = useRef(null);
  const close = () => { setBig(false); button.current?.focus({ preventScroll: true }); };
  return (
    // 지도가 보일 때 아래 모서리를 덜 둥글게 — 왼쪽 아래 카카오 로고가 잘리지 않는다
    <div style={{ position: "relative", height: 250, marginTop: 14, overflow: "hidden", isolation: "isolate", borderRadius: ready ? "20px 20px 8px 8px" : 20, background: UI.chip }}>
      <div ref={box} inert="" style={{ width: "100%", height: "100%" }} />
      {!ready && <RouteArt points={points} w={350} h={250} pad={30} line={4.5} marks={marks} style={{ ...fill, background: UI.chip }} />}
      {/* 투명한 단추가 지도를 덮어, 손가락으로 밀면 창이 움직이고 누르면 크게 열린다 */}
      {ready && (
        <button ref={button} type="button" aria-label="지도 크게 보기" onClick={() => setBig(true)}
          style={{ ...fill, zIndex: 1, width: "100%", height: "100%", padding: 0, border: "none", background: "transparent", cursor: "pointer", outlineOffset: -4 }}>
          <span style={{ ...roundButton, width: 40, height: 40, position: "absolute", top: 10, right: 10 }}><Icon name="expand" size={18} /></span>
        </button>
      )}
      {big && <BigMap points={points} marks={marks} km={km} facts={facts} onClose={close} />}
    </div>
  );
}
