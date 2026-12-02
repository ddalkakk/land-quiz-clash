(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DaeguMap = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // 24 authentic interlocking regions of Daegu Metropolitan City (viewBox 0 0 600 600)
  // Carefully arranged to reflect real Daegu geography (North: Gunwi/Chilgok/Palgongsan,
  // Center: Dongseong-ro/KNU/Dongdaegu, West: Dasa/Seongseo/Hwawon, South: Apsan/Suseongmot/Hyeonpung/Gachang)
  const REGIONS = [
    {
      id: 'gunwi', name: '군위군', gu: '군위군', desc: '2023년 대구 편입 · 최북단',
      points: '220,18 355,14 415,62 365,108 250,104 195,62',
      cx: 305, cy: 60, border: true, defaultSpecial: 'mystery',
      neighbors: ['chilgok', 'palgong']
    },
    {
      id: 'chilgok', name: '칠곡', gu: '북구', desc: '3호선 모노레일 북부 거점',
      points: '150,108 250,104 285,152 248,205 162,202 128,154',
      cx: 205, cy: 156, border: true, defaultSpecial: null,
      neighbors: ['gunwi', 'palgong', 'chimsan', 'knu', 'dasa']
    },
    {
      id: 'palgong', name: '팔공산', gu: '동구', desc: '대구 대표 명산 · 케이블카',
      points: '250,104 365,108 452,102 486,162 418,206 318,196 285,152',
      cx: 374, cy: 154, border: true, defaultSpecial: 'bomb',
      neighbors: ['gunwi', 'chilgok', 'knu', 'isia', 'ansim']
    },
    {
      id: 'isia', name: '이시아', gu: '동구', desc: '봉무동 · 팔공산 아래 신도시',
      points: '318,196 418,206 434,264 356,274 316,244',
      cx: 368, cy: 238, border: false, defaultSpecial: null,
      neighbors: ['palgong', 'knu', 'dongdaegu', 'ansim']
    },
    {
      id: 'dasa', name: '다사·세천', gu: '달성군', desc: '금호강 서쪽 · 강정보 디아크',
      points: '52,188 128,154 162,202 152,272 82,282 38,240',
      cx: 104, cy: 226, border: true, defaultSpecial: null,
      neighbors: ['chilgok', 'chimsan', 'seodaegu', 'seongseo']
    },
    {
      id: 'chimsan', name: '침산·노원', gu: '북구', desc: '오페라하우스 · 창조경제단지',
      points: '162,202 248,205 246,266 184,274 152,272',
      cx: 202, cy: 240, border: false, defaultSpecial: null,
      neighbors: ['chilgok', 'dasa', 'seodaegu', 'knu', 'seomun', 'dongseongro']
    },
    {
      id: 'knu', name: '경북대', gu: '북구', desc: '산격동 · 복현오거리 캠퍼스',
      points: '248,205 285,152 318,196 316,244 294,274 246,266',
      cx: 284, cy: 226, border: false, defaultSpecial: 'mystery',
      neighbors: ['chilgok', 'palgong', 'isia', 'chimsan', 'dongseongro', 'sinam', 'dongdaegu']
    },
    {
      id: 'seodaegu', name: '서대구', gu: '서구', desc: '서대구역 · 염색산단',
      points: '152,272 184,274 214,322 158,342 122,310',
      cx: 166, cy: 306, border: false, defaultSpecial: null,
      neighbors: ['dasa', 'chimsan', 'seongseo', 'duryu', 'seomun']
    },
    {
      id: 'seomun', name: '서문시장', gu: '중구', desc: '대구 최대 전통시장 · 야시장',
      points: '184,274 246,266 254,322 214,322',
      cx: 224, cy: 298, border: false, defaultSpecial: 'bomb',
      neighbors: ['chimsan', 'seodaegu', 'duryu', 'dongseongro', 'apsan']
    },
    {
      id: 'dongseongro', name: '동성로', gu: '중구', desc: '대구의 심장 · 반월당',
      points: '246,266 294,274 308,324 254,322',
      cx: 276, cy: 297, border: false, defaultSpecial: 'gold',
      neighbors: ['chimsan', 'knu', 'seomun', 'sinam', 'beomeo', 'bongdeok', 'apsan']
    },
    {
      id: 'sinam', name: '신암·대구역', gu: '동구', desc: '평화시장 닭똥집 골목',
      points: '294,274 316,244 356,274 346,322 308,324',
      cx: 325, cy: 288, border: false, defaultSpecial: null,
      neighbors: ['knu', 'isia', 'dongseongro', 'dongdaegu', 'beomeo']
    },
    {
      id: 'dongdaegu', name: '동대구역', gu: '동구', desc: 'KTX 관문 · 신세계백화점',
      points: '356,274 434,264 446,326 392,334 346,322',
      cx: 394, cy: 300, border: false, defaultSpecial: 'gold',
      neighbors: ['isia', 'ansim', 'sinam', 'beomeo', 'siji']
    },
    {
      id: 'ansim', name: '안심·혁신', gu: '동구', desc: '동부 관문 · 혁신도시',
      points: '418,206 486,162 558,214 554,296 446,326 434,264',
      cx: 492, cy: 248, border: true, defaultSpecial: null,
      neighbors: ['palgong', 'isia', 'dongdaegu', 'siji']
    },
    {
      id: 'seongseo', name: '성서·계명대', gu: '달서구', desc: '서부 거점 · 계명대 성서캠',
      points: '38,240 82,282 152,272 122,310 158,342 126,392 52,374 28,312',
      cx: 92, cy: 332, border: true, defaultSpecial: null,
      neighbors: ['dasa', 'seodaegu', 'duryu', 'sangin', 'hwawon']
    },
    {
      id: 'duryu', name: '두류·이월드', gu: '달서구', desc: '83타워 · 두류공원 야당',
      points: '158,342 214,322 238,374 186,396 126,392',
      cx: 184, cy: 366, border: false, defaultSpecial: 'bomb',
      neighbors: ['seodaegu', 'seomun', 'seongseo', 'sangin', 'apsan']
    },
    {
      id: 'apsan', name: '앞산·대명', gu: '남구', desc: '앞산 전망대 · 안지랑 곱창',
      points: '214,322 254,322 284,384 238,374',
      cx: 248, cy: 353, border: false, defaultSpecial: 'mystery',
      neighbors: ['seomun', 'dongseongro', 'duryu', 'sangin', 'bongdeok', 'suseongmot']
    },
    {
      id: 'bongdeok', name: '봉덕·영대병', gu: '남구', desc: '신천변 · 남구 중심',
      points: '254,322 308,324 328,382 284,384',
      cx: 294, cy: 355, border: false, defaultSpecial: null,
      neighbors: ['dongseongro', 'apsan', 'beomeo', 'suseongmot']
    },
    {
      id: 'beomeo', name: '범어·만촌', gu: '수성구', desc: '수성구청 · 범어네거리',
      points: '308,324 346,322 392,334 406,396 328,382',
      cx: 358, cy: 358, border: false, defaultSpecial: 'gold',
      neighbors: ['dongseongro', 'sinam', 'dongdaegu', 'bongdeok', 'suseongmot', 'siji']
    },
    {
      id: 'siji', name: '시지·고산', gu: '수성구', desc: '라이온즈파크 · 수성알파시티',
      points: '392,334 446,326 554,296 544,394 468,426 406,396',
      cx: 472, cy: 368, border: true, defaultSpecial: null,
      neighbors: ['dongdaegu', 'ansim', 'beomeo', 'suseongmot', 'gachang']
    },
    {
      id: 'sangin', name: '상인·월배', gu: '달서구', desc: '월광수변공원 · 대단지 주거',
      points: '126,392 186,396 238,374 268,448 168,458 118,434',
      cx: 186, cy: 422, border: false, defaultSpecial: null,
      neighbors: ['seongseo', 'duryu', 'apsan', 'hwawon', 'hyeonpung', 'gachang']
    },
    {
      id: 'suseongmot', name: '수성못', gu: '수성구', desc: '오리배 · 들안길 핫플레이스',
      points: '284,384 328,382 406,396 388,464 294,458',
      cx: 342, cy: 422, border: false, defaultSpecial: 'gold',
      neighbors: ['apsan', 'bongdeok', 'beomeo', 'siji', 'gachang']
    },
    {
      id: 'hwawon', name: '화원', gu: '달성군', desc: '사문진 나루터 · 낙동강변',
      points: '52,374 126,392 118,434 168,458 112,504 42,462',
      cx: 96, cy: 444, border: true, defaultSpecial: null,
      neighbors: ['seongseo', 'sangin', 'hyeonpung']
    },
    {
      id: 'hyeonpung', name: '현풍·테크노', gu: '달성군', desc: 'DGIST · 비슬산 남부 거점',
      points: '112,504 168,458 268,448 286,542 186,574 96,554',
      cx: 188, cy: 516, border: true, defaultSpecial: null,
      neighbors: ['hwawon', 'sangin', 'gachang']
    },
    {
      id: 'gachang', name: '가창', gu: '달성군', desc: '찐빵거리 · 청도 방면 계곡',
      points: '268,448 294,458 388,464 468,426 488,504 398,566 286,542',
      cx: 378, cy: 504, border: true, defaultSpecial: null,
      neighbors: ['sangin', 'suseongmot', 'siji', 'hyeonpung']
    },
  ];

  const REGION_MAP = {};
  REGIONS.forEach((r, idx) => {
    r.index = idx;
    REGION_MAP[r.id] = r;
  });

  // Ensure neighbor symmetry
  REGIONS.forEach((r) => {
    r.neighbors.forEach((nId) => {
      const nb = REGION_MAP[nId];
      if (nb && !nb.neighbors.includes(r.id)) nb.neighbors.push(r.id);
    });
  });

  function getStartRegionIds(playerCount) {
    if (playerCount === 2) return ['seongseo', 'ansim'];
    if (playerCount === 3) return ['seongseo', 'ansim', 'chilgok'];
    return ['seongseo', 'ansim', 'chilgok', 'hyeonpung'];
  }

  function createInitialState(playerCount) {
    const starts = getStartRegionIds(playerCount);
    const regions = {};
    REGIONS.forEach((r) => {
      const startIdx = starts.indexOf(r.id);
      regions[r.id] = {
        id: r.id,
        owner: startIdx,
        base: startIdx !== -1,
        special: startIdx !== -1 ? null : r.defaultSpecial,
      };
    });
    return regions;
  }

  function isValidMove(regionState, playerIndex, regionId) {
    const cell = regionState[regionId];
    const meta = REGION_MAP[regionId];
    if (!cell || !meta) return false;
    if (cell.owner === playerIndex) return false;
    if (cell.base && cell.owner !== -1) return false;
    return meta.neighbors.some((nId) => regionState[nId] && regionState[nId].owner === playerIndex);
  }

  function getValidMoves(regionState, playerIndex) {
    return REGIONS.map((r) => r.id).filter((id) => isValidMove(regionState, playerIndex, id));
  }

  function applyEncirclement(regionState, playerIndex) {
    const visited = new Set();
    const flipped = [];

    for (const r of REGIONS) {
      if (visited.has(r.id) || regionState[r.id].owner === playerIndex) continue;
      const queue = [r.id];
      const component = [];
      let touchesBorderOrBase = false;
      visited.add(r.id);

      while (queue.length > 0) {
        const curId = queue.shift();
        const curMeta = REGION_MAP[curId];
        const curCell = regionState[curId];
        component.push(curId);
        if (curMeta.border) touchesBorderOrBase = true;
        if (curCell.base && curCell.owner !== -1) touchesBorderOrBase = true;

        for (const nId of curMeta.neighbors) {
          if (!visited.has(nId) && regionState[nId].owner !== playerIndex) {
            visited.add(nId);
            queue.push(nId);
          }
        }
      }

      if (!touchesBorderOrBase && component.length > 0) {
        for (const fId of component) {
          regionState[fId].owner = playerIndex;
          regionState[fId].special = null;
          flipped.push(fId);
        }
      }
    }
    return flipped;
  }

  function claimRandomAdjacent(regionState, playerIndex, count) {
    const gained = [];
    for (let k = 0; k < count; k++) {
      const valid = getValidMoves(regionState, playerIndex);
      if (!valid.length) break;
      const empties = valid.filter((id) => regionState[id].owner === -1);
      const pool = empties.length ? empties : valid;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      regionState[picked].owner = playerIndex;
      regionState[picked].special = null;
      gained.push(picked);
    }
    return gained;
  }

  function countTerritories(regionState, playerCount) {
    const counts = Array(playerCount).fill(0);
    for (const r of REGIONS) {
      const o = regionState[r.id].owner;
      if (o >= 0 && o < playerCount) counts[o]++;
    }
    return counts;
  }

  return {
    REGIONS,
    REGION_MAP,
    TOTAL: REGIONS.length,
    getStartRegionIds,
    createInitialState,
    isValidMove,
    getValidMoves,
    applyEncirclement,
    claimRandomAdjacent,
    countTerritories,
  };
});
