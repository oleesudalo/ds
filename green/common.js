/* 우리 마을 그린 스타트업 - 선생님·학생 공통 코드 */
(function () {
  'use strict';

  /* ---------------- 데이터베이스 (Firebase 또는 체험 모드) ---------------- */
  const FB_VER = '10.12.2';
  const FORCE_DEMO = /[?&]demo=1/.test(location.search);
  const DB = {
    mode: null,
    error: null,
    async init() {
      const c = window.FIREBASE_CONFIG || {};
      const ready = c.apiKey && !/여기에|YOUR/i.test(c.apiKey);
      if (!ready || FORCE_DEMO) { this.mode = 'demo'; demoInit(); return this.mode; }
      try {
        const appMod = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`);
        const dbMod = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-database.js`);
        const app = appMod.initializeApp(c, 'green');
        fb = { m: dbMod, db: dbMod.getDatabase(app) };
        this.mode = 'firebase';
      } catch (e) {
        this.error = e.message || String(e);
        this.mode = 'demo';
        demoInit();
      }
      return this.mode;
    },
    on(path, cb) {
      if (this.mode === 'firebase') return fb.m.onValue(fb.m.ref(fb.db, path), (s) => cb(s.val()), (err) => showDbError(err));
      const l = { path, cb };
      demoListeners.push(l);
      setTimeout(() => cb(clone(getAt(demoTree, path))), 0);
      return () => { const i = demoListeners.indexOf(l); if (i >= 0) demoListeners.splice(i, 1); };
    },
    async get(path) {
      if (this.mode === 'firebase') { const s = await fb.m.get(fb.m.ref(fb.db, path)); return s.val(); }
      return clone(getAt(demoTree, path));
    },
    async set(path, val) {
      if (this.mode === 'firebase') return fb.m.set(fb.m.ref(fb.db, path), val ?? null).catch(showDbError);
      setAt(demoTree, path, clone(val)); demoSave();
    },
    async update(path, obj) {
      if (this.mode === 'firebase') return fb.m.update(fb.m.ref(fb.db, path), obj).catch(showDbError);
      for (const k of Object.keys(obj)) setAt(demoTree, path + '/' + k, clone(obj[k]));
      demoSave();
    },
    async push(path, val) {
      const key = newKey();
      await this.set(path + '/' + key, val);
      return key;
    },
    async remove(path) { return this.set(path, null); },
  };
  let fb = null;
  function showDbError(err) {
    console.error(err);
    const msg = String((err && err.message) || err);
    let box = document.getElementById('dbErrorBox');
    if (!box) { box = document.createElement('div'); box.id = 'dbErrorBox'; box.className = 'db-error'; document.body.appendChild(box); }
    clearTimeout(box._t); box._t = setTimeout(() => box.remove(), 8000);
    box.onclick = () => box.remove();
    box.textContent = /permission/i.test(msg) ? '데이터베이스 권한이 막혀 있어요. 사용 안내의 "규칙" 부분을 확인해 주세요.' : '데이터베이스 연결 오류: ' + msg;
  }

  // 체험 모드: 이 컴퓨터의 브라우저 저장소 + 탭끼리 실시간 공유
  const DEMO_KEY = 'greenDemoDB';
  let demoTree = {};
  const demoListeners = [];
  let demoChan = null;
  function demoInit() {
    try { demoTree = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}') || {}; } catch (e) { demoTree = {}; }
    try { demoChan = new BroadcastChannel('greenDemo'); demoChan.onmessage = demoReload; } catch (e) { /* 미지원 */ }
    window.addEventListener('storage', (e) => { if (e.key === DEMO_KEY) demoReload(); });
  }
  function demoReload() {
    try { demoTree = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}') || {}; } catch (e) { /* 무시 */ }
    demoNotify();
  }
  function demoSave() {
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoTree)); } catch (e) { /* 저장 불가 */ }
    if (demoChan) demoChan.postMessage('x');
    demoNotify();
  }
  function demoNotify() { for (const l of demoListeners.slice()) l.cb(clone(getAt(demoTree, l.path))); }
  function parts(path) { return path.split('/').filter(Boolean); }
  function getAt(tree, path) {
    let n = tree;
    for (const p of parts(path)) { if (n == null || typeof n !== 'object') return null; n = n[p]; }
    return n === undefined ? null : n;
  }
  function setAt(tree, path, val) {
    const ps = parts(path);
    let n = tree;
    const chain = [];
    for (let i = 0; i < ps.length - 1; i++) {
      if (n[ps[i]] == null || typeof n[ps[i]] !== 'object') n[ps[i]] = {};
      chain.push([n, ps[i]]);
      n = n[ps[i]];
    }
    const last = ps[ps.length - 1];
    if (val === null || val === undefined) delete n[last]; else n[last] = val;
    for (let i = chain.length - 1; i >= 0; i--) {
      const [parent, k] = chain[i];
      if (parent[k] && typeof parent[k] === 'object' && Object.keys(parent[k]).length === 0) delete parent[k];
    }
  }
  function clone(v) { return v == null ? null : JSON.parse(JSON.stringify(v)); }
  let lastKeyTime = 0, keyCounter = 0;
  function newKey() {
    const t = Date.now();
    keyCounter = t === lastKeyTime ? keyCounter + 1 : 0; lastKeyTime = t;
    return 'k' + t.toString(36) + keyCounter.toString(36).padStart(3, '0') + Math.random().toString(36).slice(2, 6);
  }

  /* ---------------- 수업 내용 ---------------- */
  const C = {
    START: 100, // 백만 원 단위: 100 = 1억
    COLORS: ['#1F8A4C', '#2E86DE', '#E8590C', '#C2255C', '#7048E8', '#0B7285', '#B08800', '#5C940D'],
    ZONES: [['class', '우리 교실'], ['school', '우리 학교'], ['town', '우리 동네'], ['home', '우리 집']],
    WHENS: ['아침', '수업 중', '쉬는 시간', '점심시간', '방과 후', '밤', '주말', '항상'],
    QUIZ: [
      { q: '밤에 골목길이 너무 어두워서 무서워요.', a: '빛 센서', o: ['빛 센서', '온도 센서', '나침반', '가속도 센서'], e: '어두워지면 빛 센서 값이 낮아져요. 움직임(PIR) 센서와 함께 쓰면 사람이 지나갈 때만 켜져서 더 절약돼요.' },
      { q: '교실이 여름마다 너무 더워요.', a: '온도 센서', o: ['마이크', '온도 센서', '라디오', '초음파 센서'], e: '마이크로비트 안에 온도 센서가 있어요. 27℃가 넘으면 선풍기를 켜는 3차시 발명품이 바로 이것!' },
      { q: '혼자 사시는 할머니가 넘어지시면 가족이 바로 알았으면 좋겠어요.', a: '가속도 센서', o: ['빛 센서', '가속도 센서', '토양 수분 센서', '나침반'], e: '가속도 센서는 흔들림·기울기·떨어짐을 느껴요. 라디오로 가족의 마이크로비트에 신호를 보낼 수도 있어요.' },
      { q: '화분에 물 주는 걸 자꾸 잊어버려요.', a: '토양 수분 센서', o: ['토양 수분 센서', '마이크', 'PIR 센서', '온도 센서'], e: '흙이 마르면 수분 값이 떨어져요. 값이 낮을 때 LED나 소리로 알려 주면 돼요.' },
      { q: '도서관에서 너무 시끄럽게 떠드는 친구들이 있어요.', a: '마이크', o: ['가속도 센서', '마이크', '빛 센서', '나침반'], e: '마이크는 소리 크기를 숫자로 재요. 기준보다 크면 "쉿!" 아이콘을 띄워 보세요.' },
      { q: '밤마다 밭에 멧돼지가 들어와요.', a: 'PIR 센서', o: ['온도 센서', '라디오', 'PIR 센서', '토양 수분 센서'], e: 'PIR 센서는 동물·사람 몸에서 나오는 열(적외선)의 움직임을 감지해요. 4차시 경비 시스템!' },
      { q: '주차할 때 벽에 부딪힐까 봐 걱정돼요.', a: '초음파 센서', o: ['초음파 센서', '빛 센서', '마이크', '나침반'], e: '초음파 센서는 박쥐처럼 소리를 쏘고 되돌아오는 시간으로 거리를 재요.' },
      { q: '등산로에서 자꾸 방향을 잃어요.', a: '나침반', o: ['가속도 센서', '나침반', '온도 센서', 'PIR 센서'], e: '마이크로비트의 나침반은 방향을 알려 줘요. 처음 쓸 때는 화면을 채우는 보정 과정이 필요해요.' },
      { q: '멀리 있는 친구 모둠에게 위험을 바로 알리고 싶어요.', a: '라디오', o: ['마이크', '라디오', '빛 센서', '초음파 센서'], e: '라디오는 마이크로비트끼리 무선으로 메시지를 주고받아요. 같은 그룹 번호가 필수!' },
    ],
    BUGS: [
      { t: '경비 시스템', s: [
        ['PIR 센서는 주변의 빛 밝기를 감지하는 센서예요.', 0, '빛이 아니라 체온(적외선)으로 움직임을 감지해요.'],
        ['PIR 센서를 P0에 연결하면 움직임이 있을 때 디지털 입력 값이 1이 돼요.', 1, '맞아요! P0 입력 값 1 = 움직임 감지.'],
        ['LED를 켜려면 "P1에 디지털 값 0 출력" 블록을 쓰세요.', 0, 'LED를 켜려면 0이 아니라 1을 출력해야 해요.'],
        ['부저 소리를 내려면 "P2를 소리 출력으로 설정"을 먼저 넣으세요.', 1, '맞아요! 소리 출력 핀부터 정해 줘요.'],
        ['마이크로비트 본체만으로도 큰 DC 모터를 충분히 돌릴 수 있어요.', 0, '큰 모터는 힘이 부족해서 브레이크아웃 보드가 필요해요.']] },
      { t: '스마트 선풍기', s: [
        ['마이크로비트에는 온도 센서가 들어 있어요.', 1, '맞아요! 프로세서 칩 안에 온도 센서가 있어요.'],
        ['온도 센서는 공기의 습도도 함께 재 줘요.', 0, '온도만 재요. 습도는 따로 습도 센서가 필요해요.'],
        ['"만약 온도 > 27 이면" 블록으로 더울 때만 모터를 켤 수 있어요.', 1, '맞아요! 3차시 선풍기의 핵심 조건이에요.'],
        ['모터를 끄려면 아날로그 출력 값을 1023으로 바꾸면 돼요.', 0, '1023은 최대로 켜는 값! 끄려면 0을 출력해요.'],
        ['"일시중지 1000ms"는 10초 동안 멈추라는 뜻이에요.', 0, '1000ms는 1초예요.']] },
    ],
    QUESTIONS: ['배터리가 떨어지면 어떻게 되나요?', '이 제품은 얼마에 팔 건가요?', '비슷한 제품과 뭐가 다른가요?', '고장 나면 누가 고치나요?', '정말 에너지가 절약되나요? 증거는요?', '사생활·개인정보 문제는 없나요?'],
    FUND_POINTS: 5,
  };

  /* ---------------- 공용 도우미 ---------------- */
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
  function fmt(v) {
    v = Math.round(v);
    if (v < 0) return '−' + fmt(-v);
    if (v === 0) return '0원';
    const e = Math.floor(v / 100), r = v % 100, c = Math.floor(r / 10), b = r % 10;
    let s = e ? e + '억' : '';
    if (c || b) s += (s ? ' ' : '') + (c ? c + '천' : '') + (b ? b + '백' : '') + '만';
    return s;
  }
  function sgn(v) { return (v >= 0 ? '+' : '') + fmt(v); }
  function defaultTeams(n) { const o = {}; for (let i = 1; i <= n; i++) o['t' + i] = { name: i + '모둠', o: i }; return o; }
  function teamList(d) {
    return Object.entries((d && d.teams) || {}).filter(([, t]) => t && typeof t === 'object')
      .map(([id, t]) => ({ id, name: String(t.name || '모둠').slice(0, 20), o: num(t.o, 99) }))
      .sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  }
  function tColor(d, id) { const i = teamList(d).findIndex((t) => t.id === id); return C.COLORS[(i < 0 ? 0 : i) % C.COLORS.length]; }
  function tName(d, id) { const t = teamList(d).find((x) => x.id === id); return t ? t.name : '(없는 모둠)'; }
  function logList(d) {
    return Object.entries((d && d.log) || {}).filter(([, l]) => l && Number.isFinite(Number(l.amt)))
      .map(([id, l]) => ({ id, team: String(l.team), amt: Math.round(Number(l.amt)), why: String(l.why || ''), memo: String(l.memo || ''), s: Math.min(6, Math.max(1, num(l.s, 1))), t: num(l.t, 0) }))
      .sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  }
  function ranking(d) {
    const logs = logList(d);
    return teamList(d).map((t) => ({ ...t, v: C.START + logs.reduce((a, l) => a + (l.team === t.id ? l.amt : 0), 0) })).sort((a, b) => b.v - a.v);
  }
  function list(obj) { return Object.entries(obj || {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ id, ...v })); }
  function clientId() {
    const st = DB.mode === 'demo' ? sessionStorage : localStorage;
    let id = null;
    try { id = st.getItem('greenClientId'); } catch (e) { /* */ }
    if (!id) { id = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); try { st.setItem('greenClientId', id); } catch (e) { /* */ } }
    return id;
  }
  function keepInputs(root, fn) {
    const vals = {};
    root.querySelectorAll('[data-keep][id]').forEach((el) => { vals[el.id] = el.value; });
    fn();
    root.querySelectorAll('[data-keep][id]').forEach((el) => { if (el.id in vals && vals[el.id] !== '') el.value = vals[el.id]; });
  }
  function isTyping(root) {
    const ae = document.activeElement;
    return !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && root.contains(ae) && ae.dataset.keep != null);
  }
  function joinUrl(room) {
    const base = location.href.replace(/[^/]*([?#].*)?$/, '');
    return base + 'index.html?room=' + room + (DB.mode === 'demo' ? '&demo=1' : '');
  }
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
  };
  window.G = { DB, C, esc, num, fmt, sgn, defaultTeams, teamList, tColor, tName, logList, ranking, list, clientId, keepInputs, isTyping, joinUrl, newKey, store };
})();
