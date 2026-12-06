// ===== 状态 =====
const app = document.getElementById('app');
let state = {
  view: 'home',
  mode: 'self',                 // self 自测对照 | ai 模型评判（顺序练习用）
  records: [],
  practice: { index: 0, drafts: {}, last: null },
  exam: { active: false, queue: [], index: 0, answers: [], grading: false },
  examSummary: null,
  detail: null
};

const PRIO_TAG = { '★': 't-star', '▲': 't-up', '●': 't-ok' };
const VERDICT_LABEL = { correct: '答对', partial: '部分对', wrong: '答错' };
const VERDICT_CLS = { correct: 'v-correct', partial: 'v-partial', wrong: 'v-wrong' };
const MODE_LABEL = { self: '自测', ai: 'AI 评判', 'exam-ai': '考试·AI', 'exam-summary': '考试总结' };

function isSummary(r) { return r.mode === 'exam-summary'; }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function shuffle(a) {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function init() {
  state.records = await API.listRecords();
  render();
}

function wrongIds() {
  return [...new Set(state.records.filter(r => !isSummary(r) && (Number(r.score) || 0) < 60).map(r => r.question_id))];
}

function render() {
  document.querySelectorAll('.navbtn').forEach(b =>
    b.classList.toggle('active', b.dataset.nav === state.view));
  if (state.view === 'home') renderHome();
  else if (state.view === 'practice') renderPractice();
  else if (state.view === 'exam') renderExam();
  else if (state.view === 'exam-result') renderExamResult();
  else if (state.view === 'exam-detail') renderExamDetail();
  else if (state.view === 'history') renderHistory();
  else if (state.view === 'stats') renderStats();
}

// ===== 首页：顺序练习 / 随机考试 两个模块 =====
function renderHome() {
  const pool = state.records.filter(r => !isSummary(r));
  const total = pool.length;
  const passed = pool.filter(r => (Number(r.score) || 0) >= 60);
  const acc = total ? Math.round(passed.length / total * 100) : 0;
  app.innerHTML = `
    <div class="card">
      <h2>顺序练习</h2>
      <p class="muted">按题库顺序做题，可上一道 / 下一道，也可直接跳转题目；提交即按当前模式判分。</p>
      <div class="mode-switch">
        <label><input type="radio" name="mode" value="self" ${state.mode === 'self' ? 'checked' : ''}> 自测对照（不调模型）</label>
        <label><input type="radio" name="mode" value="ai" ${state.mode === 'ai' ? 'checked' : ''}> AI 评判</label>
      </div>
      <button class="btn btn-primary" id="btn-practice">开始顺序练习</button>
    </div>
    <div class="card">
      <h2>随机考试</h2>
      <p class="muted">随机抽题，答题时可来回翻看；交卷后统一由大模型评分，出总分和逐题回顾。</p>
      <div class="row">
        <span>考试题量：</span>
        <input id="exam-count" type="number" min="1" max="${QUESTIONS.length}" value="30" style="width:80px">
        <button class="btn btn-blue" id="btn-exam">开始随机考试（满分 100）</button>
      </div>
      <p class="muted">累计 ${total} 题 · 通过率 ${acc}%（≥60 分）· 题库 ${QUESTIONS.length} 题</p>
    </div>`;

  app.querySelectorAll('input[name=mode]').forEach(r =>
    r.addEventListener('change', e => state.mode = e.target.value));
  document.getElementById('btn-practice').onclick = startPractice;
  document.getElementById('btn-exam').onclick = startExam;
}

// ===== 顺序练习 =====
function startPractice() {
  state.practice = { index: 0, drafts: {}, last: null };
  state.view = 'practice';
  render();
}

function currentPracticeQ() { return QUESTIONS[state.practice.index]; }

function savePracticeDraft() {
  const ta = document.getElementById('answer');
  if (ta) state.practice.drafts[currentPracticeQ().id] = ta.value;
}

function gotoPractice(i) {
  savePracticeDraft();
  state.practice.index = Math.max(0, Math.min(QUESTIONS.length - 1, i));
  renderPractice();
}

function renderPractice() {
  const q = currentPracticeQ();
  const idx = state.practice.index;
  const draft = state.practice.drafts[q.id] || '';
  const last = state.practice.last;
  const options = QUESTIONS.map((x, i) =>
    `<option value="${i}" ${i === idx ? 'selected' : ''}>${x.id} · ${esc(x.question.slice(0, 24))}</option>`).join('');

  app.innerHTML = `
    <div class="card">
      <div class="exam-bar">顺序练习 · 第 ${idx + 1}/${QUESTIONS.length} 题</div>
      <div class="qmeta">
        <span class="tag ${PRIO_TAG[q.priority] || 't-ok'}">${q.priority}</span>
        分组 ${q.group} · 题号 ${q.id}
      </div>
      <div class="question">${esc(q.question)}</div>
      <textarea id="answer" placeholder="在这里打字作答…">${esc(draft)}</textarea>
      <div class="row">
        <button class="btn btn-ghost" id="btn-prev" ${idx === 0 ? 'disabled' : ''}>上一道</button>
        <button class="btn btn-ghost" id="btn-next" ${idx === QUESTIONS.length - 1 ? 'disabled' : ''}>下一道</button>
        <select id="jump" style="flex:1">${options}</select>
      </div>
      <div class="row">
        <button class="btn btn-primary" id="btn-submit">${state.mode === 'ai' ? '提交并让 AI 评判' : '提交，对答案'}</button>
        <button class="btn btn-ghost" id="btn-home">回首页</button>
      </div>
      <p class="muted" id="hint"></p>
    </div>
    ${last ? `<div class="card">${practiceResultHtml(last)}</div>` : ''}`;

  document.getElementById('answer').addEventListener('input', savePracticeDraft);
  document.getElementById('btn-prev').onclick = () => gotoPractice(idx - 1);
  document.getElementById('btn-next').onclick = () => gotoPractice(idx + 1);
  document.getElementById('jump').onchange = e => gotoPractice(Number(e.target.value));
  document.getElementById('btn-home').onclick = () => { state.view = 'home'; render(); };
  document.getElementById('btn-submit').onclick = submitPractice;
}

async function submitPractice() {
  const q = currentPracticeQ();
  const ans = (document.getElementById('answer').value || '').trim();
  if (!ans) { alert('先写一句回答再提交'); return; }
  savePracticeDraft();

  if (state.mode === 'self') { renderPracticeSelfReview(q, ans); return; }

  const hint = document.getElementById('hint');
  hint.textContent = 'AI 评判中…';
  try {
    const res = await API.judge({
      question: q.question,
      reference: (q.answer + ' ' + (q.extra || '')).trim(),
      userAnswer: ans
    });
    const rec = buildRecord(q, ans, res.verdict, res.score, res.missed || [], res.comment || '', 'ai');
    await API.saveRecord(rec);
    state.records.unshift(rec);
    state.practice.last = rec;
    renderPractice();
  } catch (e) {
    hint.textContent = 'AI 评判不可用：' + esc(e.message) + '，可切回自测对照。';
  }
}

function renderPracticeSelfReview(q, ans) {
  let verdict = 'partial';
  const defaultScore = { correct: 100, partial: 60, wrong: 20 };
  const box = document.createElement('div');
  box.className = 'card';
  box.innerHTML = `
    <p class="muted">你的回答：</p>
    <div class="ref" style="background:#fff;border-left-color:var(--line)">${esc(ans)}</div>
    <div class="ref"><b>参考口径：</b>${esc(q.answer)}</div>
    ${q.extra ? `<div class="extra">补充：${esc(q.extra)}</div>` : ''}
    <div class="row">
      <span>对照要点，自评：</span>
      <button class="btn btn-amber" data-verdict="partial">部分对</button>
      <button class="btn btn-blue" data-verdict="correct">答对</button>
      <button class="btn btn-red" data-verdict="wrong">答错</button>
    </div>
    <div class="row">
      <span>分数（0–100）：</span>
      <input id="self-score" type="number" min="0" max="100" value="60" style="width:90px">
      <button class="btn btn-primary" id="btn-self-save">提交自评</button>
    </div>`;
  app.appendChild(box);
  const scoreInput = box.querySelector('#self-score');
  box.querySelectorAll('[data-verdict]').forEach(b => b.onclick = () => {
    verdict = b.dataset.verdict;
    scoreInput.value = defaultScore[verdict];
  });
  box.querySelector('#btn-self-save').onclick = async () => {
    let score = Number(scoreInput.value);
    if (!Number.isFinite(score)) score = defaultScore[verdict];
    score = Math.max(0, Math.min(100, Math.round(score)));
    const rec = buildRecord(q, ans, verdict, score, [], '自测自评', 'self');
    await API.saveRecord(rec);
    state.records.unshift(rec);
    state.practice.last = rec;
    renderPractice();
  };
}

function practiceResultHtml(rec) {
  return `
    <div class="verdict ${VERDICT_CLS[rec.verdict]}">
      ${VERDICT_LABEL[rec.verdict]}${rec.score != null ? ' · ' + rec.score + ' 分' : ''}
    </div>
    ${rec.comment ? `<p>${esc(rec.comment)}</p>` : ''}
    ${rec.missed && rec.missed.length ? `<div class="missed"><b>漏掉的要点：</b><ul>${rec.missed.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
    <div class="ref"><b>参考口径：</b>${esc(rec.reference)}</div>
    ${rec.extra ? `<div class="extra">补充：${esc(rec.extra)}</div>` : ''}`;
}

// ===== 随机考试 =====
function startExam() {
  let count = parseInt(document.getElementById('exam-count').value, 10);
  if (!Number.isFinite(count)) count = 30;
  count = Math.max(1, Math.min(count, QUESTIONS.length));
  const queue = shuffle(QUESTIONS).slice(0, count);
  state.exam = {
    active: true, queue, index: 0,
    answers: queue.map(q => ({ q, ans: '' })),
    grading: false
  };
  state.view = 'exam';
  render();
}

function saveExamAns() {
  const ta = document.getElementById('answer');
  if (ta) state.exam.answers[state.exam.index].ans = ta.value;
}

function gotoExam(i) {
  saveExamAns();
  state.exam.index = Math.max(0, Math.min(state.exam.queue.length - 1, i));
  renderExam();
}

function renderExam() {
  const ex = state.exam;
  const cur = ex.answers[ex.index];
  const q = cur.q;
  const options = ex.answers.map((a, i) =>
    `<option value="${i}" ${i === ex.index ? 'selected' : ''}>第 ${i + 1} 题 · ${esc(a.q.id)}</option>`).join('');

  app.innerHTML = `
    <div class="card">
      <div class="exam-bar">随机考试 · 第 ${ex.index + 1}/${ex.queue.length} 题${ex.grading ? ' · 评分中…' : ''}</div>
      <div class="qmeta">
        <span class="tag ${PRIO_TAG[q.priority] || 't-ok'}">${q.priority}</span>
        分组 ${q.group} · 题号 ${q.id}
      </div>
      <div class="question">${esc(q.question)}</div>
      <textarea id="answer" placeholder="在这里打字作答，交卷后统一评分…">${esc(cur.ans)}</textarea>
      <div class="row">
        <button class="btn btn-ghost" id="btn-prev" ${ex.index === 0 ? 'disabled' : ''}>上一道</button>
        <button class="btn btn-ghost" id="btn-next" ${ex.index === ex.queue.length - 1 ? 'disabled' : ''}>下一道</button>
        <select id="jump" style="flex:1">${options}</select>
      </div>
      <div class="row">
        <button class="btn btn-primary" id="btn-submit-exam">交卷评分</button>
        <button class="btn btn-ghost" id="btn-home">回首页</button>
      </div>
      <p class="muted" id="hint"></p>
    </div>`;

  document.getElementById('answer').addEventListener('input', () => cur.ans = document.getElementById('answer').value);
  document.getElementById('btn-prev').onclick = () => gotoExam(ex.index - 1);
  document.getElementById('btn-next').onclick = () => gotoExam(ex.index + 1);
  document.getElementById('jump').onchange = e => gotoExam(Number(e.target.value));
  document.getElementById('btn-home').onclick = () => { state.view = 'home'; state.exam.active = false; render(); };
  document.getElementById('btn-submit-exam').onclick = submitExam;
}

async function submitExam() {
  const ex = state.exam;
  saveExamAns();
  const empty = ex.answers.filter(a => !a.ans.trim());
  if (empty.length && !confirm(`还有 ${empty.length} 题没作答，确定交卷吗？`)) return;

  ex.grading = true;
  document.getElementById('hint').textContent = '交卷成功，大模型正在统一评分…';
  document.getElementById('btn-submit-exam').disabled = true;

  try {
    const res = await API.judge({
      items: ex.answers.map(a => ({
        question: a.q.question,
        reference: (a.q.answer + ' ' + (a.q.extra || '')).trim(),
        userAnswer: a.ans
      }))
    });
    const results = res.results || [];
    const n = ex.queue.length;
    const weight = 100 / n;
    let total = 0;
    const counts = { correct: 0, partial: 0, wrong: 0 };
    const items = ex.answers.map((a, i) => {
      const r = results[i] || { verdict: 'wrong', score: 0, missed: [], comment: '' };
      const s = Number(r.score) || 0;
      total += (s / 100) * weight;
      counts[r.verdict] = (counts[r.verdict] || 0) + 1;
      return {
        question_id: a.q.id, group: a.q.group, priority: a.q.priority,
        question: a.q.question, user_answer: a.ans,
        verdict: r.verdict, score: s, missed: r.missed || [],
        comment: r.comment || '', reference: a.q.answer, extra: a.q.extra || ''
      };
    });
    total = Math.round(total * 10) / 10;

    for (const it of items) {
      const rec = { ...it, mode: 'exam-ai', created_at: new Date().toISOString() };
      await API.saveRecord(rec);
      state.records.unshift(rec);
    }

    const summaryVerdict = total >= 85 ? 'correct' : total >= 50 ? 'partial' : 'wrong';
    const summaryRec = {
      question_id: 'EXAM-' + Date.now(),
      group: '', priority: '',
      question: `随机考试（${n} 题）· 总分`,
      user_answer: '', verdict: summaryVerdict, score: total,
      missed: [], comment: `答对 ${counts.correct} · 部分对 ${counts.partial} · 答错 ${counts.wrong}`,
      reference: '', extra: JSON.stringify({ total, n, counts, items }),
      mode: 'exam-summary', created_at: new Date().toISOString()
    };
    await API.saveRecord(summaryRec);
    state.records.unshift(summaryRec);

    state.examSummary = { total, n, counts, items, summaryRec };
    state.exam.active = false;
    state.view = 'exam-result';
    render();
  } catch (e) {
    ex.grading = false;
    document.getElementById('hint').textContent = '评分失败：' + esc(e.message);
    document.getElementById('btn-submit-exam').disabled = false;
  }
}

// ===== 考试结果 / 详情（共用回顾视图） =====
function reviewHtml(data) {
  const list = data.items.map((a, i) => `
    <div class="exam-item">
      <div class="ei-head">${i + 1}. ${esc(a.question_id)} · ${esc(a.question)}</div>
      <div class="ha">你的回答：${esc(a.user_answer)}</div>
      <div class="ei-score ${VERDICT_CLS[a.verdict]}">${VERDICT_LABEL[a.verdict]} · ${a.score ?? '-'} 分</div>
      ${a.missed && a.missed.length ? `<div class="ha">漏掉：${esc(a.missed.join('、'))}</div>` : ''}
      <div class="ref"><b>参考口径：</b>${esc(a.reference)}</div>
      ${a.extra ? `<div class="extra">补充：${esc(a.extra)}</div>` : ''}
    </div>`).join('');
  return `
    <div class="card">
      <div class="exam-total">${data.total} <span class="muted">/ 100 分</span></div>
      <p class="muted">共 ${data.n} 题 · 答对 ${data.counts.correct} · 部分对 ${data.counts.partial} · 答错 ${data.counts.wrong}</p>
    </div>
    <div class="card">${list}</div>`;
}

function renderExamResult() {
  const s = state.examSummary;
  app.innerHTML = reviewHtml(s) + `
    <div class="card">
      <div class="row">
        <button class="btn btn-primary" id="btn-reexam">再考一次</button>
        <button class="btn btn-ghost" id="btn-home">回首页</button>
      </div>
    </div>`;
  document.getElementById('btn-reexam').onclick = startExam;
  document.getElementById('btn-home').onclick = () => { state.view = 'home'; render(); };
}

function renderExamDetail() {
  const d = state.detail;
  app.innerHTML = reviewHtml(d) + `
    <div class="card">
      <div class="row">
        <button class="btn btn-ghost" id="btn-back">返回历史记录</button>
      </div>
    </div>`;
  document.getElementById('btn-back').onclick = () => { state.view = 'history'; render(); };
}

// ===== 历史记录 =====
function renderHistory() {
  const groups = ['全部', ...'ABCDEFGHIJKLM'.split('')];
  app.innerHTML = `
    <div class="card">
      <div class="row">
        <h2>历史记录</h2>
        <button class="btn btn-danger" id="btn-clear" style="margin-left:auto">清空全部记录</button>
      </div>
      <div class="row">
        <select id="f-source">
          <option value="全部">全部类型</option>
          <option value="练习">练习记录</option>
          <option value="考试">考试记录</option>
        </select>
        <select id="f-verdict">
          <option value="全部">全部判定</option>
          <option value="correct">答对</option>
          <option value="partial">部分对</option>
          <option value="wrong">答错</option>
        </select>
        <select id="f-group">${groups.map(g => `<option value="${g}">${g === '全部' ? '全部分组' : '分组 ' + g}</option>`).join('')}</select>
      </div>
      <div id="h-list"></div>
    </div>`;

  const draw = () => {
    const fs = document.getElementById('f-source').value;
    const fv = document.getElementById('f-verdict').value;
    const fg = document.getElementById('f-group').value;
    const list = state.records.filter(r => {
      const isExam = r.mode === 'exam-ai' || r.mode === 'exam-summary';
      const matchSource = fs === '全部' || (fs === '考试' ? isExam : !isExam);
      return matchSource && (fv === '全部' || r.verdict === fv) && (fg === '全部' || r.group === fg);
    });
    document.getElementById('h-list').innerHTML = list.length
      ? list.map((r, idx) => historyItemHtml(r, idx)).join('')
      : '<p class="muted">暂无记录</p>';
    list.forEach((r, idx) => {
      if (isSummary(r)) {
        const el = document.getElementById('rec-' + idx);
        if (el) el.onclick = () => openExamDetail(r);
      }
    });
  };

  function historyItemHtml(r, idx) {
    const score = r.score != null ? ` · ${r.score} 分` : '';
    const verdictHtml = r.verdict
      ? `<span class="${VERDICT_CLS[r.verdict]}">${VERDICT_LABEL[r.verdict] || r.verdict}${score}</span>` : '';
    if (isSummary(r)) {
      let d = null;
      try { d = JSON.parse(r.extra || 'null'); } catch { d = null; }
      const meta = d ? `共 ${d.n} 题 · 答对 ${d.counts.correct} · 部分对 ${d.counts.partial} · 答错 ${d.counts.wrong}` : (r.comment || '');
      return `
        <div class="hitem exam-record" id="rec-${idx}" style="cursor:pointer;border-color:var(--blue)">
          <div class="hmeta">${esc(r.created_at)} · ${MODE_LABEL[r.mode]} · ${verdictHtml}</div>
          <div class="hq">${esc(r.question_id)} · ${esc(r.question)}</div>
          <div class="ha">${esc(meta)}</div>
          <div class="ha" style="color:var(--blue)">查看逐题回顾 →</div>
        </div>`;
    }
    return `
      <div class="hitem">
        <div class="hmeta">${esc(r.created_at)} · ${MODE_LABEL[r.mode] || r.mode} · ${verdictHtml}</div>
        <div class="hq">${esc(r.question_id)} · ${esc(r.question)}</div>
        ${r.user_answer ? `<div class="ha">你的回答：${esc(r.user_answer)}</div>` : ''}
        ${r.comment ? `<div class="ha">点评：${esc(r.comment)}</div>` : ''}
        ${r.reference ? `<div class="ha">参考：${esc(r.reference)}</div>` : ''}
        ${r.missed && r.missed.length ? `<div class="ha">漏掉：${esc(r.missed.join('、'))}</div>` : ''}
      </div>`;
  }

  function openExamDetail(r) {
    let d = null;
    try { d = JSON.parse(r.extra || 'null'); } catch { d = null; }
    if (!d) { alert('这条考试记录没有保存回顾内容'); return; }
    state.detail = d;
    state.view = 'exam-detail';
    render();
  }

  document.getElementById('f-source').onchange = draw;
  document.getElementById('f-verdict').onchange = draw;
  document.getElementById('f-group').onchange = draw;
  document.getElementById('btn-clear').onclick = async () => {
    if (!confirm('确定清空全部历史记录？此操作不可恢复。')) return;
    await API.clearRecords();
    state.records = [];
    renderHistory();
  };
  draw();
}

// ===== 统计 =====
function renderStats() {
  const pool = state.records.filter(r => !isSummary(r));
  const total = pool.length;
  const passed = pool.filter(r => (Number(r.score) || 0) >= 60);
  const acc = total ? Math.round(passed.length / total * 100) : 0;
  const correct = pool.filter(r => r.verdict === 'correct').length;
  const partial = pool.filter(r => r.verdict === 'partial').length;
  const wrong = pool.filter(r => r.verdict === 'wrong').length;

  const byGroup = 'ABCDEFGHIJKLM'.split('').map(g => {
    const rs = pool.filter(r => r.group === g);
    if (!rs.length) return null;
    const p = rs.filter(r => (Number(r.score) || 0) >= 60).length;
    return { g, acc: Math.round(p / rs.length * 100), n: rs.length };
  }).filter(Boolean);

  app.innerHTML = `
    <div class="stat-grid">
      <div class="stat-box"><div class="stat-num">${total}</div><div class="stat-label">累计答题</div></div>
      <div class="stat-box"><div class="stat-num">${acc}%</div><div class="stat-label">通过率（≥60 分）</div></div>
      <div class="stat-box"><div class="stat-num">${wrongIds().length}</div><div class="stat-label">待巩固题</div></div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="row" style="margin-bottom:6px"><span>答对 ${correct}</span> · <span>部分对 ${partial}</span> · <span>答错 ${wrong}</span></div>
      ${byGroup.map(g => `
        <div class="group-row">
          <span class="gname">${g.g}</span>
          <div class="bar"><i style="width:${g.acc}%"></i></div>
          <span class="muted">${g.acc}%（${g.n}）</span>
        </div>`).join('') || '<p class="muted">暂无数据</p>'}
    </div>`;
}

function buildRecord(q, ans, verdict, score, missed, comment, mode) {
  return {
    question_id: q.id, group: q.group, priority: q.priority,
    question: q.question, user_answer: ans, verdict,
    score: score ?? null, missed, comment: comment || '',
    reference: q.answer, extra: q.extra || '', mode,
    created_at: new Date().toISOString()
  };
}

// ===== 导航 =====
document.querySelectorAll('.navbtn').forEach(b =>
  b.addEventListener('click', () => { state.view = b.dataset.nav; render(); }));

init();
