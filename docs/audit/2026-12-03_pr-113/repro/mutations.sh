#!/usr/bin/env bash
# PR #113 감사 — 변이 확인(시험이 코드 오류를 잡는가). 저장소는 건드리지 않고 복사본만 바꾼다.
# 실행(저장소 루트, 끝 해시 eb6ecf3 체크아웃 상태): bash docs/audit/2026-12-03_pr-113/repro/mutations.sh
set -u
S=$(mktemp -d); cp -r src package.json vitest.config.js "$S"/; ln -s "$PWD/node_modules" "$S/node_modules"; cd "$S"
run(){ npx vitest run src/__tests__/home-tab.test.jsx src/__tests__/net-cal.test.jsx src/__tests__/workout-streak.test.js src/__tests__/landscape.smoke.test.jsx src/__tests__/netcalcard.test.jsx src/__tests__/streak-rest.test.jsx 2>&1 | grep -E "Tests "; }
mut(){ cp "$2" "$2.bak"; python3 - "$2" "$3" "$4" <<'PY'
import sys
f,a,b=sys.argv[1:]; s=open(f).read(); assert a in s, "pattern missing: "+a; open(f,'w').write(s.replace(a,b,1))
PY
echo "== $1: $(run)"; mv "$2.bak" "$2"; }
echo "baseline: $(run)"
H=src/components/HomeTab.jsx
mut M1-섭취타일값 $H '["diet", "섭취", fmt(totals.k)' '["diet", "섭취", fmt(nc.adj)'
mut M2-시간대합계삭제 $H '{g.mealCount > 0 && `P${g.p} C${g.c} F${g.f} · ${fmt(g.k)}`}' ''
mut M3-판정글자 $H '<span style={{ color: tone, fontWeight: 500 }}>{nc.status}</span>' '<span>적정</span>'
mut M4-다이얼범위 $H 'min={dMin} max={dMax}' 'min={0} max={99999}'
mut M5-경계75 src/netCal.js 't * 0.75' 't * 0.70'
mut M6-경계le src/netCal.js 'adj <= t ? 2' 'adj < t ? 2'
mut M7-휴식연속 src/workoutStreak.js 'const dayKeeps = (ds) => dayHasEx(ds) || dayIsRest(ds);' 'const dayKeeps = (ds) => dayHasEx(ds);'
mut M8-가로2열 $H 'gridTemplateColumns: "1fr 1fr"' 'gridTemplateColumns: "1fr"'
mut M10-토글 $H '<Chip onClick={onToggleRest}' '<Chip onClick={undefined}'
mut M11-탄수목표 $H 't={adjustedC}' 't={homeTargets.c}'
mut M12-도장 $H 'days={streak.cur}' 'days={streak.longest}'
mut M13-배너이동 $H 'onGoTab("body")' 'onGoTab("diet")'
# 감사 때 본 결과: baseline 64 통과 · M1·M2·M4·M12 는 64 통과(못 잡음) · 나머지는 실패(잡음)
