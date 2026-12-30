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
    // 빈자리 맡기: 두 명이 동시에 눌러도 먼저 누른 한 명만 성공. stale = 이미 나간 학생이라 비어 있는 것으로 볼 값
    async claim(path, val, stale) {
      const free = (v) => v == null || v === val || (stale != null && v === stale);
      if (this.mode === 'firebase') {
        try { return (await fb.m.runTransaction(fb.m.ref(fb.db, path), (v) => (free(v) ? val : undefined))).committed; } catch (e) { showDbError(e); return null; }
      }
      if (!free(getAt(demoTree, path))) return false;
      setAt(demoTree, path, val); demoSave(); return true;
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
    // 모둠 역할: 팀장 1명, 코딩 2명 (나머지는 팀원)
    ROLES: [['lead', '👑', '팀장', '의견을 모으고 할 일을 나눠요'], ['code1', '💻', '코딩 1', '마이크로비트 코드를 만들어요'], ['code2', '💻', '코딩 2', '코드를 확인하고 테스트해요']],
    // 친환경 주제 8가지: [키, 그림, 이름, 문제 예시, 센서 힌트]
    TOPICS: [
      ['trash', '♻️', '쓰레기·재활용', ['자꾸 넘치는 분리수거함', '길에 버려진 일회용 컵', '섞여 버려지는 재활용품'], '초음파 센서로 통이 얼마나 찼는지 재요'],
      ['water', '💧', '물', ['틀어 둔 채 잊어버린 수도꼭지', '비가 오면 넘치는 하천', '하천에 떠다니는 플라스틱'], '마이크로 물 흐르는 소리를, 초음파 센서로 물 높이를 재요'],
      ['life', '🐾', '동물·식물', ['찻길에서 다치는 동물', '말라 가는 학교 화단', '쉴 곳이 없는 길고양이와 새'], '움직임(PIR) 센서로 동물을, 토양 수분 센서로 마른 흙을 알아채요'],
      ['air', '🚗', '공기·교통', ['교문 앞에 시동을 켜고 선 차', '환기가 안 되는 답답한 교실', '가까운 거리도 차로 가는 습관'], '버튼으로 환기한 횟수를 세거나, 가속도 센서로 걸음을 세요'],
      ['climate', '🌡️', '더위·기후', ['너무 더운 여름 운동장', '그늘이 없는 버스 정류장', '갑자기 쏟아지는 폭우'], '온도 센서로 너무 더울 때 쉬라고 알려요'],
      ['noise', '🔊', '소음·빛 공해', ['공사장에서 나는 큰 소음', '밤새 너무 밝은 간판', '시끄러운 급식실과 복도'], '마이크로 소리 크기를, 빛 센서로 밝기를 재요'],
      ['food', '🍚', '음식물·급식', ['매일 버려지는 급식 잔반', '유통기한이 지나 버리는 음식', '냄새나는 음식물 쓰레기통'], '버튼으로 빈 그릇 수를 세고, 온도 센서로 보관 온도를 재요'],
      ['energy', '⚡', '에너지', ['빈 교실에 켜진 불', '문을 연 채 켜 둔 에어컨', '꽂아만 둔 충전기'], '빛 센서와 움직임(PIR) 센서를 함께 써요'],
    ],
    WHENS: ['아침', '수업 중', '쉬는 시간', '점심시간', '방과 후', '밤', '주말', '항상'],
    QUIZ: [
      { q: '밤새 켜진 밝은 간판 때문에 새들이 잠을 못 자요.', a: '빛 센서', o: ['빛 센서', '온도 센서', '나침반', '가속도 센서'], e: '빛 센서는 주변이 얼마나 밝은지 숫자로 재요. 한밤중에 너무 밝으면 간판을 어둡게 하라고 알려 줄 수 있어요.' },
      { q: '한여름 운동장이 너무 뜨거워서 쓰러질까 봐 걱정돼요.', a: '온도 센서', o: ['마이크', '온도 센서', '라디오', '초음파 센서'], e: '마이크로비트 안에 온도 센서가 있어요. 정한 온도보다 높으면 "그늘에서 쉬어요!" 알림을 띄울 수 있어요.' },
      { q: '새로 심은 어린나무가 태풍에 쓰러져도 아무도 몰라요.', a: '가속도 센서', o: ['빛 센서', '가속도 센서', '토양 수분 센서', '나침반'], e: '가속도 센서는 흔들림·기울기·떨어짐을 느껴요. 나무가 기울면 라디오로 알림을 보낼 수도 있어요.' },
      { q: '화분에 물 주는 걸 자꾸 잊어버려요.', a: '토양 수분 센서', o: ['토양 수분 센서', '마이크', 'PIR 센서', '온도 센서'], e: '흙이 마르면 수분 값이 떨어져요. 값이 낮을 때 LED나 소리로 알려 주면 돼요.' },
      { q: '공사장 소음 때문에 새들이 마을을 떠나고 있어요.', a: '마이크', o: ['가속도 센서', '마이크', '빛 센서', '나침반'], e: '마이크는 소리 크기를 숫자로 재요. 기준보다 크면 "쉿!" 아이콘을 띄워 보세요.' },
      { q: '밤마다 밭에 멧돼지가 들어와요.', a: 'PIR 센서', o: ['온도 센서', '라디오', 'PIR 센서', '토양 수분 센서'], e: 'PIR 센서는 동물·사람 몸에서 나오는 열(적외선)의 움직임을 감지해요. 4차시 경비 시스템!' },
      { q: '분리수거함이 넘칠 때까지 아무도 몰라요.', a: '초음파 센서', o: ['초음파 센서', '빛 센서', '마이크', '나침반'], e: '초음파 센서는 소리를 쏘고 되돌아오는 시간으로 거리를 재요. 쓰레기까지 거리가 가까워지면 가득 찬 거예요!' },
      { q: '등산로에서 자꾸 방향을 잃어요.', a: '나침반', o: ['가속도 센서', '나침반', '온도 센서', 'PIR 센서'], e: '마이크로비트의 나침반은 방향을 알려 줘요. 처음 쓸 때는 화면을 채우는 보정 과정이 필요해요.' },
      { q: '하천 물이 갑자기 불어난 걸 멀리 있는 마을에 바로 알리고 싶어요.', a: '라디오', o: ['마이크', '라디오', '빛 센서', '토양 수분 센서'], e: '라디오는 마이크로비트끼리 무선으로 메시지를 주고받아요. 같은 그룹 번호가 필수!' },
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
      // 8차시 수업에만 나오는 라운드 (AI 팩트체커). 반드시 맨 뒤에 둘 것
      { t: '환경 뉴스', only8: true, title: 'AI 팩트체커', ask: 'AI가 쓴 환경 뉴스: 지어낸 정보 3개를 검색해서 찾아라!', lead: 'AI가 쓴 환경 뉴스에 지어낸 정보가 3개 섞여 있어요. 인터넷에서 검색해 확인하고, 거짓 문장을 눌러 표시해요.', s: [
        ['초록구라는 구가 서울에 있어서, 친환경 마을로 유명해요.', 0, '서울에는 25개 구가 있지만 초록구는 없어요. AI가 지어낸 이름!'],
        ['지구의 날은 매년 4월 22일이에요.', 1, '맞아요! 이날 저녁에는 함께 불을 끄는 소등 행사도 해요.'],
        ['페트병은 땅에 묻으면 한 달 만에 썩어 없어져요.', 0, '한 달이 아니라 수백 년이 걸린다고 알려져 있어요.'],
        ['꺼진 전자제품도 플러그를 꽂아 두면 전기를 쓸 수 있어요.', 1, '맞아요! 이렇게 새는 전기를 대기전력이라고 해요.'],
        ['LED 전구는 백열전구보다 전기를 훨씬 많이 써요.', 0, '반대예요. 같은 밝기라면 LED가 훨씬 적게 써요.']] },
    ],
    // 8차시 수업: 5차시 라디오 점검, 6차시 최종 테스트, 7차시 발표 스타일
    RADIO: ['보내는 기기와 받는 기기의 그룹 번호가 같아요', '메시지를 영어·숫자로 짧게 정했어요', '받는 쪽에서 무슨 일이 일어날지 정했어요'],
    TESTS: ['마이크로비트에 코드를 다운로드했어요', '센서가 원할 때만 정확하게 반응해요', '불빛·소리가 켜지고 다시 꺼져요', '프로젝트 이름에 모둠 이름을 쓰고 저장했어요'],
    STYLES: ['논리형 (숫자와 근거)', '감성형 (이야기)'],
    QUESTIONS: ['배터리가 떨어지면 어떻게 되나요?', '이 제품은 얼마에 팔 건가요?', '비슷한 제품과 뭐가 다른가요?', '고장 나면 누가 고치나요?', '정말 환경에 도움이 되나요? 증거는요?', '사생활·개인정보 문제는 없나요?'],
    FUND_POINTS: 5,
    // 4차시 48쪽: 쓸 수 있는 센서(감지·입력)와 출력
    SENSORS: ['빛', '움직임(PIR)', '온도', '초음파', '토양 수분', '마이크', '가속도', '나침반', '라디오·블루투스', '버튼'],
    OUTPUTS: ['LED 화면(5×5)', '파란색 LED', '스피커·부저'],
    // 6차시 67쪽 포스터 점검표
    POSTER_CHECK: [['name', '① 제품명'], ['why', '② 개발 동기'], ['tech', '③ 핵심 기술'], ['effect', '④ 기대 효과'], ['ai', '"AI의 도움을 받아 제작" 표기']],
    SCRIPT_PARTS: [['s1', '인사 · 회사 소개', '예) 안녕하세요! 그린 스타트업 ○○입니다.'], ['s2', '문제 소개', '예) 우리 마을에는 ○○ 문제가 있습니다. 누가 어떻게 불편할까요?'], ['s3', '기술 · 시연', '예) 저희 발명품은 ○○ 센서로 ○○을 감지하면 ○○합니다. 직접 시연해 보겠습니다!'], ['s4', '기대 효과', '예) 이 발명품이 있으면 우리 마을은 ○○해집니다. (숫자로 보여 주면 더 좋아요)'], ['s5', '마무리 · 투자 부탁', '예) ○○에 투자해 주세요! 감사합니다.']],
    // 로고·포스터 프롬프트 고르기
    LOOK_COLORS: ['초록색', '연두색', '파란색', '하늘색', '노란색', '주황색', '분홍색', '보라색'],
    LOOK_STYLES: ['모던하고 깔끔한', '귀여운 캐릭터', '손그림 느낌의', '미래적인', '따뜻하고 포근한'],
    LOOK_BGS: ['깔끔한 흰색 배경', '연한 초록색 배경', '밤하늘 배경', '마을 풍경 배경'],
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
    // 라디오 그룹 번호는 짝 모둠과 같은 번호 하나만 씀: 1·2모둠 = 1, 3·4모둠 = 2, 5·6모둠 = 3
    radioGroup(id) { return Math.ceil((num(String(id || '').replace(/\D/g, ''), 1) || 1) / 2); },
    radioMsg(v) { return String(v || '').replace(/[^A-Za-z0-9 !?.-]/g, '').trim().slice(0, 10); },
    radioLine(x) {
      x = x || {};
      return `${clean(x.from) || '○○'}에서 ${josa(clean(x.trig) || '○○', '을를')} 감지하면 '${D.radioMsg(x.msg) || '○○'}' 신호를 보내고, ${clean(x.to) || '○○'}에서 ${clean(x.act) || '○○'}!`;
    },
    // (8차시 수업) 6차시 디버깅 질문: 상황 + 문제 + 목표
    debugAsk(x, p) {
      x = x || {};
      const inv = clean((p || {}).name);
      const what = inv ? `'${inv}'${josa(inv, '을를').slice(inv.length)}` : '발명품을';
      return `너는 마이크로비트 코딩 선생님이야. 우리는 ${what} 만들고 있어.\n[상황] ${clean(x.situ) || '○○'}\n[문제] ${clean(x.prob) || '○○'}\n[목표] ${clean(x.goal) || '○○'}\n메이크코드(MakeCode) 블록을 어떻게 고치면 될지 중학생도 알 수 있게 차근차근 알려 줘.`;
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
    // 로고 상징물 추천: 문제·발명품에 나온 낱말로 고름
    symbol(c, p) {
      const w = [(c || {}).problem, (p || {}).problem, (p || {}).name, (p || {}).how].map(clean).join(' ');
      const m = [[/음식물|잔반|급식/, '새싹이 담긴 빈 그릇'], [/하천|수도|바다|빗물|폭우/, '물방울과 나뭇잎'], [/쓰레기|분리수거|재활용|플라스틱|일회용/, '새싹이 돋은 재활용 통'], [/동물|고양이|새들|철새|나무/, '나뭇잎을 문 작은 새'], [/매연|공기|환기|시동|자전거/, '맑은 바람과 자전거'], [/간판|빛 공해/, '별이 보이는 밤하늘'], [/할머니|할아버지|어르신|노인|넘어|낙상|지팡이/, '하트와 지팡이'], [/멧돼지|밭|농작물|도둑|침입|범죄/, '새싹을 지키는 방패'], [/어두|가로등|골목|밤길/, '빛나는 가로등과 별'], [/화분|식물|물 주|수분/, '물방울과 새싹'], [/더위|더워|온도|추워/, '해와 바람'], [/시끄|소음|소리/, '조용히 손짓하는 나뭇잎'], [/전기|에너지|전등|불이|절약/, '잎사귀가 달린 전구']];
      return (m.find(([re]) => re.test(w)) || [0, '초록 잎사귀와 집'])[1];
    },
    // 캔바 AI 로고 프롬프트: 회사 + 상징물 + 색 + 스타일 + 배경
    logoPrompt(c, p, k) {
      c = c || {}; p = p || {}; k = k || {};
      const a = (v, d) => (Array.isArray(v) && v.length ? v : [d]);
      const prob = clean(c.problem) || clean(p.problem);
      return `${prob ? `'${prob}' 문제를 해결하는 ` : ''}친환경 스타트업 '${clean(c.name) || '우리 회사'}'의 로고. ${clean(k.sym) || D.symbol(c, p)} 모양을 가운데에 넣고, ${a(k.colors, '초록색').join('과 ')} 중심의 ${a(k.style, '모던하고 깔끔한')[0]} 로고 디자인. ${a(k.bg, '깔끔한 흰색 배경')[0]}. 글자 없이 그림만, 단순하고 한눈에 알아보기 쉽게.`;
    },
    // 캔바 AI 포스터 프롬프트: 핵심 4요소 + 분위기 + AI 표기
    posterPrompt(c, p, s, k) {
      c = c || {}; p = p || {}; k = k || {};
      const a = (v, d) => (Array.isArray(v) && v.length ? v : [d]);
      const inv = clean(p.name) || '○○○', prob = clean(p.problem) || clean(c.problem) || '○○';
      const sens = (p.final && p.final.length ? p.final : p.sensors) || [], fut = trimEnd(c.future || c.intro);
      return [
        `중학생 스타트업 '${clean(c.name) || '우리 회사'}'의 발명품 '${inv}'${josa(inv, '을를').slice(inv.length)} 알리는 세로 홍보 포스터를 만들어 줘.`,
        `1. 제목(가장 크게): ${inv}`,
        `2. 개발 동기: 우리 마을의 '${prob}' 문제를 해결하려고 만들었어요.`,
        `3. 핵심 기술: 마이크로비트 ${sens.length ? sens.join(', ') : '○○'} 센서. ${clean(p.how)}`.trim(),
        `4. 기대 효과: ${fut ? `${fut} 세상이 좋아져요.` : '우리 마을이 ○○해져요.'}`,
        `맨 아래에 작은 글씨로 "AI의 도움을 받아 제작"이라고 넣어 줘.`,
        `${a(k.colors, '초록색').join('과 ')} 중심의 ${a(k.style, '모던하고 깔끔한')[0]} 분위기로, 글은 짧게, 그림은 크게 넣어 줘.`,
      ].join('\n');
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

  /* ---------------- 작동 영상 (30초 내외, 최대 40초) ----------------
     반 데이터와 따로 videos/방/모둠/영상번호 에 조각으로 저장하고, '보기'를 누를 때만 내려받아요. */
  const V_MAX = 40, V_SIDE = 854, V_BPS = 900000, V_LIMIT = 8.9e6, V_CHUNK = 400000;
  const vErr = (m) => new Error(m);
  const vWait = (p, ms, m) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(vErr(m)), ms))]);
  // 휴대폰 영상은 너무 커서 이 기기에서 한 번 재생하면서 작게 다시 녹화
  async function shrinkVideo(file, onProg, small) {
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.playsInline = true; v.preload = 'auto'; v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
    document.body.appendChild(v);
    let ctx = null, stream = null, iv = null, onVis = null;
    try {
      const meta = new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(vErr('read')); });
      v.src = url; v.load();
      await vWait(meta, 20000, 'read');
      if (!v.videoWidth) throw vErr('read');
      let full = v.duration;
      if (!Number.isFinite(full)) {
        await vWait(new Promise((res) => { v.ontimeupdate = res; v.currentTime = 1e7; }), 8000, 'read').catch(() => {});
        v.ontimeupdate = null; full = Number.isFinite(v.duration) ? v.duration : V_MAX;
        await vWait(new Promise((res) => { v.onseeked = res; v.currentTime = 0; }), 8000, 'read').catch(() => {});
      }
      const dur = Math.min(full, V_MAX), cut = full > V_MAX + 0.5, plain = /^video\/(mp4|webm)$/.test(file.type);
      if (dur < 1) throw vErr('short');
      if (plain && !cut && file.size <= 2.5e6) return { blob: file, dur, cut };
      const cv = document.createElement('canvas');
      if (!window.MediaRecorder || !cv.captureStream) { if (plain && !cut && file.size <= V_LIMIT) return { blob: file, dur, cut }; throw vErr('old'); }
      const s = Math.min(1, (small ? 480 : V_SIDE) / Math.max(v.videoWidth, v.videoHeight));
      cv.width = Math.max(2, Math.round(v.videoWidth * s / 2) * 2); cv.height = Math.max(2, Math.round(v.videoHeight * s / 2) * 2);
      const g = cv.getContext('2d'), draw = () => g.drawImage(v, 0, 0, cv.width, cv.height);
      draw(); stream = cv.captureStream(24);
      // 소리는 스피커로 내보내지 않고 녹화에만 넣음. 소리를 쓸 수 없으면 화면만 저장
      let snd = false;
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
        if (ctx.state === 'running') { const d = ctx.createMediaStreamDestination(); ctx.createMediaElementSource(v).connect(d); stream.addTrack(d.stream.getAudioTracks()[0]); snd = true; }
      } catch (e) { /* 소리 없이 */ }
      if (!snd) v.muted = true;
      const type = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: small ? V_BPS / 2 : V_BPS, audioBitsPerSecond: 64000 }), bits = [];
      const out = await new Promise((res, rej) => {
        let seen = -1, still = Date.now();
        const stop = () => { clearInterval(iv); v.pause(); if (rec.state !== 'inactive') rec.stop(); };
        let sum = 0;
        rec.ondataavailable = (e) => { if (!e.data || !e.data.size) return; bits.push(e.data); sum += e.data.size; if (sum > V_LIMIT) { stop(); rej(vErr('big')); } };
        rec.onerror = () => rej(vErr('read')); v.onerror = () => rej(vErr('read'));
        rec.onstop = () => res(new Blob(bits, { type: String(rec.mimeType || type || 'video/webm').split(';')[0] }));
        v.onended = stop;
        // 다른 탭을 보면 멈췄다가 돌아오면 이어서
        onVis = () => { if (rec.state === 'inactive') return; if (document.hidden) { v.pause(); if (rec.state === 'recording') rec.pause(); } else { if (rec.state === 'paused') rec.resume(); v.play().catch(() => {}); } };
        document.addEventListener('visibilitychange', onVis);
        v.play().then(() => {
          rec.start(1000); if (document.hidden) onVis();
          iv = setInterval(() => {
            draw(); const t = v.currentTime;
            if (t !== seen || document.hidden) { seen = t; still = Date.now(); } else if (Date.now() - still > 15000) { clearInterval(iv); rej(vErr('read')); return; }
            onProg(Math.min(1, t / dur)); if (t >= dur) stop();
          }, 1000 / 24);
        }, () => rej(vErr('read')));
      });
      if (!out.size) throw vErr('read');
      if (out.size > V_LIMIT) throw vErr('big');
      return { blob: out, dur, cut };
    } finally {
      clearInterval(iv); if (onVis) document.removeEventListener('visibilitychange', onVis);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx) ctx.close().catch(() => {});
      v.onerror = null; v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url);
    }
  }
  const vCache = () => caches.open('greenDemoVideo'), vPath = (room, team, id) => `videos/${room}/${team}/${id}`;
  // onProg(단계, 0~1). 새 영상을 다 올린 뒤에 예전 영상을 지워서, 도중에 끊겨도 예전 영상이 남음
  async function saveVideo(room, team, file, nick, onProg) {
    const { blob, dur, cut } = await shrinkVideo(file, (p) => onProg('영상 줄이는 중', p)).catch((e) => {
      if (e.message !== 'big') throw e;
      return shrinkVideo(file, (p) => onProg('더 작게 줄이는 중', p), true);   // 움직임이 많아 너무 크면 화질을 낮춰 한 번 더
    });
    if (blob.size > V_LIMIT) throw vErr('big');
    const id = newKey(), base = vPath(room, team, id), type = /mp4/.test(blob.type) ? 'video/mp4' : 'video/webm'; let n = 0;
    onProg('올리는 중', 0);
    if (DB.mode === 'firebase') {
      const b64 = (await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(vErr('read')); r.readAsDataURL(blob); })).split(',')[1];
      n = Math.ceil(b64.length / V_CHUNK);
      try {
        for (let i = 0; i < n; i++) { await vWait(fb.m.set(fb.m.ref(fb.db, `${base}/${i}`), b64.slice(i * V_CHUNK, (i + 1) * V_CHUNK)), 60000, 'net'); onProg('올리는 중', (i + 1) / n); }
      } catch (e) { fb.m.remove(fb.m.ref(fb.db, base)).catch(() => {}); throw vErr('net'); }
    } else await (await vCache()).put('/' + base, new Response(blob));
    const at = `rooms/${room}/brand/${team}/video`, old = await DB.get(at);
    await DB.set(at, { id, n, type, dur: Math.round(dur), nick, t: Date.now() });
    if (old && old.id && old.id !== id) dropVideo(vPath(room, team, old.id));
    return { cut };
  }
  async function dropVideo(path) {
    try {
      if (DB.mode === 'firebase') await fb.m.remove(fb.m.ref(fb.db, path));
      else { const c = await vCache(); for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith('/' + path)) await c.delete(k); }
    } catch (e) { /* 남아 있어도 화면에는 안 보임 */ }
  }
  const vUrls = {};
  async function loadVideo(room, team, m, onProg) {
    const base = vPath(room, team, String(m.id)), type = m.type === 'video/mp4' ? 'video/mp4' : 'video/webm';
    if (vUrls[base]) return vUrls[base];
    let blob;
    if (DB.mode === 'firebase') {
      const n = Math.min(30, num(m.n, 0)); let got = 0;
      const ps = await vWait(Promise.all(Array.from({ length: n }, async (_, i) => { const s = (await fb.m.get(fb.m.ref(fb.db, `${base}/${i}`))).val(); if (typeof s !== 'string') throw vErr('none'); onProg(++got / n); return s; })), 90000, 'net');
      const bin = atob(ps.join('')), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      blob = new Blob([a], { type });
    } else { const r = await (await vCache()).match('/' + base); if (!r) throw vErr('none'); blob = new Blob([await r.arrayBuffer()], { type }); }
    if (!blob.size) throw vErr('none');
    return (vUrls[base] = URL.createObjectURL(blob));
  }
  const videoBtn = (d, team, cls) => { const m = (((d.brand || {})[team]) || {}).video; return m && m.id ? `<button type="button" class="${cls || 'pri'}" data-video="${esc(team)}">▶ 작동 영상 (${num(m.dur, 0)}초)</button>` : ''; };
  async function playVideo(room, team, d) {
    const m = (((d.brand || {})[team]) || {}).video; if (!m || !m.id) return;
    const was = document.getElementById('dVideo'); if (was) { if (was.open) return; was.remove(); }
    const g = document.createElement('dialog'); g.id = 'dVideo'; g.setAttribute('aria-label', '작동 영상');
    g.innerHTML = `<div class="vh2"><b>${esc(tName(d, team))} 작동 영상</b><button type="button" class="pri" data-vclose>닫기</button></div><div class="vbox"><p>영상을 불러오는 중…</p></div>`;
    document.body.appendChild(g);
    const box = g.querySelector('.vbox'), close = () => { const v = box.querySelector('video'); if (v) v.pause(); g.remove(); };
    g.addEventListener('close', close);
    g.addEventListener('click', (e) => { if (e.target === g || e.target.closest('[data-vclose]')) { g.close(); close(); } });
    g.showModal();
    try {
      const url = await loadVideo(room, team, m, (p) => { const el = box.querySelector('p'); if (el) el.textContent = `영상을 불러오는 중… ${Math.round(p * 100)}%`; });
      if (!g.isConnected) return;
      const v = document.createElement('video'); v.controls = true; v.playsInline = true; v.src = url;
      v.onerror = () => { box.innerHTML = '<p>이 기기에서는 영상을 재생할 수 없어요. 크롬이나 엣지에서 열어 주세요.</p>'; };
      // 다시 녹화한 영상은 길이 정보가 없어서 끝까지 한 번 옮겨 길이를 찾음
      v.onloadedmetadata = () => {
        const go = () => { v.play().catch(() => {}); };
        if (Number.isFinite(v.duration)) return go();
        v.ondurationchange = () => { if (Number.isFinite(v.duration)) { v.ondurationchange = null; v.currentTime = 0; go(); } };
        v.currentTime = 1e7;
      };
      box.replaceChildren(v);
    } catch (e) { box.innerHTML = '<p>영상을 불러오지 못했어요. 닫고 다시 눌러 주세요.</p>'; }
  }
  const VIDEO_MSG = { read: '이 영상을 읽지 못했어요. MP4로 저장하거나 다른 휴대폰·노트북에서 올려 주세요.', short: '영상이 너무 짧아요. 30초 정도로 찍어 주세요.', big: '영상이 너무 커요. 30초 정도로 짧게 잘라서 올려 주세요.', old: '이 브라우저에서는 영상을 줄일 수 없어요. 크롬이나 엣지에서 올려 주세요.', net: '올리는 중에 인터넷이 끊겼어요. 다시 올려 주세요.' };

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
  // 예시 모둠(가상 4명)은 보여 주기용: 순위·점수 버튼·모둠 고르기·투자에는 안 나오고, all이 true일 때만 맨 뒤에 붙음
  const DEMO = 't99';
  function teamList(d, all) {
    return Object.entries((d && d.teams) || {}).filter(([id, t]) => t && typeof t === 'object' && (all || id !== DEMO))
      .map(([id, t]) => ({ id, name: String(t.name || '모둠').slice(0, 20), o: num(t.o, 99) }))
      .sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  }
  function tColor(d, id) { if (id === DEMO) return '#5B6472'; const i = teamList(d).findIndex((t) => t.id === id); return C.COLORS[(i < 0 ? 0 : i) % C.COLORS.length]; }
  function tName(d, id) { const t = teamList(d, true).find((x) => x.id === id); return t ? t.name : '(없는 모둠)'; }
  function logList(d) {
    return Object.entries((d && d.log) || {}).filter(([, l]) => l && Number.isFinite(Number(l.amt)))
      .map(([id, l]) => ({ id, team: String(l.team), amt: Math.round(Number(l.amt)), why: String(l.why || ''), memo: String(l.memo || ''), s: Math.min(8, Math.max(1, num(l.s, 1))), t: num(l.t, 0) }))
      .sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  }
  // 반마다 6차시 또는 8차시 수업 (표시가 없는 예전 반은 6차시)
  function sess(d) { return Number(((d && d.meta) || {}).sessions) === 8 ? 8 : 6; }
  function bugs(d) { return C.BUGS.filter((b) => !b.only8 || sess(d) === 8); }
  function ranking(d) {
    const logs = logList(d);
    return teamList(d).map((t) => ({ ...t, v: C.START + logs.reduce((a, l) => a + (l.team === t.id ? l.amt : 0), 0) })).sort((a, b) => b.v - a.v);
  }
  function list(obj) { return Object.entries(obj || {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ id, ...v })); }
  // 이 기기에서 쓰는 학생 번호 바꾸기 (다른 노트북에서 이어 하기 · 다음 사람이 쓰기). 값이 없으면 새 번호
  function setClientId(id) {
    const st = DB.mode === 'demo' ? sessionStorage : localStorage;
    try { if (id) st.setItem('greenClientId', id); else st.removeItem('greenClientId'); } catch (e) { /* */ }
    return id || clientId();
  }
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
  // 무선 알림 설계: 문장 + 블록 순서 (선생님 화면 팝업 · 학생 미리보기 공용)
  function radioHtml(id, x) {
    x = x || {};
    const m = D.radioMsg(x.msg) || '○○', gr = [0, `시작하면 실행`, '#1E90FF'], gs = [1, `라디오 그룹을 ${D.radioGroup(id)} 로 설정`, '#E3008C'];
    const bl = (h, rows) => `<div><b>${h}</b>${rows.map(([i, t, c]) => `<div style="margin:5px 0 0 ${i * 18}px;background:${c};color:#fff;font-weight:700;border-radius:8px;padding:7px 11px;font-size:15px;overflow-wrap:anywhere">${esc(t)}</div>`).join('')}</div>`;
    return `<p class="declare">"${esc(D.radioLine(x))}"</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:10px">
      ${bl(`보내는 쪽 · ${esc(x.from || '○○')}`, [gr, gs, [0, `${x.trig || '○○'} 감지하면 실행`, '#C724B1'], [1, `라디오 전송: 문자열 "${m}"`, '#E3008C']])}
      ${bl(`받는 쪽 · ${esc(x.to || '○○')}`, [gr, gs, [0, '라디오 수신하면 실행: receivedString', '#E3008C'], [1, `만약 receivedString = "${m}" 이면`, '#008C8E'], [2, x.act || '○○', '#1E90FF']])}</div>`;
  }
  // 디버깅 일지 (선생님 화면 팝업 · 학생 미리보기 공용)
  function debugHtml(g) {
    const ts = Array.isArray(g.tests) ? g.tests : [];
    return `<dl class="kv"><dt>상황</dt><dd>${esc(g.situ || '-')}</dd><dt>문제</dt><dd>${esc(g.prob || '-')}</dd><dt>목표</dt><dd>${esc(g.goal || '-')}</dd><dt>해결 방법</dt><dd><b>${esc(g.fix || '-')}</b></dd>
      <dt>최종 테스트</dt><dd>${C.TESTS.map((t) => `${ts.includes(t) ? '✅' : '⬜'} ${esc(t)}`).join('<br>')}</dd></dl>`;
  }
  // 모둠 기획서 한눈에 보기 (선생님 화면 팝업 · 학생 미리보기 공용)
  // d: 방 데이터, id: 모둠, media: {logo, poster}
  function teamDocHtml(d, id, media) {
    const c = ((d.company || {})[id]) || null, p = ((d.plans || {})[id]) || null, s = ((d.scripts || {})[id]) || null, b = ((d.brand || {})[id]) || {};
    media = { logo: safeImg((media || {}).logo), poster: safeImg((media || {}).poster) };
    const who = (o) => (o && o.nick ? `<span class="muted small"> · ${esc(o.nick)} · ${new Date(num(o.t, 0)).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 저장</span>` : '');
    const none = '<p class="muted">아직 저장하지 않았어요.</p>';
    const tags = (a) => (a && a.length ? `<div class="tagrow">${a.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : '<span class="muted">-</span>');
    const sl = D.lines(s), is8 = sess(d) === 8, g = ((d.debugs || {})[id]) || null;
    const extra = is8 ? `
      <section class="docsec"><h4>디버깅 일지 ${who(g)}</h4>${g ? debugHtml(g) : none}</section>` : '';
    return `
      <section class="docsec"><h4>① 회사 소개 ${who(c)}</h4>${c ? `<div class="s14">${D.company(c).map(([a, v, z]) => `<p>${a} <b class="blank">${esc(v || '　　　')}</b> ${z}</p>`).join('')}</div>
        <div class="lbl">회사 소개 대본</div><ol class="script">${D.companyScript(c).map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : none}</section>
      <section class="docsec"><h4>② 발명품 기획서 ${who(p)}</h4>${p ? `<p class="declare">"${esc(D.declare(p))}"</p>
        <dl class="kv"><dt>해결할 문제</dt><dd>${esc(p.problem || '-')}</dd><dt>센서</dt><dd>${tags(p.sensors)}</dd><dt>출력</dt><dd>${tags(p.outputs)}</dd><dt>작동 방법</dt><dd>${esc(p.how || '-')}</dd>
        <dt>제미나이 추천</dt><dd>${esc(p.gemAnswer || '-')}</dd><dt>최종 핵심 센서</dt><dd>${tags(p.final)}</dd><dt>고른 이유</dt><dd>${esc(p.why || '-')}</dd></dl>` : none}</section>${extra}
      <section class="docsec"><h4>③ 1분 피칭 대본 ${who(s)}</h4>${sl.length ? `${is8 && s.style && s.style.length ? `<div class="tagrow">${s.style.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}<ol class="script">${sl.map((l) => `<li>${esc(l)}</li>`).join('')}</ol><p class="muted small">말하는 시간 약 ${D.seconds(sl.join(''))}초 (목표 60초)</p>` : none}</section>
      <section class="docsec"><h4>④ 로고 · 포스터 · 작동 영상</h4>${videoBtn(d, id) ? `<p style="margin:0 0 12px">${videoBtn(d, id)}</p>` : '<p class="muted">작동 영상 없음</p>'}<div class="imgs">
        <figure>${media.logo ? `<img src="${media.logo}" alt="로고">` : '<div class="noimg">로고 없음</div>'}<figcaption>로고</figcaption></figure>
        <figure class="wide">${media.poster ? `<img src="${media.poster}" alt="포스터" data-zoom>` : '<div class="noimg">포스터 없음</div>'}<figcaption>포스터 ${C.POSTER_CHECK.filter(([k]) => (b.check || {})[k]).length}/${C.POSTER_CHECK.length} 점검</figcaption></figure></div></section>`;
  }

  // 모둠 역할표: 반을 나갔거나 모둠을 옮긴 학생의 자리는 빈자리로 봄
  function roles(d, team) {
    const r = ((d.roles || {})[team]) || {}, ps = d.players || {};
    return C.ROLES.map(([k, ic, n, job]) => { const raw = r[k] || null, p = raw && ps[raw], ok = !!p && p.team === team; return { k, ic, n, job, raw, cid: ok ? raw : null, nick: ok ? String(p.nick || '') : '' }; });
  }
  window.G = { DEMO, roles, saveVideo, dropVideo, playVideo, videoBtn, VIDEO_MSG, radioHtml, sess, bugs, debugHtml, D, josa, shrinkImage, teamDocHtml, safeImg, DB, C, esc, num, fmt, sgn, defaultTeams, teamList, tColor, tName, logList, ranking, list, clientId, setClientId, keepInputs, isTyping, joinUrl, newKey, store };
})();
