// 云端答题记录读写（Cloudflare Pages Function + D1）。
// 数据库绑定名为 DB，密钥不进前端。
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function parseMissed(text) {
  if (!text) return [];
  try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; }
  catch { return []; }
}

// 读取全部记录，按时间倒序
export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return json({ error: 'D1 数据库未绑定（DB）' }, 500);
  try {
    const { results } = await env.DB.prepare(
      'SELECT * FROM quiz_records ORDER BY created_at DESC'
    ).all();
    const list = (results || []).map(r => ({ ...r, missed: parseMissed(r.missed) }));
    return json(list);
  } catch (e) {
    return json({ error: '读取记录失败', detail: String(e) }, 500);
  }
}

// 新增一条记录
export async function onRequestPost(context) {
  const { env } = context;
  if (!env.DB) return json({ error: 'D1 数据库未绑定（DB）' }, 500);

  let rec;
  try { rec = await context.request.json(); }
  catch { return json({ error: '请求体不是合法 JSON' }, 400); }

  try {
    await env.DB.prepare(`
      INSERT INTO quiz_records
        (question_id, "group", priority, question, user_answer, verdict,
         score, missed, comment, reference, extra, mode, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      rec.question_id ?? '',
      rec.group ?? '',
      rec.priority ?? '',
      rec.question ?? '',
      rec.user_answer ?? '',
      rec.verdict ?? '',
      rec.score ?? null,
      JSON.stringify(rec.missed || []),
      rec.comment ?? '',
      rec.reference ?? '',
      rec.extra ?? '',
      rec.mode ?? '',
      rec.created_at ?? new Date().toISOString()
    ).run();
    return json(rec);
  } catch (e) {
    return json({ error: '写入记录失败', detail: String(e) }, 500);
  }
}
