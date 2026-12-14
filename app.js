(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const KEY = 'open-up-wheel-v1';
  const pool = QUESTIONS.filter(q => q.mode === 'crush' || q.mode === 'night');
  const ids = new Set(pool.map(q => q.id));
  const labels = { truth: '真心话', dare: '大冒险' };
  let state = { revision: QUESTION_REVISION, type: 'truth', adultConfirmed: false, used: [], currentId: null, draws: 0 };
  let candidates = [];
  let rotation = 0;
  let spinning = false;
  let timer = null;
  let remaining = 0;
  let spinTimeout = null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && ['truth', 'dare'].includes(saved.type) && typeof saved.adultConfirmed === 'boolean' && Array.isArray(saved.used) && saved.used.every(id => ids.has(id)) && Number.isSafeInteger(saved.draws) && saved.draws >= 0) {
      state = { revision: QUESTION_REVISION, type: saved.type, adultConfirmed: saved.adultConfirmed, used: saved.revision === QUESTION_REVISION ? [...new Set(saved.used)] : [], currentId: null, draws: saved.draws };
      const q = pool.find(q => q.id === saved.currentId);
      if (saved.revision === QUESTION_REVISION && state.adultConfirmed && q && q.type === state.type) state.currentId = q.id;
    }
  } catch { /* The game remains playable if browser storage is unavailable. */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Keep playing in memory. */ } }
  function shuffled(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
    return result;
  }
  function stopTimer() { clearInterval(timer); timer = null; }
  function svgElement(tag, attributes, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    if (text) el.textContent = text;
    return el;
  }
  function drawWheel() {
    const svg = $('wheel'); svg.replaceChildren();
    const colors = state.type === 'truth' ? ['#b67795', '#45263d', '#c48aa4', '#543047', '#c096ad', '#61374e', '#d1a2b7', '#78475f'] : ['#9780b4', '#30273f', '#ad95c3', '#443352', '#baa5ce', '#51405f', '#c6b3db', '#675277'];
    const n = candidates.length;
    const step = 360 / n;
    const polar = (r, angle) => { const rad = angle * Math.PI / 180; return [260 + r * Math.cos(rad), 260 + r * Math.sin(rad)]; };
    candidates.forEach((q, i) => {
      const start = -90 + i * step; const end = start + step; const mid = start + step / 2;
      if (n === 1) svg.append(svgElement('circle', { cx: 260, cy: 260, r: 260, fill: colors[0] }));
      else {
        const a = polar(260, start), b = polar(260, end);
        svg.append(svgElement('path', { d: `M260 260 L${a.join(' ')} A260 260 0 ${step > 180 ? 1 : 0} 1 ${b.join(' ')} Z`, fill: colors[i % colors.length], stroke: '#f6d7e515', 'stroke-width': 1.5 }));
      }
      const [x, y] = polar(177, mid);
      const group = svgElement('g', { transform: `translate(${x} ${y}) rotate(${mid + 90})`, fill: '#fff1f5', 'text-anchor': 'middle', 'font-family': 'Microsoft YaHei, sans-serif', 'data-question-id': q.id });
      group.append(svgElement('text', { y: -13, 'font-size': 27, opacity: .85 }, state.type === 'truth' ? '♡' : 'ϟ'));
      group.append(svgElement('text', { y: 14, 'font-size': 17, 'font-weight': 600, 'letter-spacing': 2 }, labels[state.type]));
      group.append(svgElement('text', { y: 34, 'font-size': 10, 'letter-spacing': 2, opacity: .7 }, `第 ${String(i + 1).padStart(2, '0')} 签`));
      svg.append(group);
    });
  }
  function prepareWheel(restoredQuestion = null) {
    const eligible = pool.filter(q => q.type === state.type);
    let available = eligible.filter(q => !state.used.includes(q.id));
    if (!available.length) {
      const reset = new Set(eligible.map(q => q.id));
      state.used = state.used.filter(id => !reset.has(id));
      available = eligible.filter(q => q.id !== state.currentId);
      $('live-status').textContent = '这一组已抽完，重新洗牌。';
    }
    candidates = shuffled(available).slice(0, 8);
    if (restoredQuestion) candidates = [restoredQuestion, ...candidates.filter(q => q.id !== restoredQuestion.id)].slice(0, 8);
    // Rebase between spins without an animated backwards turn.
    $('wheel').style.transition = 'none'; rotation = restoredQuestion ? 360 - 180 / candidates.length : 0;
    $('wheel').style.transform = `rotate(${rotation}deg)`;
    drawWheel(); void $('wheel').getBoundingClientRect();
    $('wheel').style.transition = '';
  }
  function render() {
    document.body.dataset.type = state.type;
    document.querySelectorAll('.type-button').forEach(button => {
      button.classList.toggle('selected', button.dataset.type === state.type);
      button.setAttribute('aria-pressed', String(button.dataset.type === state.type));
      button.disabled = spinning;
    });
    $('spin-button').disabled = spinning; $('again-button').disabled = spinning;
    $('result-panel').setAttribute('aria-busy', String(spinning));
    $('spin-label').textContent = spinning ? '心动转动中' : '开始转动';
    $('spin-caption').textContent = spinning ? '答案马上揭晓' : state.adultConfirmed ? `抽取${labels[state.type]}` : '均已成年，开始';
    $('spin-button').setAttribute('aria-label', state.adultConfirmed ? `转动转盘，抽取${labels[state.type]}` : `确认所有参与者均已成年，开始抽取${labels[state.type]}`);
    $('age-note').textContent = state.adultConfirmed ? '18+ · 可以拒绝，可以跳过，不设惩罚。' : '首次点击开始，即确认所有参与者均已满 18 周岁。';
    $('result-kind').textContent = state.type === 'truth' ? '♡ 真心话 / TRUTH' : 'ϟ 大冒险 / DARE';
    $('draw-count').textContent = state.draws ? `已抽 ${state.draws} 次` : '等待第一转';
    $('pool-note').textContent = `${labels[state.type]} · ${pool.filter(q => q.type === state.type).length} 道题，抽完再洗牌`;
    $('empty-heading').innerHTML = state.type === 'truth' ? '有些真心，<br>差一个开场。' : '靠近一点，<br>让心动发生。';
    $('empty-description').innerHTML = state.type === 'truth' ? '点击转盘中间，<br>抽出今晚的第一个问题。' : '点击转盘中间，<br>看看下一次心动怎么发生。';
    $('wheel-hint').textContent = spinning ? '这一转，答案交给缘分' : '点一下，把选择交给心跳';
    const q = pool.find(q => q.id === state.currentId);
    $('empty-state').hidden = Boolean(q); $('question-state').hidden = !q;
    if (q) {
      $('result-heading').textContent = q.text;
      $('question-eyebrow').textContent = q.type === 'truth' ? '这一题，认真一点' : q.contact ? '这一题，靠近一点' : '这一题，勇敢一点';
      $('contact-note').hidden = !q.contact;
      $('timer-button').hidden = !q.seconds;
    }
  }
  function setTimer(q) { stopTimer(); remaining = q ? q.seconds : 0; $('timer-button').textContent = `◷ 开始 ${remaining} 秒计时`; }
  function spin() {
    if (spinning) return;
    state.adultConfirmed = true;
    stopTimer();
    prepareWheel();
    const index = Math.floor(Math.random() * candidates.length);
    const chosen = candidates[index];
    const target = (360 - (index + .5) * 360 / candidates.length) % 360;
    rotation = 360 * (4 + Math.floor(Math.random() * 3)) + target;
    spinning = true; render();
    $('timer-button').disabled = true;
    $('live-status').textContent = `正在抽取${labels[state.type]}`;
    $('wheel').style.transform = `rotate(${rotation}deg)`;
    save();
    spinTimeout = setTimeout(() => {
      state.currentId = chosen.id;
      state.used.push(chosen.id); state.draws++;
      spinning = false; save(); setTimer(chosen); render();
      $('timer-button').disabled = false;
      $('question-state').classList.remove('reveal'); void $('question-state').offsetWidth; $('question-state').classList.add('reveal');
      $('live-status').textContent = `${labels[state.type]}：${chosen.text}`;
      if (matchMedia('(max-width: 680px)').matches) $('result-panel').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' });
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 40 : 2350);
  }
  document.querySelectorAll('.type-button').forEach(button => button.onclick = () => {
    if (spinning || state.type === button.dataset.type) return;
    state.type = button.dataset.type; state.currentId = null;
    setTimer(null); save(); prepareWheel(); render();
  });
  $('spin-button').onclick = spin;
  $('again-button').onclick = spin;
  $('timer-button').onclick = () => {
    if (spinning) return;
    if (timer) { stopTimer(); $('timer-button').textContent = `◷ 继续计时 · ${remaining} 秒`; return; }
    const q = pool.find(q => q.id === state.currentId);
    if (!q || !q.seconds) return;
    if (remaining <= 0) remaining = q.seconds;
    const end = Date.now() + remaining * 1000;
    $('timer-button').textContent = `◷ ${remaining} 秒 · 点击暂停`;
    timer = setInterval(() => {
      remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $('timer-button').textContent = `◷ ${remaining} 秒 · 点击暂停`;
      if (!remaining) { stopTimer(); $('timer-button').textContent = '✓ 时间到 · 再计时一次'; $('live-status').textContent = '时间到，可以随时结束挑战。'; }
    }, 200);
  };
  window.addEventListener('pagehide', () => { clearTimeout(spinTimeout); stopTimer(); });
  window.addEventListener('pageshow', event => { if (event.persisted) { spinning = false; const q = pool.find(q => q.id === state.currentId); prepareWheel(q); setTimer(q); render(); } });
  const restoredQuestion = pool.find(q => q.id === state.currentId);
  prepareWheel(restoredQuestion); setTimer(restoredQuestion); render();
})();
