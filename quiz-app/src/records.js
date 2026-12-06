// 云端答题记录读写（Worker + D1）。数据库绑定名 DB，密钥不进前端。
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

export async function handleRecords(request, env) {
  if (!env.DB) return json({ error: 'D1 数据库未绑定（DB）' }, 500);

  if (request.method === 'GET') {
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

  if (request.method === 'POST') {
    let rec;
    try { rec = await request.json(); }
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

  if (request.method === 'DELETE') {
    try {
      await env.DB.prepare('DELETE FROM quiz_records').run();
      return json({ cleared: true });
    } catch (e) {
      return json({ error: '清空记录失败', detail: String(e) }, 500);
    }
  }

  return json({ error: 'method not allowed' }, 405);
}
