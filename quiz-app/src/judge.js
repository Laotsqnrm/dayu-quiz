// 大模型评判代理（Worker）。API Key 只在服务端 Secret，前端代码不接触。
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

const SCORE_RULE = [
  '你是大学生竞赛答辩评委。【参考口径要点】来自项目官方文档，是唯一标准答案，评判只能依据它。',
  '禁止引入参考口径之外的任何事实、数据、要点或标准，禁止补充文档里没有的内容；用户回答与口径不一致，即视为未覆盖或错误。',
  '评分必须按实际覆盖比例连续给分：先把参考口径拆成若干独立要点，每覆盖一个要点得相应分，score = 已覆盖要点数 / 总要点数 × 100，取整数；含明显错误的要点酌情扣分。',
  '禁止套用 100/60/20 等固定档位分，分数必须随覆盖比例连续变化。',
  'verdict 只是粗略标签：score ≥85 为 correct，50–84 为 partial，<50 为 wrong；真正成绩以 score 为准。'
].join('\n');

function normalize(item) {
  const verdict = ['correct', 'partial', 'wrong'].includes(item.verdict) ? item.verdict : 'partial';
  const score = Number.isFinite(+item.score) ? Math.max(0, Math.min(100, +item.score)) : 60;
  return {
    verdict,
    score,
    missed: Array.isArray(item.missed) ? item.missed : [],
    comment: typeof item.comment === 'string' ? item.comment : ''
  };
}

export async function handleJudge(request, env) {
  let payload;
  try { payload = await request.json(); }
  catch { return json({ error: '请求体不是合法 JSON' }, 400); }

  const apiKey = env.LLM_API_KEY;
  if (!apiKey) return json({ error: 'LLM_API_KEY 未在环境变量/Secret 中配置' }, 500);

  const base = env.LLM_BASE_URL || 'https://api.deepseek.com/v1';
  const model = env.LLM_MODEL || 'deepseek-chat';

  // 批量模式：items = [{ question, reference, userAnswer }]
  if (Array.isArray(payload.items) && payload.items.length) {
    const items = payload.items;
    const system = SCORE_RULE + '\n' +
      '本次有多道题，请按题目顺序逐条评判，只输出一个 JSON 数组，不要解释、不要代码块，' +
      '数组第 i 个元素对应第 i 道题；每条对象为 ' +
      '{"verdict":"correct|partial|wrong","score":0到100的整数,"missed":["照搬参考口径原文的漏点"],"comment":"一句点评"}。';
    const user = items.map((it, i) =>
      `第 ${i + 1} 题\n【题目】${it.question}\n【参考口径要点】${it.reference}\n【用户回答】${it.userAnswer}`
    ).join('\n\n');

    try {
      const llm = await fetch(base + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
        body: JSON.stringify({
          model, temperature: 0.1,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
        })
      });
      if (!llm.ok) return json({ error: '模型调用失败', detail: await llm.text() }, 502);
      const data = await llm.json();
      let content = data.choices?.[0]?.message?.content || '[]';
      content = content.replace(/^```json\s*/i, '').replace(/^```/, '').replace(/```$/, '').trim();
      let arr;
      try { arr = JSON.parse(content); }
      catch { return json({ error: '模型返回不是合法 JSON', detail: content }, 502); }
      if (!Array.isArray(arr)) arr = [arr];
      const results = items.map((_, i) => normalize(arr[i] || {}));
      return json({ results });
    } catch (e) {
      return json({ error: '批量评判失败', detail: String(e) }, 500);
    }
  }

  // 单题模式
  const { question, reference, userAnswer } = payload;
  if (!question || !reference || !userAnswer) return json({ error: '缺少题目/参考口径/回答' }, 400);

  const system = SCORE_RULE + '\n' +
    '只输出 JSON，不要解释、不要代码块：' +
    '{"verdict":"correct|partial|wrong","score":0到100的整数,"missed":["照搬参考口径原文的漏点"],"comment":"一句点评"}。';
  const user = `【题目】${question}\n【参考口径要点】${reference}\n【用户回答】${userAnswer}`;

  try {
    const llm = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify({
        model, temperature: 0.1,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
      })
    });
    if (!llm.ok) return json({ error: '模型调用失败', detail: await llm.text() }, 502);
    const data = await llm.json();
    let content = data.choices?.[0]?.message?.content || '{}';
    content = content.replace(/^```json\s*/i, '').replace(/^```/, '').replace(/```$/, '').trim();
    let parsed;
    try { parsed = JSON.parse(content); }
    catch { return json({ error: '模型返回不是合法 JSON', detail: content }, 502); }
    return json(normalize(parsed));
  } catch (e) {
    return json({ error: '评判失败', detail: String(e) }, 500);
  }
}
