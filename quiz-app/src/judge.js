// 大模型评判代理（Worker）。API Key 只在服务端 Secret，前端代码不接触。
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

export async function handleJudge(request, env) {
  let payload;
  try { payload = await request.json(); }
  catch { return json({ error: '请求体不是合法 JSON' }, 400); }

  const { question, reference, userAnswer } = payload;
  if (!question || !reference || !userAnswer) return json({ error: '缺少题目/参考口径/回答' }, 400);

  const apiKey = env.LLM_API_KEY;
  if (!apiKey) return json({ error: 'LLM_API_KEY 未在环境变量/Secret 中配置' }, 500);

  const base = env.LLM_BASE_URL || 'https://api.deepseek.com/v1';
  const model = env.LLM_MODEL || 'deepseek-chat';

  const system = [
    '你是大学生竞赛答辩评委。【参考口径要点】来自项目官方文档，是唯一标准答案，评判只能依据它。',
    '禁止引入参考口径之外的任何事实、数据、要点或标准，禁止补充文档里没有的内容；用户回答与口径不一致，即视为未覆盖或错误。',
    '只输出 JSON，不要解释、不要代码块：',
    '{"verdict":"correct|partial|wrong","score":0到100的整数,"missed":["漏掉的要点，必须照搬参考口径原文，不得改写、概括或新增"],"comment":"一句点评，只能基于参考口径，不得给文档没有的结论"}。',
    '要点基本覆盖且无明显错误为 correct；覆盖大部分为 partial；偏离或很少覆盖为 wrong。'
  ].join('\n');
  const user = `【题目】${question}\n【参考口径要点】${reference}\n【用户回答】${userAnswer}`;

  try {
    const llm = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      })
    });

    if (!llm.ok) {
      const t = await llm.text();
      return json({ error: '模型调用失败', detail: t }, 502);
    }

    const data = await llm.json();
    let content = data.choices?.[0]?.message?.content || '{}';
    content = content.replace(/^```json\s*/i, '').replace(/^```/, '').replace(/```$/, '').trim();

    let parsed;
    try { parsed = JSON.parse(content); }
    catch { return json({ error: '模型返回不是合法 JSON', detail: content }, 502); }

    return json({
      verdict: ['correct', 'partial', 'wrong'].includes(parsed.verdict) ? parsed.verdict : 'partial',
      score: Number.isFinite(+parsed.score) ? Math.max(0, Math.min(100, +parsed.score)) : 60,
      missed: Array.isArray(parsed.missed) ? parsed.missed : [],
      comment: typeof parsed.comment === 'string' ? parsed.comment : ''
    });
  } catch (e) {
    return json({ error: '评判失败', detail: String(e) }, 500);
  }
}
