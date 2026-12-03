# 화면 다듬기 2단계 지시문 — 색을 테마 한 곳으로 (값은 그대로)

[모델: 오퍼스 · effort: medium · 일의 종류: 구현(작은 조각)]

먼저 읽을 것: `docs/design/unslop-audit-2026-12.md` (진단과 확정된 방향), 저장소 `CLAUDE.md`.

## 목표

화면 코드에 글자로 직접 적힌 색을 `src/theme.jsx`의 `THEME`으로 옮긴다.
**색 값은 하나도 바꾸지 않는다.** 화면은 병합 전과 픽셀 하나 다르지 않아야 한다.
뒤 단계(글자 대비, 간격)가 테마의 숫자 하나만 바꾸면 되도록 길을 닦는 일이다.

## 확정된 결정

| 항목 | 결정 |
|---|---|
| 기존 키 대응 | `#141414`→`bg` · `#1e1e1e`→`card` · `#252525`→`inner` · `#2a2a2a`→`surface` · `#f5f5f0`→`text` · `#707070`→`sub` · `#4a4a4a`→`hint` · `#8a8a8a`→`muted` · `#d4af37`→`gold` |
| 새 키 추가 | `good: "#5a9e6f"` · `info: "#4a8fc9"` · `bad: "#e05252"` |
| 계단 정의 | `theme.jsx`에 `SPACE = [4, 8, 12, 16, 20, 24, 32]` · `RADIUS = { sm: 4, md: 8, lg: 12, xl: 16 }` · `FONT_SIZE = [11, 12, 13, 14, 16, 18, 22, 28]`를 export로 **정의만** 한다. 이번 단계에서 화면에 적용하지 않는다 |
| 테마에 없는 회색 | `#555` · `#232323` · `#2f2f2f` · `#3a3a3a` · `#1a1a1a` · `#5a5a5a` 등은 그대로 둔다 (값이 바뀌면 안 되므로) |
| 대소문자 | `#D4AF37`처럼 대문자로 적힌 같은 색도 대상 |

## 한다

- 위 표의 12개 색이 **값 전체로** 적힌 곳을 `THEME.키`로 바꾼다.
- 문자열 안에 섞인 색은 템플릿 문자열로 바꾼다. 결과 문자열이 글자 하나까지 같아야 한다.
  예: `"1px solid #d4af37"` → `` `1px solid ${THEME.gold}` ``
- `rgba(212,175,55,0.12)`처럼 이미 `THEME.goldDim`과 같은 값은 그 키로. 투명도가 다른 rgba는 그대로 둔다.
- PR을 셋으로 나눈다. 앞 PR이 병합된 뒤 다음을 만든다.

| PR | 범위 |
|---|---|
| 2a | `theme.jsx`(새 키·계단) + `StatsTab`·`BodyTab`을 뺀 `src/components/*` |
| 2b | `src/components/StatsTab.jsx` · `src/components/BodyTab.jsx` |
| 2c | `src/App.jsx` |

## 안 한다

- 색 값·간격·글자 크기·모서리·문구·이모지 변경. 전부 뒤 단계 일이다.
- 컴포넌트 구조 변경, 파일 이동, 이름 바꾸기, 함께 하는 정리.
- `PROFILE_COLORS`와 차트 계열 색 배열 변경.

## 금지 파일

`api/` · `.claude/` · `eslint.config.js` · `vite.config.js` · `vercel.json` · `package.json` ·
`src/utils.js` · `src/bodyMetrics.js` · `src/adaptiveTDEE.js` · `src/analysisExport.js` ·
`src/reminders.js` · `src/healthEvents.js` · `src/__tests__/fixtures/`

테스트 파일은 고칠 일이 없어야 한다. 테스트가 깨지면 화면 출력이 달라졌다는 뜻이므로 코드를 되돌린다.

## 애매할 때

되돌리기 쉬운 쪽(바꾸지 않고 그대로 두기)을 고르고, PR 본문 "남긴 것" 표에 위치와 이유를 적고 계속한다.

## 완료 기준

- `npx eslint src api --max-warnings=0` 통과
- `npx vitest run` 전체 통과, 테스트 파일 변경 0, 골든셋 값 변경 0
- 바꾸기 전과 후에 같은 화면을 렌더링해 스타일 문자열이 같은지 비교한 결과를 PR 본문에 적는다
  (예: 기존 smoke 테스트가 그리는 DOM의 `innerHTML`을 두 커밋에서 뽑아 비교. 비교용 임시 스크립트는 커밋하지 않는다)
- CI 녹색, Vercel 프리뷰 Ready

## 보고 형식 (PR 본문)

1. 바꾼 곳 수: 파일별 표
2. 남긴 것: 위치 · 이유
3. 동일성 확인 결과
4. 게이트 결과(ESLint · 테스트 수)

병합은 운영 파트너 채팅에서 '머지'.
