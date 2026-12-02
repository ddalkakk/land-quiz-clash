(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QuizEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const TRIVIA_POOL = [
    { q: '대한민국에서 면적이 가장 큰 섬은?', options: ['제주도', '거제도', '진도', '강화도'], a: 0, tag: '상식' },
    { q: '태양계에서 가장 큰 행성은?', options: ['토성', '목성', '천왕성', '화성'], a: 1, tag: '과학' },
    { q: '빛의 삼원색이 아닌 것은?', options: ['빨강', '초록', '파랑', '노랑'], a: 3, tag: '상식' },
    { q: '올림픽 오륜기에 들어가지 않는 색은?', options: ['검정', '노랑', '보라', '초록'], a: 2, tag: '상식' },
    { q: '물의 화학식은?', options: ['CO2', 'H2O', 'O2', 'NaCl'], a: 1, tag: '과학' },
    { q: '프랑스의 수도는?', options: ['리옹', '마르세유', '파리', '니스'], a: 2, tag: '지리' },
    { q: '호주의 수도는?', options: ['시드니', '멜버른', '캔버라', '브리즈번'], a: 2, tag: '지리' },
    { q: '캐나다의 수도는?', options: ['토론토', '밴쿠버', '오타와', '몬트리올'], a: 2, tag: '지리' },
    { q: '세상에서 가장 빠른 육상 동물은?', options: ['치타', '사자', '타조', '말'], a: 0, tag: '상식' },
    { q: '피아노의 표준 건반 개수는?', options: ['76개', '84개', '88개', '92개'], a: 2, tag: '상식' },
    { q: '지구에서 가장 높은 산은?', options: ['백두산', '킬리만자로', '에베레스트', '후지산'], a: 2, tag: '지리' },
    { q: '세종대왕이 훈민정음을 반포한 해는?', options: ['1392년', '1443년', '1446년', '1592년'], a: 2, tag: '역사' },
    { q: '인체에서 가장 큰 장기는?', options: ['심장', '간', '피부', '폐'], a: 2, tag: '과학' },
    { q: '1바이트(Byte)는 몇 비트(bit)인가?', options: ['4비트', '8비트', '16비트', '32비트'], a: 1, tag: 'IT' },
    { q: 'HTTP 상태 코드 중 "Not Found"는?', options: ['200', '301', '404', '500'], a: 2, tag: 'IT' },
    { q: '왕이 넘어지면 뭐라고 할까?', options: ['킹콩', '킹받네', '킹덤', '킹크랩'], a: 0, tag: '넌센스' },
    { q: '세상에서 가장 뜨거운 과일은?', options: ['천도복숭아', '파인애플', '용과', '석류'], a: 0, tag: '넌센스' },
    { q: '오리가 얼면 무엇이 될까?', options: ['언덕', '얼오리', '빙오리', '아이스덕'], a: 0, tag: '넌센스' },
    { q: '아몬드가 죽으면?', options: ['다이아몬드', '죽몬드', '아몬드죽', '블랙아몬드'], a: 0, tag: '넌센스' },
    { q: '소가 웃는 소리를 세 글자로?', options: ['우하하', '음메에', '소하하', '소소소'], a: 0, tag: '넌센스' },
    { q: '세상에서 가장 지루한 중학교는?', options: ['로딩중', '수업중', '시험중', '졸림중'], a: 0, tag: '넌센스' },
    { q: '딸기가 직장을 잃으면?', options: ['딸기시럽', '딸기잼', '딸기우유', '딸기주스'], a: 0, tag: '넌센스' },
    { q: '신사가 자기소개를 할 때 하는 말은?', options: ['신사임당', '나신사', '신사요', '하이신사'], a: 0, tag: '넌센스' },
    { q: '세상에서 가장 가난한 왕은?', options: ['최저임금', '거지왕', '동전왕', '알바왕'], a: 0, tag: '넌센스' },
    { q: '반성문을 영어로 하면?', options: ['글로벌', '리플렉션', '소리페이퍼', '미안북'], a: 0, tag: '넌센스' },
    { q: '우유가 넘어지면?', options: ['아야', '우유통', '밀크다운', '쏟아짐'], a: 0, tag: '넌센스' },
    { q: '대학 수강신청 실패 후 가장 많이 하는 행동은?', options: ['이삭줍기(정정)', '졸업식 참석', '학점 기부', '도서관 폐쇄'], a: 0, tag: '캠퍼스' },
    { q: '1학점당 보통 일주일에 몇 시간 수업일까?', options: ['1시간', '2시간', '3시간', '5시간'], a: 0, tag: '캠퍼스' },
    { q: '축구 한 팀의 필드 위 경기 인원은?', options: ['9명', '10명', '11명', '12명'], a: 2, tag: '스포츠' },
    { q: '농구에서 자유투 성공 시 얻는 점수는?', options: ['1점', '2점', '3점', '4점'], a: 0, tag: '스포츠' },
    { q: '지구 대기의 약 78%를 차지하는 기체는?', options: ['산소', '질소', '이산화탄소', '수소'], a: 1, tag: '과학' },
    { q: '모나리자를 그린 화가는?', options: ['미켈란젤로', '레오나르도 다빈치', '피카소', '고흐'], a: 1, tag: '예술' },
    { q: '혈액형 중 모든 혈액형에게 수혈받을 수 있는 형은?', options: ['A형', 'B형', 'O형', 'AB형'], a: 3, tag: '과학' },
    { q: '1년 중 낮의 길이가 가장 긴 절기는?', options: ['춘분', '하지', '추분', '동지'], a: 1, tag: '상식' },
    { q: '세계에서 가장 긴 강 중 하나로 꼽히는 아프리카의 강은?', options: ['나일강', '한강', '템스강', '센강'], a: 0, tag: '지리' },
    { q: '문어의 심장은 몇 개일까?', options: ['1개', '2개', '3개', '4개'], a: 2, tag: '상식' },
    { q: '바나나가 웃으면?', options: ['바나나킥', '바나나우유', '바나나빵', '바나나차차'], a: 0, tag: '넌센스' },
    { q: '세상에서 가장 빠른 닭은?', options: ['후다닥', '치킨런', '번개닭', '터보닭'], a: 0, tag: '넌센스' },
    { q: '금의 원소 기호는?', options: ['Ag', 'Au', 'Fe', 'Cu'], a: 1, tag: '과학' },
    { q: '대한민국 최초의 한글 소설로 알려진 작품은?', options: ['춘향전', '홍길동전', '심청전', '흥부전'], a: 1, tag: '문학' },
    { q: '2023년 대구광역시로 새롭게 편입된 군은?', options: ['칠곡군', '군위군', '청도군', '성주군'], a: 1, tag: '대구' },
    { q: '대구 도시철도 3호선의 가장 큰 특징은?', options: ['지하 5층 운행', '지상 모노레일', '자기부상열차', '2층 열차'], a: 1, tag: '대구' },
    { q: '대구 이월드의 상징적인 전망대 타워 이름은?', options: ['63타워', '83타워', '93타워', '103타워'], a: 1, tag: '대구' },
    { q: '대구 10미(味)에 해당하지 않는 음식은?', options: ['납작만두', '따로국밥', '안지랑 곱창', '초당순두부'], a: 3, tag: '대구' },
    { q: '대구에서 여름철 치맥 페스티벌이 열리는 대표적인 공원은?', options: ['두류공원', '올림픽공원', '해운대공원', '선유도공원'], a: 0, tag: '대구' },
    { q: '대구 수성구에 위치한 삼성 라이온즈의 홈구장은?', options: ['고척스카이돔', '라이온즈파크', '챔피언스필드', '사직구장'], a: 1, tag: '대구' },
    { q: '대구의 대표적인 번화가로 반월당과 이어지는 곳은?', options: ['동성로', '서면', '충장로', '은행동'], a: 0, tag: '대구' },
  ];

  const CHOSUNG_POOL = [
    { category: '음식', chosung: 'ㄱㅊㅉㄱ', answer: '김치찌개', wrongs: ['간장게장', '고추장찌개', '감자튀김'] },
    { category: '음식', chosung: 'ㄸㅂㅇ', answer: '떡볶이', wrongs: ['땅콩빵', '닭볶음', '뚱바나'] },
    { category: '음식', chosung: 'ㅅㄱㅅ', answer: '삼겹살', wrongs: ['소갈비', '생선구이', '쌀국수'] },
    { category: '음식', chosung: 'ㅇㅁㄹㅋㄴ', answer: '아메리카노', wrongs: ['오렌지주스', '아이스티', '에스프레소'] },
    { category: '음식', chosung: 'ㅁㄹㅌ', answer: '마라탕', wrongs: ['마라샹궈', '메론빵', '물냉면'] },
    { category: '캠퍼스', chosung: 'ㅅㄱㅅㅊ', answer: '수강신청', wrongs: ['시간표짜', '시험성적', '수업시간'] },
    { category: '캠퍼스', chosung: 'ㅈㄱㄱㅅ', answer: '중간고사', wrongs: ['조별과제', '졸업기사', '전공교수'] },
    { category: '캠퍼스', chosung: 'ㅈㅂㄱㅈ', answer: '조별과제', wrongs: ['주간과제', '중간고사', '장학금지'] },
    { category: '캠퍼스', chosung: 'ㄱㅇㅅ', answer: '강의실', wrongs: ['교수실', '기숙사', '과사무실'] },
    { category: '캠퍼스', chosung: 'ㅎㅅㅅㄷ', answer: '학생식당', wrongs: ['학사일정', '핵심수업', '학교생활'] },
    { category: '일상', chosung: 'ㅅㅁㅌㅍ', answer: '스마트폰', wrongs: ['스마트워치', '스피커폰', '실물티켓'] },
    { category: '일상', chosung: 'ㅈㅎㅊ', answer: '지하철', wrongs: ['자전거', '정류장', '자동차'] },
    { category: '일상', chosung: 'ㅍㅇㅈ', answer: '편의점', wrongs: ['피시방', '빵집', '포장마차'] },
    { category: '동물', chosung: 'ㄱㅇㅇ', answer: '고양이', wrongs: ['강아지', '기러기', '고라니'] },
    { category: '동물', chosung: 'ㄷㄱㄹ', answer: '돌고래', wrongs: ['다람쥐', '도마뱀', '독수리'] },
    { category: '동물', chosung: 'ㅋㄲㄹ', answer: '코끼리', wrongs: ['캥거루', '코알라', '카멜레온'] },
    { category: 'IT', chosung: 'ㅇㄱㅈㄴ', answer: '인공지능', wrongs: ['알고리즘', '인터넷망', '안전장치'] },
    { category: 'IT', chosung: 'ㅂㄹㅋㅊㅇ', answer: '블록체인', wrongs: ['브라우저', '백엔드웹', '바이러스'] },
    { category: '스포츠', chosung: 'ㅂㄷㅁㅌ', answer: '배드민턴', wrongs: ['볼링장', '복싱경기', '보디빌딩'] },
    { category: '영화/문화', chosung: 'ㄴㅍㄹㅅ', answer: '넷플릭스', wrongs: ['노래방', '뉴스피드', '네비게이션'] },
    { category: '대구', chosung: 'ㄷㅅㄹ', answer: '동성로', wrongs: ['달성로', '대신로', '동신로'] },
    { category: '대구', chosung: 'ㅅㅅㅁ', answer: '수성못', wrongs: ['서문맛', '성서몰', '신서면'] },
    { category: '대구', chosung: 'ㄴㅉㅁㄷ', answer: '납작만두', wrongs: ['녹차만두', '냉채만두', '남쪽만두'] },
    { category: '대구', chosung: 'ㅍㄱㅅ', answer: '팔공산', wrongs: ['포근산', '평강산', '풍기산'] },
  ];

  const EMOJI_PAIRS = [
    ['😀', '😃'], ['😊', '☺️'], ['😎', '🤓'], ['🍎', '🍅'],
    ['🐶', '🦊'], ['🐱', '🐯'], ['🌙', '🍌'], ['⭐', '🌟'],
    ['🔵', '🟣'], ['🍀', '☘️'], ['🍕', '🧀'], ['👻', '💀'],
    ['🚀', '🛸'], ['🎈', '🔴'], ['🐼', '🐨'], ['🍩', '🍪'],
  ];

  const STROOP_COLORS = [
    { name: '빨강', hex: '#EF4444' },
    { name: '파랑', hex: '#3B82F6' },
    { name: '초록', hex: '#10B981' },
    { name: '노랑', hex: '#F59E0B' },
  ];

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function generateTrivia() {
    const item = pick(TRIVIA_POOL);
    const indexed = item.options.map((text, idx) => ({ text, isAnswer: idx === item.a }));
    const shuffled = shuffle(indexed);
    return {
      type: 'trivia',
      title: `스피드 퀴즈 · ${item.tag}`,
      prompt: item.q,
      options: shuffled.map((x) => x.text),
      answerIndex: shuffled.findIndex((x) => x.isAnswer),
      timeLimitMs: 9000,
    };
  }

  function generateChosung() {
    const item = pick(CHOSUNG_POOL);
    const all = shuffle([item.answer, ...item.wrongs]);
    return {
      type: 'chosung',
      title: `초성 퀴즈 · ${item.category}`,
      chosung: item.chosung,
      prompt: '초성에 맞는 단어를 고르세요!',
      options: all,
      answerIndex: all.indexOf(item.answer),
      timeLimitMs: 8500,
    };
  }

  function generateMath() {
    const mode = Math.floor(Math.random() * 3);
    let a, b, op, ans;
    if (mode === 0) {
      a = 14 + Math.floor(Math.random() * 55);
      b = 12 + Math.floor(Math.random() * 45);
      op = '+';
      ans = a + b;
    } else if (mode === 1) {
      a = 45 + Math.floor(Math.random() * 50);
      b = 12 + Math.floor(Math.random() * 32);
      op = '-';
      ans = a - b;
    } else {
      a = 6 + Math.floor(Math.random() * 11);
      b = 4 + Math.floor(Math.random() * 8);
      op = '×';
      ans = a * b;
    }

    const wrongSet = new Set();
    while (wrongSet.size < 3) {
      const delta = pick([-12, -10, -4, -3, -2, -1, 1, 2, 3, 4, 10, 12]);
      const candidate = ans + delta;
      if (candidate > 0 && candidate !== ans) wrongSet.add(candidate);
    }
    const opts = shuffle([ans, ...Array.from(wrongSet)]).map(String);
    return {
      type: 'math',
      title: '스피드 암산',
      prompt: `${a} ${op} ${b} = ?`,
      options: opts,
      answerIndex: opts.indexOf(String(ans)),
      timeLimitMs: 8000,
    };
  }

  function generateStroop() {
    const textColor = pick(STROOP_COLORS);
    const inkColor = pick(STROOP_COLORS.filter((c) => c.name !== textColor.name));
    const askInk = Math.random() < 0.7; // 70% 글자 색깔, 30% 글자 뜻
    const shuffledColors = shuffle(STROOP_COLORS);
    const targetName = askInk ? inkColor.name : textColor.name;
    return {
      type: 'stroop',
      title: '스트룹 색깔 미션',
      prompt: askInk ? '글자의 "색깔"을 고르세요!' : '글자가 뜻하는 "단어"를 고르세요!',
      word: textColor.name,
      wordHex: inkColor.hex,
      options: shuffledColors.map((c) => ({ label: c.name, hex: c.hex })),
      answerIndex: shuffledColors.findIndex((c) => c.name === targetName),
      timeLimitMs: 7500,
    };
  }

  function generateSequence() {
    const nums = shuffle([1, 2, 3, 4, 5, 6]);
    return {
      type: 'sequence',
      title: '순발력 미션',
      prompt: '1부터 6까지 순서대로 빠르게 터치!',
      numbers: nums,
      timeLimitMs: 8500,
    };
  }

  function generateEmoji() {
    const pair = pick(EMOJI_PAIRS);
    const flip = Math.random() < 0.5;
    const base = flip ? pair[0] : pair[1];
    const odd = flip ? pair[1] : pair[0];
    const total = 16;
    const oddIndex = Math.floor(Math.random() * total);
    const grid = Array.from({ length: total }, (_, i) => (i === oddIndex ? odd : base));
    return {
      type: 'emoji',
      title: '다른 이모지 찾기',
      prompt: '딱 하나 다른 이모지를 찾으세요!',
      grid,
      answerIndex: oddIndex,
      timeLimitMs: 8500,
    };
  }

  function generateTiming() {
    const targetSec = pick([2.5, 3.0, 3.5]);
    return {
      type: 'timing',
      title: '감각 타이밍 미션',
      prompt: `숫자가 가려져도 정확히 ${targetSec.toFixed(1)}초에 STOP!`,
      targetMs: targetSec * 1000,
      toleranceMs: 480,
      hideAfterMs: 1000,
      timeLimitMs: 7500,
    };
  }

  const TYPES = ['trivia', 'chosung', 'math', 'stroop', 'sequence', 'emoji', 'timing'];

  function generateChallenge(preferredType) {
    const type = preferredType && TYPES.includes(preferredType) ? preferredType : pick(TYPES);
    let challenge;
    switch (type) {
      case 'trivia': challenge = generateTrivia(); break;
      case 'chosung': challenge = generateChosung(); break;
      case 'math': challenge = generateMath(); break;
      case 'stroop': challenge = generateStroop(); break;
      case 'sequence': challenge = generateSequence(); break;
      case 'emoji': challenge = generateEmoji(); break;
      case 'timing': challenge = generateTiming(); break;
      default: challenge = generateTrivia();
    }
    challenge.id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return challenge;
  }

  return {
    TYPES,
    generateChallenge,
  };
});
