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
    { q: '세상에서 가장 가난한 왕은?', options: ['최저임금', '거지왕', '동전왕', '알바왕'], a: 0, tag: '넌센스' },
    { q: '반성문을 영어로 하면?', options: ['글로벌', '리플렉션', '소리페이퍼', '미안북'], a: 0, tag: '넌센스' },
    { q: '바나나가 웃으면?', options: ['바나나킥', '바나나우유', '바나나빵', '바나나차차'], a: 0, tag: '넌센스' },
    { q: '세상에서 가장 빠른 닭은?', options: ['후다닥', '치킨런', '번개닭', '터보닭'], a: 0, tag: '넌센스' },
    { q: '축구 한 팀의 필드 위 경기 인원은?', options: ['9명', '10명', '11명', '12명'], a: 2, tag: '스포츠' },
    { q: '농구에서 자유투 성공 시 얻는 점수는?', options: ['1점', '2점', '3점', '4점'], a: 0, tag: '스포츠' },
    { q: '지구 대기의 약 78%를 차지하는 기체는?', options: ['산소', '질소', '이산화탄소', '수소'], a: 1, tag: '과학' },
    { q: '모나리자를 그린 화가는?', options: ['미켈란젤로', '레오나르도 다빈치', '피카소', '고흐'], a: 1, tag: '예술' },
    { q: '1년 중 낮의 길이가 가장 긴 절기는?', options: ['춘분', '하지', '추분', '동지'], a: 1, tag: '상식' },
    { q: '문어의 심장은 몇 개일까?', options: ['1개', '2개', '3개', '4개'], a: 2, tag: '상식' },
    { q: '금의 원소 기호는?', options: ['Ag', 'Au', 'Fe', 'Cu'], a: 1, tag: '과학' },
    { q: '대한민국 최초의 한글 소설로 알려진 작품은?', options: ['춘향전', '홍길동전', '심청전', '흥부전'], a: 1, tag: '문학' },
    { q: '2023년 대구광역시로 새롭게 편입된 군은?', options: ['칠곡군', '군위군', '청도군', '성주군'], a: 1, tag: '대구' },
    { q: '대구 도시철도 3호선의 가장 큰 특징은?', options: ['지하 5층 운행', '지상 모노레일', '자기부상열차', '2층 열차'], a: 1, tag: '대구' },
    { q: '대구 이월드의 상징적인 전망대 타워 이름은?', options: ['63타워', '83타워', '93타워', '103타워'], a: 1, tag: '대구' },
    { q: '대구 10미(味)에 해당하지 않는 음식은?', options: ['납작만두', '따로국밥', '안지랑 곱창', '초당순두부'], a: 3, tag: '대구' },
    { q: '대구 치맥 페스티벌이 열리는 대표적인 공원은?', options: ['두류공원', '올림픽공원', '해운대공원', '선유도공원'], a: 0, tag: '대구' },
    { q: '대구 수성구에 위치한 삼성 라이온즈 홈구장은?', options: ['고척스카이돔', '라이온즈파크', '챔피언스필드', '사직구장'], a: 1, tag: '대구' },
    { q: '김광석 다시그리기길이 위치한 대구 동네는?', options: ['대봉동', '상인동', '침산동', '만촌동'], a: 0, tag: '대구' },
    { q: '대구에서 곱창 골목으로 가장 유명한 곳은?', options: ['안지랑', '동성로', '범어네거리', '신매광장'], a: 0, tag: '대구' },
    { q: '대구 사문진 나루터가 있는 지역은?', options: ['화원읍', '가창면', '현풍읍', '다사읍'], a: 0, tag: '대구' },
    { q: '대한민국에서 두 번째로 높은 산(남한 최고봉)은?', options: ['지리산', '설악산', '한라산', '덕유산'], a: 2, tag: '지리' },
    { q: '별이 빛나는 밤을 그린 화가는?', options: ['모네', '빈센트 반 고흐', '피카소', '클림트'], a: 1, tag: '예술' },
    { q: '컴퓨터의 두뇌 역할을 하는 부품은?', options: ['GPU', 'CPU', 'SSD', 'LAN'], a: 1, tag: 'IT' },
    { q: '야구에서 만루 홈런을 치면 몇 점이 올라갈까?', options: ['2점', '3점', '4점', '5점'], a: 2, tag: '스포츠' },
    { q: '인간의 정상 체온에 가장 가까운 온도는?', options: ['35.0℃', '36.5℃', '38.0℃', '39.5℃'], a: 1, tag: '과학' },
    { q: '커피 원두를 볶는 과정을 영어로 뭐라고 할까?', options: ['브루잉', '로스팅', '드리핑', '그라인딩'], a: 1, tag: '일상' },
    { q: '1킬로미터(km)는 몇 미터(m)인가?', options: ['100m', '500m', '1000m', '10000m'], a: 2, tag: '상식' },
    { q: '세계에서 면적이 가장 넓은 나라는?', options: ['미국', '중국', '캐나다', '러시아'], a: 3, tag: '지리' },
    { q: '서울에서 가장 높은 초고층 빌딩은?', options: ['63빌딩', '롯데월드타워', '남산서울타워', '파크원'], a: 1, tag: '서울' },
    { q: '서울 지하철 중 순환선(초록색)으로 유명한 노선은?', options: ['1호선', '2호선', '4호선', '9호선'], a: 1, tag: '서울' },
    { q: '서울에서 "성수동 카페거리"가 위치한 자치구는?', options: ['강남구', '성동구', '마포구', '종로구'], a: 1, tag: '서울' },
    { q: '서울의 대표 대학가인 홍대입구·연남동이 있는 구는?', options: ['마포구', '용산구', '광진구', '관악구'], a: 0, tag: '서울' },
    { q: '서울 경복궁과 광화문 광장이 위치한 자치구는?', options: ['중구', '종로구', '서초구', '성북구'], a: 1, tag: '서울' },
    { q: '부산의 대표적인 야경 명소 "광안대교"가 보이는 해수욕장은?', options: ['해운대', '광안리', '송정', '다대포'], a: 1, tag: '부산' },
    { q: '부산 롯데 자이언츠의 홈구장 "사직야구장"이 있는 구는?', options: ['해운대구', '동래구', '수영구', '남구'], a: 1, tag: '부산' },
    { q: '부산의 대표 전통 수산시장으로 남포동 인근에 있는 시장은?', options: ['서문시장', '자갈치시장', '광장시장', '모래내시장'], a: 1, tag: '부산' },
    { q: '부산 "감천문화마을"이 위치한 자치구는?', options: ['사하구', '영도구', '기장군', '금정구'], a: 0, tag: '부산' },
    { q: '대전의 전국구 유명 빵집 이름은?', options: ['이성당', '성심당', '풍년제과', '삼송빵집'], a: 1, tag: '전국' },
    { q: '대한민국에서 면적이 가장 넓은 도(道)는?', options: ['경기도', '강원도', '경상북도', '전라남도'], a: 2, tag: '전국' },
    { q: '전주 한옥마을과 비빔밥으로 유명한 지역은?', options: ['전북', '전남', '충북', '경남'], a: 0, tag: '전국' },
    { q: '제주도에서 가장 높은 산이자 남한 최고봉은?', options: ['지리산', '설악산', '한라산', '태백산'], a: 2, tag: '전국' },
  ];

  const OX_POOL = [
    { q: '대구광역시에는 바다(해안선)가 있다.', a: false, tag: '대구' },
    { q: '군위군은 현재 경상북도가 아니라 대구광역시 소속이다.', a: true, tag: '대구' },
    { q: '대구 도시철도 1호선과 2호선은 반월당역에서 환승한다.', a: true, tag: '대구' },
    { q: '수성못은 대구광역시 달서구에 위치해 있다.', a: false, tag: '대구' },
    { q: '팔공산은 2023년에 국립공원으로 승격되었다.', a: true, tag: '대구' },
    { q: '토마토는 식물학적으로 과일(열매)에 속한다.', a: true, tag: '과학' },
    { q: '남극에는 북극곰이 야생으로 살고 있다.', a: false, tag: '상식' },
    { q: '소리는 진공(우주 공간)에서도 빠르게 전달된다.', a: false, tag: '과학' },
    { q: '지구는 태양 주위를 1년에 약 한 바퀴 공전한다.', a: true, tag: '과학' },
    { q: '상어는 뼈가 아니라 연골로 이루어진 어류다.', a: true, tag: '상식' },
    { q: '인간의 뼈 개수는 아기 때보다 어른이 되었을 때 더 많다.', a: false, tag: '과학' },
    { q: '올림픽은 4년마다 개최된다.', a: true, tag: '스포츠' },
    { q: '호주의 수도는 시드니다.', a: false, tag: '지리' },
    { q: '번개는 천둥소리보다 먼저 보인다.', a: true, tag: '과학' },
    { q: '고래는 어류가 아니라 포유류다.', a: true, tag: '상식' },
    { q: '대한민국의 국화는 진달래다.', a: false, tag: '상식' },
    { q: '바나나는 나무가 아니라 거대한 풀(초본식물)이다.', a: true, tag: '과학' },
    { q: '1시간은 3600초다.', a: true, tag: '상식' },
    { q: '독도는 경상북도 울릉군에 속한다.', a: true, tag: '지리' },
    { q: '태양은 행성이 아니라 항성(스스로 빛나는 별)이다.', a: true, tag: '과학' },
    { q: '에펠탑은 영국 런던에 있다.', a: false, tag: '지리' },
    { q: '꿀은 상온에서 거의 상하지 않는 식품이다.', a: true, tag: '상식' },
    { q: '배구 한 팀의 코트 위 경기 인원은 6명이다.', a: true, tag: '스포츠' },
    { q: '물은 0℃에서 끓기 시작한다.', a: false, tag: '과학' },
    { q: '서울특별시에는 총 25개의 자치구가 있다.', a: true, tag: '서울' },
    { q: '남산서울타워는 서울 강남구에 위치해 있다.', a: false, tag: '서울' },
    { q: '부산 해운대는 대한민국에서 가장 유명한 해수욕장 중 하나다.', a: true, tag: '부산' },
    { q: '부산 영도구는 다리로 연결된 섬 지역이다.', a: true, tag: '부산' },
    { q: '세종특별자치시는 대한민국의 행정중심복합도시다.', a: true, tag: '전국' },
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
    { category: '대구', chosung: 'ㄷㅅㄹ', answer: '동성로', wrongs: ['달성로', '대신로', '동신로'] },
    { category: '대구', chosung: 'ㅅㅅㅁ', answer: '수성못', wrongs: ['서문맛', '성서몰', '신서면'] },
    { category: '대구', chosung: 'ㄴㅉㅁㄷ', answer: '납작만두', wrongs: ['녹차만두', '냉채만두', '남쪽만두'] },
    { category: '대구', chosung: 'ㅍㄱㅅ', answer: '팔공산', wrongs: ['포근산', '평강산', '풍기산'] },
    { category: '대구', chosung: 'ㅂㅇㄷ', answer: '반월당', wrongs: ['범어동', '봉덕동', '비산동'] },
    { category: '대구', chosung: 'ㅅㅁㅅㅈ', answer: '서문시장', wrongs: ['수성시장', '성서시장', '상인시장'] },
    { category: '일상', chosung: 'ㅅㅁㅌㅍ', answer: '스마트폰', wrongs: ['스마트워치', '스피커폰', '실물티켓'] },
    { category: '일상', chosung: 'ㅈㅎㅊ', answer: '지하철', wrongs: ['자전거', '정류장', '자동차'] },
    { category: '일상', chosung: 'ㅍㅇㅈ', answer: '편의점', wrongs: ['피시방', '빵집', '포장마차'] },
    { category: '동물', chosung: 'ㄱㅇㅇ', answer: '고양이', wrongs: ['강아지', '기러기', '고라니'] },
    { category: '동물', chosung: 'ㄷㄱㄹ', answer: '돌고래', wrongs: ['다람쥐', '도마뱀', '독수리'] },
    { category: 'IT', chosung: 'ㅇㄱㅈㄴ', answer: '인공지능', wrongs: ['알고리즘', '인터넷망', '안전장치'] },
    { category: '스포츠', chosung: 'ㅂㄷㅁㅌ', answer: '배드민턴', wrongs: ['볼링장', '복싱경기', '보디빌딩'] },
    { category: '문화', chosung: 'ㄴㅍㄹㅅ', answer: '넷플릭스', wrongs: ['노래방', '뉴스피드', '네비게이션'] },
  ];

  const PROVERB_POOL = [
    { q: '가는 말이 고와야 [ ___ ]', options: ['오는 말이 곱다', '길도 빨라진다', '친구도 많다', '복이 들어온다'], a: 0 },
    { q: '티끌 모아 [ ___ ]', options: ['태산', '부자', '바다', '황금'], a: 0 },
    { q: '호랑이도 제 말 하면 [ ___ ]', options: ['온다', '도망간다', '포효한다', '잠든다'], a: 0 },
    { q: '낮말은 새가 듣고 밤말은 [ ___ ]', options: ['쥐가 듣는다', '달이 듣는다', '바람이 듣는다', '별이 듣는다'], a: 0 },
    { q: '소 잃고 [ ___ ] 고친다', options: ['외양간', '지붕', '대문', '울타리'], a: 0 },
    { q: '금강산도 [ ___ ]', options: ['식후경', '등산부터', '아침부터', '단풍부터'], a: 0 },
    { q: '시작이 [ ___ ]이다', options: ['반', '전부', '끝', '기적'], a: 0 },
    { q: '백지장도 [ ___ ] 낫다', options: ['맞들면', '접으면', '모으면', '읽으면'], a: 0 },
    { q: '원숭이도 [ ___ ] 떨어질 때가 있다', options: ['나무에서', '바위에서', '하늘에서', '지붕에서'], a: 0 },
    { q: '우물 안 [ ___ ]', options: ['개구리', '물고기', '거북이', '도롱뇽'], a: 0 },
    { q: '사자성어 "일석이조"의 뜻은?', options: ['한 번에 두 가지 이득', '하루에 두 번 식사', '돌 하나로 다리 놓기', '새 두 마리 키우기'], a: 0 },
    { q: '사자성어 "동문서답"의 뜻은?', options: ['묻는 말에 엉뚱한 대답', '동쪽 문으로 나가기', '함께 공부하는 친구', '빠르고 정확한 답변'], a: 0 },
    { q: '사자성어 "대기만성"의 뜻은?', options: ['큰 그릇은 늦게 이루어짐', '기다림 끝에 휴식', '모든 일이 순조로움', '큰 산을 넘음'], a: 0 },
    { q: '사자성어 "새옹지마"의 뜻은?', options: ['인생의 길흉은 알 수 없음', '말을 빠르게 달림', '아침 일찍 일어남', '새로운 친구를 만남'], a: 0 },
    { q: '사자성어 "자업자득"의 뜻은?', options: ['자기가 저지른 일의 결과', '혼자서 사업을 성공함', '스스로 지식을 얻음', '남의 도움으로 해결'], a: 0 },
    { q: '돌다리도 [ ___ ] 건너라', options: ['두들겨 보고', '뛰어서', '천천히', '돌아보며'], a: 0 },
    { q: '고래 싸움에 [ ___ ] 등 터진다', options: ['새우', '멸치', '오징어', '거북이'], a: 0 },
    { q: '아니 땐 굴뚝에 [ ___ ] 날까', options: ['연기', '불꽃', '바람', '소리'], a: 0 },
  ];

  const CAPITAL_POOL = [
    { flag: '🇫🇷', country: '프랑스', capital: '파리', wrongs: ['리옹', '마르세유', '니스'] },
    { flag: '🇯🇵', country: '일본', capital: '도쿄', wrongs: ['오사카', '교토', '후쿠오카'] },
    { flag: '🇺🇸', country: '미국', capital: '워싱턴 D.C.', wrongs: ['뉴욕', '로스앤젤레스', '시카고'] },
    { flag: '🇦🇺', country: '호주', capital: '캔버라', wrongs: ['시드니', '멜버른', '브리즈번'] },
    { flag: '🇨🇦', country: '캐나다', capital: '오타와', wrongs: ['토론토', '밴쿠버', '몬트리올'] },
    { flag: '🇬🇧', country: '영국', capital: '런던', wrongs: ['맨체스터', '리버풀', '옥스퍼드'] },
    { flag: '🇩🇪', country: '독일', capital: '베를린', wrongs: ['뮌헨', '프랑크푸르트', '함부르크'] },
    { flag: '🇮🇹', country: '이탈리아', capital: '로마', wrongs: ['밀라노', '베네치아', '피렌체'] },
    { flag: '🇪🇸', country: '스페인', capital: '마드리드', wrongs: ['바르셀로나', '세비야', '발렌시아'] },
    { flag: '🇧🇷', country: '브라질', capital: '브라질리아', wrongs: ['리우데자네이루', '상파울루', '사우바도르'] },
    { flag: '🇹🇭', country: '태국', capital: '방콕', wrongs: ['치앙마이', '푸껫', '파타야'] },
    { flag: '🇻🇳', country: '베트남', capital: '하노이', wrongs: ['호찌민', '다낭', '나트랑'] },
    { flag: '🇨🇭', country: '스위스', capital: '베른', wrongs: ['취리히', '제네바', '루체른'] },
    { flag: '🇪🇬', country: '이집트', capital: '카이로', wrongs: ['알렉산드리아', '룩소르', '기자'] },
    { flag: '🇹🇷', country: '튀르키예', capital: '앙카라', wrongs: ['이스탄불', '이즈미르', '안탈리아'] },
    { flag: '🇳🇿', country: '뉴질랜드', capital: '웰링턴', wrongs: ['오클랜드', '크라이스트처치', '퀸스타운'] },
    { flag: '🇸🇪', country: '스웨덴', capital: '스톡홀름', wrongs: ['예테보리', '말뫼', '오슬로'] },
    { flag: '🇲🇽', country: '멕시코', capital: '멕시코시티', wrongs: ['칸쿤', '과달라하라', '몬테레이'] },
  ];

  const EMOJI_PAIRS = [
    ['😀', '😃'], ['😊', '☺️'], ['😎', '🤓'], ['🍎', '🍅'],
    ['🐶', '🦊'], ['🐱', '🐯'], ['🌙', '🍌'], ['⭐', '🌟'],
    ['🔵', '🟣'], ['🍀', '☘️'], ['🍕', '🧀'], ['👻', '💀'],
    ['🚀', '🛸'], ['🎈', '🔴'], ['🐼', '🐨'], ['🍩', '🍪'],
    ['🌸', '🌺'], ['🍋', '🍈'], ['🚗', '🚕'], ['🎵', '🎶'],
  ];

  const STROOP_COLORS = [
    { name: '빨강', hex: '#EF4444' },
    { name: '파랑', hex: '#2B7FFF' },
    { name: '초록', hex: '#14B87A' },
    { name: '노랑', hex: '#F59E0B' },
  ];

  const TYPES = [
    'trivia', 'ox', 'chosung', 'math', 'compare', 'proverb',
    'capital', 'stroop', 'sequence', 'emoji', 'timing', 'memory', 'whack'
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

  // Non-repeating shuffle bags!
  let typeBag = [];
  let lastType = null;
  const poolBags = {};

  function drawFromPool(poolName, pool) {
    if (!poolBags[poolName] || poolBags[poolName].length === 0) {
      poolBags[poolName] = shuffle(pool.map((_, i) => i));
    }
    return pool[poolBags[poolName].pop()];
  }

  function drawNextType() {
    if (typeBag.length === 0) {
      typeBag = shuffle(TYPES);
      if (typeBag[typeBag.length - 1] === lastType && typeBag.length > 1) {
        const tmp = typeBag[0];
        typeBag[0] = typeBag[typeBag.length - 1];
        typeBag[typeBag.length - 1] = tmp;
      }
    }
    lastType = typeBag.pop();
    return lastType;
  }

  function generateTrivia() {
    const item = drawFromPool('trivia', TRIVIA_POOL);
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

  function generateOX() {
    const item = drawFromPool('ox', OX_POOL);
    return {
      type: 'ox',
      title: `초고속 O/X · ${item.tag}`,
      prompt: item.q,
      answer: item.a,
      timeLimitMs: 7500,
    };
  }

  function generateChosung() {
    const item = drawFromPool('chosung', CHOSUNG_POOL);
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
      a = 15 + Math.floor(Math.random() * 60);
      b = 14 + Math.floor(Math.random() * 48);
      op = '+'; ans = a + b;
    } else if (mode === 1) {
      a = 48 + Math.floor(Math.random() * 50);
      b = 13 + Math.floor(Math.random() * 34);
      op = '-'; ans = a - b;
    } else {
      a = 6 + Math.floor(Math.random() * 12);
      b = 4 + Math.floor(Math.random() * 8);
      op = '×'; ans = a * b;
    }
    const wrongSet = new Set();
    while (wrongSet.size < 3) {
      const candidate = ans + pick([-12, -10, -4, -3, -2, -1, 1, 2, 3, 4, 10, 12]);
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

  function generateCompare() {
    const makeExpr = () => {
      const k = Math.floor(Math.random() * 3);
      if (k === 0) {
        const a = 15 + Math.floor(Math.random() * 40), b = 12 + Math.floor(Math.random() * 35);
        return { text: `${a} + ${b}`, val: a + b };
      }
      if (k === 1) {
        const a = 60 + Math.floor(Math.random() * 40), b = 10 + Math.floor(Math.random() * 30);
        return { text: `${a} - ${b}`, val: a - b };
      }
      const a = 5 + Math.floor(Math.random() * 9), b = 4 + Math.floor(Math.random() * 8);
      return { text: `${a} × ${b}`, val: a * b };
    };
    let left = makeExpr(), right = makeExpr();
    while (left.val === right.val || Math.abs(left.val - right.val) > 25) {
      right = makeExpr();
    }
    return {
      type: 'compare',
      title: '수식 크기 대결',
      prompt: '어느 쪽 값이 더 클까요?',
      left: left.text,
      right: right.text,
      answerSide: left.val > right.val ? 'left' : 'right',
      timeLimitMs: 7500,
    };
  }

  function generateProverb() {
    const item = drawFromPool('proverb', PROVERB_POOL);
    const indexed = item.options.map((text, idx) => ({ text, isAnswer: idx === item.a }));
    const shuffled = shuffle(indexed);
    return {
      type: 'proverb',
      title: '속담 · 사자성어',
      prompt: item.q,
      options: shuffled.map((x) => x.text),
      answerIndex: shuffled.findIndex((x) => x.isAnswer),
      timeLimitMs: 9000,
    };
  }

  function generateCapital() {
    const item = drawFromPool('capital', CAPITAL_POOL);
    const all = shuffle([item.capital, ...item.wrongs]);
    return {
      type: 'capital',
      title: '세계 국기 · 수도 퀴즈',
      flag: item.flag,
      prompt: `${item.country}의 수도는 어디일까요?`,
      options: all,
      answerIndex: all.indexOf(item.capital),
      timeLimitMs: 8500,
    };
  }

  function generateStroop() {
    const textColor = pick(STROOP_COLORS);
    const inkColor = pick(STROOP_COLORS.filter((c) => c.name !== textColor.name));
    const askInk = Math.random() < 0.7;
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
    const reverse = Math.random() < 0.35;
    return {
      type: 'sequence',
      title: reverse ? '순발력 역순 미션' : '순발력 미션',
      prompt: reverse ? '6부터 1까지 거꾸로 빠르게 터치!' : '1부터 6까지 순서대로 빠르게 터치!',
      numbers: shuffle([1, 2, 3, 4, 5, 6]),
      reverse,
      timeLimitMs: 8500,
    };
  }

  function generateEmoji() {
    const pair = drawFromPool('emoji', EMOJI_PAIRS);
    const flip = Math.random() < 0.5;
    const base = flip ? pair[0] : pair[1];
    const odd = flip ? pair[1] : pair[0];
    const oddIndex = Math.floor(Math.random() * 16);
    const grid = Array.from({ length: 16 }, (_, i) => (i === oddIndex ? odd : base));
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

  function generateMemory() {
    const targets = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3).sort((a, b) => a - b);
    return {
      type: 'memory',
      title: '순간 기억력 미션',
      prompt: '반짝이는 3칸을 외웠다가 똑같이 누르세요!',
      targets,
      revealMs: 1350,
      timeLimitMs: 8500,
    };
  }

  function generateWhack() {
    const indices = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const targets = indices.slice(0, 4);
    const bombs = indices.slice(4, 7);
    return {
      type: 'whack',
      title: '폭탄 피하기 탭!',
      prompt: '💣 폭탄은 피하고 🎯 타겟 4개만 빠르게 터치!',
      targets,
      bombs,
      timeLimitMs: 7500,
    };
  }

  function generateChallenge(preferredType) {
    const type = preferredType && TYPES.includes(preferredType) ? preferredType : drawNextType();
    let c;
    switch (type) {
      case 'trivia': c = generateTrivia(); break;
      case 'ox': c = generateOX(); break;
      case 'chosung': c = generateChosung(); break;
      case 'math': c = generateMath(); break;
      case 'compare': c = generateCompare(); break;
      case 'proverb': c = generateProverb(); break;
      case 'capital': c = generateCapital(); break;
      case 'stroop': c = generateStroop(); break;
      case 'sequence': c = generateSequence(); break;
      case 'emoji': c = generateEmoji(); break;
      case 'timing': c = generateTiming(); break;
      case 'memory': c = generateMemory(); break;
      case 'whack': c = generateWhack(); break;
      default: c = generateTrivia();
    }
    c.id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return c;
  }

  return { TYPES, generateChallenge };
});
