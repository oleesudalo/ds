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
    // 연결 상태 표시: 평소엔 구석에 작은 '연결됨', 끊기면 화면 위에 크게 알림
    watchConn(role) {
      const T = role === 'teacher' ? {
        off: '⚠ 데이터베이스 연결이 끊겼어요. 다시 연결하는 중… 학생 화면도 멈췄을 수 있어요. 오래 계속되면 학교 인터넷이나 Firebase 동시 접속 한도(무료 요금제 100개)를 확인하세요.',
        fail: '⚠ Firebase를 불러오지 못해 체험 모드로 열렸어요. 학생 화면과 연결되지 않아요. 학교 인터넷 필터를 확인한 뒤 다시 시도하세요.',
      } : {
        off: '⚠ 선생님 화면과 연결이 끊겼어요. 다시 연결하는 중이에요… 1분 넘게 이러면 손을 들고 선생님께 말해 주세요.',
        fail: '⚠ 선생님 화면과 연결할 수 없어요. 학교 인터넷에서 막혔을 수 있어요. 손을 들고 선생님께 말해 주세요.',
      };
      const box = document.createElement('div');
      box.id = 'connBox'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
      const show = (st) => {
        box.className = 'conn conn-' + st;
        if (st === 'on') box.innerHTML = '<span class="cdot"></span>연결됨';
        else if (st === 'wait') box.innerHTML = '<span class="cdot"></span>연결 중…';
        else if (st === 'back') box.innerHTML = '<span class="cdot"></span>다시 연결됐어요!';
        else { box.innerHTML = `<span>${T[st]}</span><button type="button">다시 시도</button>`; box.querySelector('button').onclick = () => location.reload(); }
      };
      if (this.mode === 'demo') { if (!FORCE_DEMO && this.error) show('fail'); else box.remove(); return; }
      let on = false, wasOff = false, t = null;
      show('wait');
      t = setTimeout(() => { if (!on) { wasOff = true; show('off'); } }, 6000);
      fb.m.onValue(fb.m.ref(fb.db, '.info/connected'), (s) => {
        clearTimeout(t);
        on = !!s.val();
        if (on) { if (wasOff) { show('back'); t = setTimeout(() => show('on'), 3000); } else show('on'); wasOff = false; }
        else t = setTimeout(() => { if (!on) { wasOff = true; show('off'); } }, 3000);
      });
    },
    // 점검용
    goOffline() { if (fb) fb.m.goOffline(fb.db); },
    goOnline() { if (fb) fb.m.goOnline(fb.db); },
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
      { q: '교실이 여름마다 너무 더워요.', a: '온도 센서', o: ['마이크', '온도 센서', '라디오', '초음파 센서'], e: '마이크로비트 안에 온도 센서가 있어요. 27℃가 넘으면 "에어컨 켜요!" 알림을 띄울 수 있어요.' },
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
        ['토양 수분 센서는 마이크로비트 안에 들어 있어서 따로 연결하지 않아도 돼요.', 0, '토양 수분 센서는 외부 부품이에요. 브레이크아웃 보드 P0에 연결해요.']] },
      { t: '스마트 팜', s: [
        ['토양 수분 센서는 흙 속에 물이 얼마나 있는지 재는 센서예요.', 1, '맞아요! 흙이 촉촉할수록 전기가 잘 통해서 값이 달라져요.'],
        ['토양 수분 센서 값은 "P0 디지털 입력 값" 블록으로 읽어요.', 0, '0~1023 사이 값을 읽으려면 "P0 아날로그 입력 값"을 써요.'],
        ['"만약 P0 아날로그 입력 값 < 300 이면" 블록으로 흙이 마를 때만 알릴 수 있어요.', 1, '맞아요! 3차시 스마트 팜의 핵심 조건이에요.'],
        ['센서를 정확하게 재려면 윗부분까지 물에 푹 담가야 해요.', 0, '윗부분(회로)은 젖으면 안 돼요. 갈퀴 부분만 꽂아요.'],
        ['"일시중지 1000ms"는 10초 동안 멈추라는 뜻이에요.', 0, '1000ms는 1초예요.']] },
    ],
    QUESTIONS: ['배터리가 떨어지면 어떻게 되나요?', '이 제품은 얼마에 팔 건가요?', '비슷한 제품과 뭐가 다른가요?', '고장 나면 누가 고치나요?', '정말 에너지가 절약되나요? 증거는요?', '사생활·개인정보 문제는 없나요?'],
    FUND_POINTS: 5,
    // 4차시 48쪽: 쓸 수 있는 센서(감지·입력)와 출력
    SENSORS: ['빛', '움직임(PIR)', '온도', '초음파', '토양 수분', '마이크', '가속도', '나침반', '라디오·블루투스', '버튼'],
    OUTPUTS: ['LED 화면(5×5)', '파란색 LED', '스피커·부저'],
    // 6차시 67쪽 포스터 점검표
    POSTER_CHECK: [['name', '① 제품명'], ['why', '② 개발 동기'], ['tech', '③ 핵심 기술'], ['effect', '④ 기대 효과'], ['ai', '"AI의 도움을 받아 제작" 표기']],
    SCRIPT_PARTS: [['s1', '인사 · 회사 소개', '예) 안녕하세요! 그린 스타트업 ○○입니다.'], ['s2', '문제 소개', '예) 우리 마을에는 ○○ 문제가 있습니다. 누가 어떻게 불편할까요?'], ['s3', '기술 · 시연', '예) 저희 발명품은 ○○ 센서로 ○○을 감지하면 ○○합니다. 직접 시연해 보겠습니다!'], ['s4', '기대 효과', '예) 이 발명품이 있으면 우리 마을은 ○○해집니다. (숫자로 보여 주면 더 좋아요)'], ['s5', '마무리 · 투자 부탁', '예) ○○에 투자해 주세요! 감사합니다.']],
    MEDIA: { logo: { side: 600, max: 250000, name: '로고' }, poster: { side: 1400, max: 800000, name: '포스터' } },
  };

  /* ---------------- 기획서 글 만들기 ---------------- */
  // 받침에 맞춰 조사 붙이기: josa('반짝 에너지', '은는') → '반짝 에너지는'
  function josa(word, pair) {
    const w = String(word || '').trim();
    if (pair === '에') return w + '에';
    const ch = w.charCodeAt(w.length - 1);
    const [a, b] = pair === '으로' ? ['으로', '로'] : [pair[0], pair[1]];
    if (!(ch >= 0xac00 && ch <= 0xd7a3)) return w + (pair === '으로' ? '(으)로' : a + '(' + b + ')');
    const jong = (ch - 0xac00) % 28;
    if (pair === '으로') return w + (jong === 0 || jong === 8 ? '로' : '으로');
    return w + (jong ? a : b);
  }
  const clean = (s) => String(s || '').trim();
  const trimEnd = (s) => clean(s).replace(/\s*(좋아집니다|좋아져요|좋아질 거예요)?[.!。]*$/, '').trim();
  const D = {
    // 1차시 14쪽 "우리 회사를 소개합니다!"의 세 문장
    company(c) {
      c = c || {};
      return [['우리 기업의 이름은', clean(c.name), '입니다.'], ['우리 기업은', clean(c.problem), '문제를 해결하려고 합니다.'], ['이 문제를 해결하면 세상은', trimEnd(c.future || c.intro), '좋아집니다.']];
    },
    // 1분 회사 소개 발표 대본
    companyScript(c) {
      c = c || {};
      const n = clean(c.name) || '우리 회사', p = clean(c.problem) || '○○', f = trimEnd(c.future || c.intro) || '○○';
      return [
        `안녕하세요! 저희는 그린 스타트업 '${n}'입니다.`,
        `우리 마을에는 '${p}' 문제가 있습니다.`,
        `우리 기업 ${josa(n, '은는')} 바로 이 문제를 해결하려고 합니다.`,
        `이 문제를 해결하면 세상은 ${f} 좋아집니다.`,
        `앞으로 ${josa(n, '이가')} 만들어 갈 변화를 응원해 주세요. 감사합니다!`,
      ];
    },
    // 4차시 50쪽 발명품 선언문
    declare(p) {
      p = p || {};
      const s = (p.sensors || []).join(' · ') || '○○', n = clean(p.name) || '○○○○';
      return `우리 모둠은 ${s} 센서를 활용해 ${n} 발명품을 만들겠습니다!`;
    },
    // 5차시 59쪽 제미나이 프롬프트 (페르소나 + 개수 정하기)
    gemini(c, p) {
      const prob = clean((p || {}).problem) || clean((c || {}).problem) || '○○';
      const n = clean((p || {}).name) || '발명품';
      return `우리는 ${prob} 문제를 해결하는 ${josa(n, '을를')} 만드는 그린 스타트업이야. 마이크로비트의 어떤 센서를 쓰면 좋을지 2가지만 추천해 줘.`;
    },
    // 6차시 65쪽 1분 피칭 대본 초안 (비어 있는 칸만 채울 때 사용)
    scriptDraft(c, p) {
      c = c || {}; p = p || {};
      const n = clean(c.name) || '○○', prob = clean(p.problem) || clean(c.problem) || '○○';
      const sens = ((p.final && p.final.length ? p.final : p.sensors) || []).join(' · ') || '○○';
      const inv = clean(p.name) || '발명품', how = clean(p.how);
      return {
        s1: `안녕하세요! 그린 스타트업 '${n}'입니다.`,
        s2: `우리 마을에는 ${prob} 문제가 있습니다.`,
        s3: `그래서 저희는 ${sens} 센서를 활용한 '${inv}'${josa(inv, '을를').slice(inv.length)} 만들었습니다. ${how ? how + ' ' : ''}직접 시연해 보겠습니다!`,
        s4: `이 발명품이 있으면 세상은 ${trimEnd(c.future || c.intro) || '○○'} 좋아집니다.`,
        s5: `'${n}'에 투자해 주세요! 감사합니다.`,
      };
    },
    // 말하는 데 걸리는 시간(초): 1초에 약 5글자
    seconds(text) { return Math.round(String(text || '').replace(/[^0-9A-Za-z가-힣]/g, '').length / 5); },
    lines(s) { return C.SCRIPT_PARTS.map(([k]) => clean((s || {})[k])).filter(Boolean); },
  };

  // 사진을 줄여서 글자(dataURL)로 바꾸기: 로고 600px, 포스터 1400px
  async function shrinkImage(file, side, max) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('read')); i.src = url; });
      let s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      for (let tries = 0; tries < 6; tries++) {
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.naturalWidth * s)); cv.height = Math.max(1, Math.round(img.naturalHeight * s));
        const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
        for (const q of [0.86, 0.76, 0.66, 0.56]) { const d = cv.toDataURL('image/jpeg', q); if (d.length <= max) return d; }
        s *= 0.8;
      }
      throw new Error('big');
    } finally { URL.revokeObjectURL(url); }
  }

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
  // 우리 앱이 만든 JPEG 그림 글자만 받기 (다른 글자가 끼면 화면에 넣지 않음)
  function safeImg(v) { return typeof v === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : ''; }
  // 모둠 기획서 한눈에 보기 (선생님 화면 팝업 · 학생 미리보기 공용)
  // d: 방 데이터, id: 모둠, media: {logo, poster}
  function teamDocHtml(d, id, media) {
    const c = ((d.company || {})[id]) || null, p = ((d.plans || {})[id]) || null, s = ((d.scripts || {})[id]) || null, b = ((d.brand || {})[id]) || {};
    media = { logo: safeImg((media || {}).logo), poster: safeImg((media || {}).poster) };
    const who = (o) => (o && o.nick ? `<span class="muted small"> · ${esc(o.nick)} · ${new Date(num(o.t, 0)).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 저장</span>` : '');
    const none = '<p class="muted">아직 저장하지 않았어요.</p>';
    const tags = (a) => (a && a.length ? `<div class="tagrow">${a.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : '<span class="muted">-</span>');
    const sl = D.lines(s);
    return `
      <section class="docsec"><h4>① 회사 소개 ${who(c)}</h4>${c ? `<div class="s14">${D.company(c).map(([a, v, z]) => `<p>${a} <b class="blank">${esc(v || '　　　')}</b> ${z}</p>`).join('')}</div>
        <div class="lbl">회사 소개 대본</div><ol class="script">${D.companyScript(c).map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : none}</section>
      <section class="docsec"><h4>② 발명품 기획서 ${who(p)}</h4>${p ? `<p class="declare">"${esc(D.declare(p))}"</p>
        <dl class="kv"><dt>해결할 문제</dt><dd>${esc(p.problem || '-')}</dd><dt>센서</dt><dd>${tags(p.sensors)}</dd><dt>출력</dt><dd>${tags(p.outputs)}</dd><dt>작동 방법</dt><dd>${esc(p.how || '-')}</dd>
        <dt>제미나이 추천</dt><dd>${esc(p.gemAnswer || '-')}</dd><dt>최종 핵심 센서</dt><dd>${tags(p.final)}</dd><dt>고른 이유</dt><dd>${esc(p.why || '-')}</dd></dl>` : none}</section>
      <section class="docsec"><h4>③ 1분 피칭 대본 ${who(s)}</h4>${sl.length ? `<ol class="script">${sl.map((l) => `<li>${esc(l)}</li>`).join('')}</ol><p class="muted small">말하는 시간 약 ${D.seconds(sl.join(''))}초 (목표 60초)</p>` : none}</section>
      <section class="docsec"><h4>④ 로고 · 포스터</h4><div class="imgs">
        <figure>${media.logo ? `<img src="${media.logo}" alt="로고">` : '<div class="noimg">로고 없음</div>'}<figcaption>로고</figcaption></figure>
        <figure class="wide">${media.poster ? `<img src="${media.poster}" alt="포스터" data-zoom>` : '<div class="noimg">포스터 없음</div>'}<figcaption>포스터 ${C.POSTER_CHECK.filter(([k]) => (b.check || {})[k]).length}/${C.POSTER_CHECK.length} 점검</figcaption></figure></div></section>`;
  }

  window.G = { D, josa, shrinkImage, teamDocHtml, safeImg, DB, C, esc, num, fmt, sgn, defaultTeams, teamList, tColor, tName, logList, ranking, list, clientId, keepInputs, isTyping, joinUrl, newKey, store };
})();
