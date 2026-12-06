// api/analyze-body.js — Vercel Serverless Function
// 체성분 변화를 분석하고 AI 코칭 피드백을 제공합니다.

import { checkOrigin, rateLimit } from "./_lib/security.js";
import { requireAiAuth } from "./_lib/ai-auth.js";
import { checkBodyPayload, logSnippet } from "./_lib/ai-input.js";

export default async function handler(req, res) {
  if (!checkOrigin(req, res)) return;
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  // 분당 20회 제한 (체성분 분석은 식단보다 호출 빈도 낮음)
  if (!(await rateLimit(req, res, { key: "analyze-body", max: 20, windowSec: 60 }))) return;
  // 로그인 확인 — AI_ALLOWED_UIDS가 없으면 그냥 통과(기존 동작)
  if (!(await requireAiAuth(req, res))) return;

  // 입력 검사(보안 감사 P0-2) — 프롬프트에 끼워 넣는 칸마다 숫자·빈 값·짧은 글만.
  // 앱이 보내는 숫자·날짜는 그대로 통과하고 프롬프트도 예전과 같다.
  const check = checkBodyPayload(req.body);
  if (!check.ok) return res.status(400).json({ error: check.error });
  const { current, previous, dietSummary, exerciseSummary, goals } = req.body;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "API key not configured" });

  try {
    let prompt = `체성분 변화를 분석하고 한국어로 짧은 코칭 피드백을 주세요. 반드시 아래 JSON 형식만 반환하세요.

현재 측정: 체중 ${current.weight}kg, 골격근량 ${current.muscle}kg, 체지방률 ${current.fatPct}%, 인바디 점수 ${current.score || "없음"}`;

    if (previous) {
      prompt += `\n이전 측정 (${previous.date}): 체중 ${previous.weight}kg, 골격근량 ${previous.muscle}kg, 체지방률 ${previous.fatPct}%`;
    }

    if (dietSummary) {
      prompt += `\n측정 사이 식단: 일평균 단백질 ${dietSummary.avgP}g, 칼로리 ${dietSummary.avgK}kcal, 기록일수 ${dietSummary.days}일`;
    }

    if (exerciseSummary) {
      prompt += `\n측정 사이 운동: 총 ${exerciseSummary.totalSessions}회, 일평균 소모 ${exerciseSummary.avgBurn}kcal`;
    }

    if (goals) {
      prompt += `\n목표: 체중 ${goals.weight}kg, 체지방률 ${goals.fatPct}%, 골격근량 ${goals.muscle}kg`;
    }

    prompt += `\n\nJSON 형식:
{"coaching":"2~3문장 코칭 피드백 (변화 분석 + 식단운동 연계 + 조언)"}`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 300,
        messages: [{ role: "user", content: prompt }]
      })
    });

    if (!response.ok) {
      return res.status(502).json({ error: "AI 분석 실패", detail: response.status });
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || "";
    const jsonMatch = text.match(/\{[^}]+\}/);
    if (!jsonMatch) {
      console.error("analyze-body parse fail:", logSnippet(text));
      return res.status(500).json({ error: "AI 응답 파싱 실패" });
    }

    const result = JSON.parse(jsonMatch[0]);
    return res.status(200).json({ success: true, coaching: result.coaching || text });
  } catch (e) {
    console.error("analyze-body error:", e);
    // e.message·AI 원문은 응답에 싣지 않는다(보안 감사 P1-17) — 위 로그로만 남긴다
    return res.status(500).json({ error: "서버 오류" });
  }
}
