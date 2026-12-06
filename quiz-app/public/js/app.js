// ===== 状态 =====
const app = document.getElementById('app');
let state = {
  view: 'home',
  mode: 'self',          // self 自测对照 | ai 模型评判
  current: null,
  draft: '',
  used: new Set(),
  records: [],
  exam: null,            // { active, queue, index, answers, count }
  examSummary: null
};

const PRIO_TAG = { '★': 't-star', '▲': 't-up', '●': 't-ok' };
const VERDICT_LABEL = { correct: '答对', partial: '部分对', wrong: '答错' };
const VERDICT_CLS = { correct: 'v-correct', partial: 'v-partial', wrong: 'v-wrong' };
const MODE_LABEL = { self: '自测', ai: 'AI 评判', 'exam-ai': '考试·AI', 'exam-summary': '考试总结' };

// 统计/错题只算逐题记录，考试总结单算
function isSummary(r) { return r.mode === 'exam-summary'; }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function init() {
  state.records = await API.listRecords();
  render();
}

function wrongIds() {
  // 按连续分数：低于 60 分算未通过，进入待巩固 / 错题重做；排除考试总结
  return [...new Set(state.records.filter(r => !isSummary(r) && (Number(r.score) || 0) < 60).map(r => r.question_id))];
}

function pickQuestion(wrongOnly) {
  const pool = wrongOnly ? QUESTIONS.filter(q => wrongIds().includes(q.id)) : QUESTIONS;
  const rest = pool.filter(q => !state.used.has(q.id));
  const list = rest.length ? rest : pool;
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function render() {
  document.querySelectorAll('.navbtn').forEach(b =>
    b.classList.toggle('active', b.dataset.nav === state.view));
  if (state.view === 'home') renderHome();
  else if (state.view === 'history') renderHistory();
  else if (state.view === 'stats') renderStats();
}

// ===== 首页 =====
function renderHome() {
  const pool = state.records.filter(r => !isSummary(r));
  const total = pool.length;
  const passed = pool.filter(r => (Number(r.score) || 0) >= 60);
  const acc = total ? Math.round(passed.length / total * 100) : 0;
  app.innerHTML = `
    <div class="card">
      <h2>开始刷题</h2>
      <div class="mode-switch">
        <label><input type="radio" name="mode" value="self" ${state.mode === 'self' ? 'checked' : ''}> 自测对照（不调模型）</label>
        <label><input type="radio" name="mode" value="ai" ${state.mode === 'ai' ? 'checked' : ''}> AI 评判</label>
      </div>
      <div class="row">
        <button class="btn btn-primary" id="btn-start">随机刷题</button>
        <button class="btn btn-ghost" id="btn-wrong">错题重做（${wrongIds().length}）</button>
      </div>
      <div class="row">
        <span>考试题量：</span>
        <input id="exam-count" type="number" min="1" max="${QUESTIONS.length}" value="30" style="width:80px">
        <button class="btn btn-blue" id="btn-exam">顺序考试（满分 100）</button>
      </div>
      <p class="muted">累计 ${total} 题 · 通过率 ${acc}%（≥60 分）· 题库 ${QUESTIONS.length} 题</p>
    </div>`;

  app.querySelectorAll('input[name=mode]').forEach(r =>
    r.addEventListener('change', e => state.mode = e.target.value));
  document.getElementById('btn-start').onclick = () => startQuiz(false);
  document.getElementById('btn-wrong').onclick = () => startQuiz(true);
  document.getElementById('btn-exam').onclick = startExam;
}

function startQuiz(wrongOnly) {
  const q = pickQuestion(wrongOnly);
  if (!q) { alert('暂时没有可答的题'); state.view = 'home'; render(); return; }
  state.exam = null;
  state.current = q;
  state.draft = '';
  state.used.add(q.id);
  renderQuiz();
}

function startExam() {
  let count = parseInt(document.getElementById('exam-count').value, 10);
  if (!Number.isFinite(count)) count = 30;
  count = Math.max(1, Math.min(count, QUESTIONS.length));
  const queue = [...QUESTIONS].slice(0, count);   // 题库顺序，顺序作答
  state.mode = 'ai';                              // 考试固定 AI 判定
  state.exam = { active: true, queue, index: 0, answers: [], count: queue.length };
  state.current = queue[0];
  state.draft = '';
  renderQuiz();
}

// ===== 答题页 =====
function renderQuiz() {
  const q = state.current;
  const exam = state.exam;
  const progress = exam && exam.active
    ? `<div class="exam-bar">考试 · 第 ${exam.index + 1}/${exam.queue.length} 题</div>` : '';
  app.innerHTML = `
    <div class="card">
      ${progress}
      <div class="qmeta">
        <span class="tag ${PRIO_TAG[q.priority] || 't-ok'}">${q.priority}</span>
        分组 ${q.group} · 题号 ${q.id}
      </div>
      <div class="question">${esc(q.question)}</div>
      <textarea id="answer" placeholder="在这里打字作答；口述的话可以先转成文字再贴进来…"></textarea>
      <div class="row">
        <button class="btn btn-primary" id="btn-submit">${state.mode === 'ai' ? '提交并让 AI 评判' : '提交，对答案'}</button>
        <button class="btn btn-ghost" id="btn-cancel">返回首页</button>
      </div>
      <p class="muted" id="hint"></p>
    </div>`;
  document.getElementById('btn-cancel').onclick = () => { state.view = 'home'; state.exam = null; render(); };
  document.getElementById('btn-submit').onclick = onSubmit;
}

async function onSubmit() {
  const q = state.current;
  const ans = document.getElementById('answer').value.trim();
  state.draft = ans;
  if (!ans) { alert('先写一句回答再提交'); return; }

  if (state.mode === 'self') { renderSelfReview(); return; }

  const hint = document.getElementById('hint');
  hint.textContent = 'AI 评判中…';
  try {
    const res = await API.judge({
      question: q.question,
      reference: (q.answer + ' ' + (q.extra || '')).trim(),
      userAnswer: ans
    });
    const recMode = (state.exam && state.exam.active) ? 'exam-ai' : 'ai';
    const rec = buildRecord(q, ans, res.verdict, res.score, res.missed || [], res.comment || '', recMode);
    await API.saveRecord(rec);
    await afterAnswered(rec);
  } catch (e) {
    hint.textContent = 'AI 评判不可用：' + esc(e.message) + '，可切回自测对照。';
  }
}

// 答完一题后的分流：考试继续下一题 / 练习出结果页
async function afterAnswered(rec) {
  const exam = state.exam;
  if (exam && exam.active) {
    exam.answers.push(rec);
    state.records.unshift(rec);
    if (exam.index + 1 < exam.queue.length) {
      exam.index++;
      state.current = exam.queue[exam.index];
      state.draft = '';
      renderQuiz();
    } else {
      await finishExam();
    }
  } else {
    state.records.unshift(rec);
    renderResult(rec);
  }
}

// ===== 自测：人工判分 =====
function renderSelfReview() {
  const q = state.current;
  let verdict = 'partial';
  const defaultScore = { correct: 100, partial: 60, wrong: 20 };
  app.innerHTML = `
    <div class="card">
      <div class="qmeta"><span class="tag ${PRIO_TAG[q.priority] || 't-ok'}">${q.priority}</span> ${q.id}</div>
      <div class="question">${esc(q.question)}</div>
      <p class="muted">你的回答：</p>
      <div class="ref" style="background:#fff;border-left-color:var(--line)">${esc(state.draft)}</div>
      <div class="ref"><b>参考口径：</b>${esc(q.answer)}</div>
      ${q.extra ? `<div class="extra">补充：${esc(q.extra)}</div>` : ''}
      <div class="row">
        <span>对照要点，自评：</span>
        <button class="btn btn-amber" data-verdict="partial">部分对</button>
        <button class="btn btn-blue" data-verdict="correct">答对</button>
        <button class="btn btn-red" data-verdict="wrong">答错</button>
      </div>
      <div class="row">
        <span>分数（0–100，按覆盖要点自己估）：</span>
        <input id="self-score" type="number" min="0" max="100" value="60" style="width:90px">
        <button class="btn btn-primary" id="btn-self-save">提交自评</button>
      </div>
    </div>`;
  const scoreInput = document.getElementById('self-score');
  app.querySelectorAll('[data-verdict]').forEach(b => b.onclick = () => {
    verdict = b.dataset.verdict;
    scoreInput.value = defaultScore[verdict];
    app.querySelectorAll('[data-verdict]').forEach(x => x.classList.toggle('active', x === b));
  });
  document.getElementById('btn-self-save').onclick = async () => {
    let score = Number(scoreInput.value);
    if (!Number.isFinite(score)) score = defaultScore[verdict];
    score = Math.max(0, Math.min(100, Math.round(score)));
    const rec = buildRecord(q, state.draft, verdict, score, [], '自测自评', 'self');
    await API.saveRecord(rec);
    await afterAnswered(rec);
  };
}

function buildRecord(q, ans, verdict, score, missed, comment, mode) {
  return {
    question_id: q.id,
    group: q.group,
    priority: q.priority,
    question: q.question,
    user_answer: ans,
    verdict,
    score: score ?? null,
    missed,
    comment: comment || '',
    reference: q.answer,
    extra: q.extra || '',
    mode,
    created_at: new Date().toISOString()
  };
}

// ===== 练习结果页 =====
function renderResult(rec) {
  app.innerHTML = `
    <div class="card">
      <div class="verdict ${VERDICT_CLS[rec.verdict]}">
        ${VERDICT_LABEL[rec.verdict]}${rec.score != null ? ' · ' + rec.score + ' 分' : ''}
      </div>
      ${rec.comment ? `<p>${esc(rec.comment)}</p>` : ''}
      ${rec.missed && rec.missed.length ? `<div class="missed"><b>漏掉的要点：</b><ul>${rec.missed.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
      <div class="ref"><b>参考口径：</b>${esc(rec.reference)}</div>
      ${rec.extra ? `<div class="extra">补充：${esc(rec.extra)}</div>` : ''}
      <div class="row">
        <button class="btn btn-primary" id="btn-next">下一题</button>
        <button class="btn btn-ghost" id="btn-home">回首页</button>
      </div>
    </div>`;
  document.getElementById('btn-next').onclick = () => startQuiz(wrongIds().includes(rec.question_id));
  document.getElementById('btn-home').onclick = () => { state.view = 'home'; render(); };
}

// ===== 考试结算 =====
async function finishExam() {
  const exam = state.exam;
  const n = exam.queue.length;
  const weight = 100 / n;
  let total = 0;
  const counts = { correct: 0, partial: 0, wrong: 0 };
  exam.answers.forEach(a => {
    const s = Number(a.score) || 0;
    total += (s / 100) * weight;
    counts[a.verdict] = (counts[a.verdict] || 0) + 1;
  });
  total = Math.round(total * 10) / 10;
  const summaryVerdict = total >= 85 ? 'correct' : total >= 50 ? 'partial' : 'wrong';
  const summaryRec = {
    question_id: 'EXAM-' + Date.now(),
    group: '',
    priority: '',
    question: `顺序考试（${n} 题）· 总分`,
    user_answer: '',
    verdict: summaryVerdict,
    score: total,
    missed: [],
    comment: `答对 ${counts.correct} · 部分对 ${counts.partial} · 答错 ${counts.wrong}`,
    reference: '',
    extra: '',
    mode: 'exam-summary',
    created_at: new Date().toISOString()
  };
  await API.saveRecord(summaryRec);
  state.records.unshift(summaryRec);
  state.examSummary = { total, n, counts, answers: exam.answers, summaryRec };
  state.exam.active = false;
  renderExamResult();
}

function renderExamResult() {
  const s = state.examSummary;
  const list = s.answers.map((a, i) => `
    <div class="exam-item">
      <div class="ei-head">${i + 1}. ${esc(a.question_id)} · ${esc(a.question)}</div>
      <div class="ha">你的回答：${esc(a.user_answer)}</div>
      <div class="ei-score ${VERDICT_CLS[a.verdict]}">${VERDICT_LABEL[a.verdict]} · ${a.score ?? '-'} 分</div>
      ${a.missed && a.missed.length ? `<div class="ha">漏掉：${esc(a.missed.join('、'))}</div>` : ''}
      <div class="ref"><b>参考口径：</b>${esc(a.reference)}</div>
      ${a.extra ? `<div class="extra">补充：${esc(a.extra)}</div>` : ''}
    </div>`).join('');

  app.innerHTML = `
    <div class="card">
      <h2>考试结果</h2>
      <div class="exam-total">${s.total} <span class="muted">/ 100 分</span></div>
      <p class="muted">共 ${s.n} 题 · 答对 ${s.counts.correct} · 部分对 ${s.counts.partial} · 答错 ${s.counts.wrong}</p>
      <div class="row" style="margin-top:12px">
        <button class="btn btn-primary" id="btn-reexam">再考一次</button>
        <button class="btn btn-ghost" id="btn-home">回首页</button>
      </div>
    </div>
    <div class="card">${list}</div>`;
  document.getElementById('btn-reexam').onclick = startExam;
  document.getElementById('btn-home').onclick = () => { state.view = 'home'; render(); };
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
      return matchSource &&
        (fv === '全部' || r.verdict === fv) &&
        (fg === '全部' || r.group === fg);
    });
    document.getElementById('h-list').innerHTML = list.length
      ? list.map(r => {
        const score = r.score != null ? ` · ${r.score} 分` : '';
        const verdictHtml = r.verdict
          ? `<span class="${VERDICT_CLS[r.verdict]}">${VERDICT_LABEL[r.verdict] || r.verdict}${score}</span>` : '';
        return `
        <div class="hitem">
          <div class="hmeta">${esc(r.created_at)} · ${MODE_LABEL[r.mode] || r.mode} · ${verdictHtml}</div>
          <div class="hq">${esc(r.question_id)} · ${esc(r.question)}</div>
          ${r.user_answer ? `<div class="ha">你的回答：${esc(r.user_answer)}</div>` : ''}
          ${r.comment && !isSummary(r) ? `<div class="ha">点评：${esc(r.comment)}</div>` : ''}
          ${isSummary(r) && r.comment ? `<div class="ha">${esc(r.comment)}</div>` : ''}
          ${r.reference ? `<div class="ha">参考：${esc(r.reference)}</div>` : ''}
          ${r.missed && r.missed.length ? `<div class="ha">漏掉：${esc(r.missed.join('、'))}</div>` : ''}
        </div>`;
      }).join('')
      : '<p class="muted">暂无记录</p>';
  };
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

// ===== 导航 =====
document.querySelectorAll('.navbtn').forEach(b =>
  b.addEventListener('click', () => { state.view = b.dataset.nav; render(); }));

init();
