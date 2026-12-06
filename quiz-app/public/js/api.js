// 前端只调用自己部署的后端接口；大模型 key、数据库密钥都在服务端，前端不接触。
const API = {
  async listRecords() {
    try {
      const r = await fetch('/api/records');
      if (!r.ok) throw new Error('records http ' + r.status);
      return await r.json();
    } catch (e) {
      return JSON.parse(localStorage.getItem('quiz_records_local') || '[]');
    }
  },
  async saveRecord(rec) {
    try {
      const r = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rec)
      });
      if (!r.ok) throw new Error('save http ' + r.status);
      return await r.json();
    } catch (e) {
      const ls = JSON.parse(localStorage.getItem('quiz_records_local') || '[]');
      ls.unshift(rec);
      localStorage.setItem('quiz_records_local', JSON.stringify(ls));
      return rec;
    }
  },
  async clearRecords() {
    try {
      const r = await fetch('/api/records', { method: 'DELETE' });
      if (!r.ok) throw new Error('clear http ' + r.status);
    } catch (e) {
      // 后端不可用时只清本地缓存
    }
    localStorage.removeItem('quiz_records_local');
  },
  async judge(payload) {
    const r = await fetch('/api/judge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error(t || 'judge http ' + r.status);
    }
    return await r.json();
  }
};
