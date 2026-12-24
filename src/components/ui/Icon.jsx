// 선 아이콘 한 벌(문서 D1) — 24 격자, 굵기 1.5, 둥근 끝. 의존성 없이 직접 그린다.
// 쓰는 법: <Icon name="home" /> · 크기 size, 굵기 sw. 색은 currentColor(부모 글자색)를 따른다.
const PATHS = {
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /></>,
  diet: <><path d="M7 4v7a2 2 0 0 0 4 0V4" /><path d="M9 11v9" /><path d="M16 4c-1.5 1-2 3-2 5s.5 3 2 3v8" /></>,
  exercise: <><path d="M4 9v6" /><path d="M7 7v10" /><path d="M17 7v10" /><path d="M20 9v6" /><path d="M7 12h10" /></>,
  body: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M9 9.5a3.5 3.5 0 0 1 6 0" /><path d="m12 9.5 1.5-2" /></>,
  stats: <><path d="M5 20V11" /><path d="M12 20V5" /><path d="M19 20v-6" /></>,
  check: <path d="m6 12.5 4 4 8-9" />,
  down: <path d="m6 9 6 6 6-6" />,
  up: <path d="m6 15 6-6 6 6" />,
  left: <path d="m14 6-6 6 6 6" />,
  right: <path d="m10 6 6 6-6 6" />,
  close: <><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  minus: <path d="M5 12h14" />,
  more: <><circle cx="12" cy="5.5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="18.5" r="1.2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
  logout: <><path d="M14 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3" /><path d="M10 8l-4 4 4 4" /><path d="M6 12h9" /></>,
  import: <><path d="M12 20V9" /><path d="m8 13 4-4 4 4" /><path d="M5 5h14" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16" /><path d="M9 3v4" /><path d="M15 3v4" /></>,
  pencil: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  scale: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M9 9.5a3.5 3.5 0 0 1 6 0" /><path d="m12 9.5 1-1.5" /></>,
  backup: <><path d="M12 4v11" /><path d="m8 11 4 4 4-4" /><path d="M5 19h14" /></>,
  watch: <><rect x="7" y="7" width="10" height="10" rx="3" /><path d="M9 7 10 3h4l1 4" /><path d="m9 17 1 4h4l1-4" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></>,
  camera: <><rect x="3" y="7" width="18" height="13" rx="4" /><circle cx="12" cy="13.5" r="3.5" /><path d="M9 7l1.5-3h3L15 7" /></>,
  trash: <><path d="M5 7h14" /><path d="M10 4h4" /><path d="M7 7l1 13h8l1-13" /></>,
  send: <><path d="M20 4 4 11l6.5 2.5L13 20z" /><path d="M20 4l-9.5 9.5" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="3" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></>,
  expand: <><path d="M14 4h6v6" /><path d="m20 4-7 7" /><path d="M10 20H4v-6" /><path d="m4 20 7-7" /></>,
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.5 1 2.5 2 3 .5-3-.5-5.5.5-8z" />,
};

export function Icon({ name, size = 20, sw = 1.5, style }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ flexShrink: 0, ...style }}>
      {d}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(PATHS);
