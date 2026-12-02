(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DaeguMap = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // 29 real Daegu neighborhoods (동/읍/면) positioned by actual latitude/longitude (Voronoi tessellation)
  const REGIONS = [
  {
    "id": "gunwi",
    "name": "군위읍",
    "gu": "군위군",
    "desc": "2023년 대구 편입 최북단",
    "points": "213,25 369,27 402,46 330,160 326,163 184,115",
    "cx": 290,
    "cy": 83,
    "border": true,
    "defaultSpecial": "mystery",
    "neighbors": [
      "palgong",
      "chilgok",
      "bullo"
    ]
  },
  {
    "id": "palgong",
    "name": "팔공·공산",
    "gu": "동구",
    "desc": "팔공산 케이블카 · 동화사",
    "points": "402,46 509,109 555,196 557,203 479,244 330,160",
    "cx": 445,
    "cy": 151,
    "border": true,
    "defaultSpecial": "bomb",
    "neighbors": [
      "gunwi",
      "bullo",
      "ansim"
    ]
  },
  {
    "id": "chilgok",
    "name": "태전·칠곡",
    "gu": "북구",
    "desc": "3호선 모노레일 북부 거점",
    "points": "119,218 161,184 184,115 326,163 317,200 295,232 233,269 202,270 137,246",
    "cx": 224,
    "cy": 198,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "gunwi",
      "bullo",
      "dasa",
      "chimsan",
      "sangyeok",
      "bisan",
      "pyeongni"
    ]
  },
  {
    "id": "bullo",
    "name": "불로·봉무",
    "gu": "동구",
    "desc": "이시아폴리스 · 봉무공원",
    "points": "382,290 370,284 317,200 326,163 330,160 479,244 477,247",
    "cx": 385,
    "cy": 229,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "gunwi",
      "palgong",
      "chilgok",
      "sangyeok",
      "sincheon",
      "hyomok",
      "ansim"
    ]
  },
  {
    "id": "dasa",
    "name": "다사읍",
    "gu": "달성군",
    "desc": "강정보 디아크 · 대실역",
    "points": "35,406 31,375 41,283 119,218 137,246 132,293 60,397",
    "cx": 80,
    "cy": 309,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "chilgok",
      "pyeongni",
      "seongseo",
      "hwawon"
    ]
  },
  {
    "id": "chimsan",
    "name": "침산동",
    "gu": "북구",
    "desc": "오페라하우스 · 삼성창조캠",
    "points": "233,269 295,232 308,302 267,326",
    "cx": 275,
    "cy": 280,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "chilgok",
      "sangyeok",
      "bisan",
      "dongseongro"
    ]
  },
  {
    "id": "sangyeok",
    "name": "산격·복현",
    "gu": "북구",
    "desc": "경북대 북문 · 엑스코",
    "points": "308,302 295,232 317,200 370,284 326,316",
    "cx": 327,
    "cy": 264,
    "border": false,
    "defaultSpecial": "mystery",
    "neighbors": [
      "chilgok",
      "bullo",
      "chimsan",
      "dongseongro",
      "sincheon"
    ]
  },
  {
    "id": "bisan",
    "name": "비산동",
    "gu": "서구",
    "desc": "서구청 · 염색공단 인근",
    "points": "215,339 202,270 233,269 267,326 266,334 222,346",
    "cx": 231,
    "cy": 308,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "chilgok",
      "chimsan",
      "pyeongni",
      "dongseongro",
      "gamsam",
      "duryu"
    ]
  },
  {
    "id": "pyeongni",
    "name": "평리동",
    "gu": "서구",
    "desc": "서대구역 · 서구 중심",
    "points": "132,293 137,246 202,270 215,339 164,353",
    "cx": 172,
    "cy": 301,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "chilgok",
      "dasa",
      "bisan",
      "seongseo",
      "gamsam"
    ]
  },
  {
    "id": "dongseongro",
    "name": "동성로",
    "gu": "중구",
    "desc": "반월당 · 대구의 심장",
    "points": "278,357 266,334 267,326 308,302 326,316 326,319 290,363",
    "cx": 294,
    "cy": 331,
    "border": false,
    "defaultSpecial": "gold",
    "neighbors": [
      "chimsan",
      "sangyeok",
      "bisan",
      "sincheon",
      "duryu",
      "samdeok",
      "daemyeong"
    ]
  },
  {
    "id": "sincheon",
    "name": "신천·동대구",
    "gu": "동구",
    "desc": "동대구역 KTX · 신세계",
    "points": "326,319 326,316 370,284 382,290 387,329 343,338",
    "cx": 360,
    "cy": 314,
    "border": false,
    "defaultSpecial": "gold",
    "neighbors": [
      "bullo",
      "sangyeok",
      "dongseongro",
      "hyomok",
      "samdeok",
      "beomeo"
    ]
  },
  {
    "id": "hyomok",
    "name": "효목동",
    "gu": "동구",
    "desc": "망우당공원 · 아양교",
    "points": "387,329 382,290 477,247 468,324 391,334",
    "cx": 432,
    "cy": 297,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "bullo",
      "sincheon",
      "ansim",
      "beomeo",
      "manchon"
    ]
  },
  {
    "id": "ansim",
    "name": "안심·혁신",
    "gu": "동구",
    "desc": "동부 관문 · 대구혁신도시",
    "points": "557,203 576,305 563,375 471,339 468,324 477,247 479,244",
    "cx": 525,
    "cy": 292,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "palgong",
      "bullo",
      "hyomok",
      "manchon",
      "siji"
    ]
  },
  {
    "id": "seongseo",
    "name": "성서·이곡",
    "gu": "달서구",
    "desc": "계명대 성서캠 · 성서산단",
    "points": "60,397 132,293 164,353 164,374 115,405",
    "cx": 120,
    "cy": 361,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "dasa",
      "pyeongni",
      "gamsam",
      "wolseong",
      "hwawon"
    ]
  },
  {
    "id": "gamsam",
    "name": "감삼·죽전",
    "gu": "달서구",
    "desc": "죽전네거리 · 달서구 북부",
    "points": "164,374 164,353 215,339 222,346 222,389 195,396",
    "cx": 196,
    "cy": 367,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "bisan",
      "pyeongni",
      "seongseo",
      "duryu",
      "wolseong",
      "sangin"
    ]
  },
  {
    "id": "duryu",
    "name": "두류동",
    "gu": "달서구",
    "desc": "83타워 이월드 · 두류야당",
    "points": "222,389 222,346 266,334 278,357 231,394",
    "cx": 245,
    "cy": 361,
    "border": false,
    "defaultSpecial": "bomb",
    "neighbors": [
      "bisan",
      "dongseongro",
      "gamsam",
      "daemyeong",
      "sangin"
    ]
  },
  {
    "id": "samdeok",
    "name": "삼덕·대봉",
    "gu": "중구",
    "desc": "김광석길 · 삼덕동 카페거리",
    "points": "290,363 326,319 343,338 340,369 291,364",
    "cx": 322,
    "cy": 349,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "dongseongro",
      "sincheon",
      "beomeo",
      "daemyeong",
      "bongdeok"
    ]
  },
  {
    "id": "beomeo",
    "name": "범어동",
    "gu": "수성구",
    "desc": "범어네거리 · 수성구청",
    "points": "340,369 343,338 387,329 391,334 392,379 341,371",
    "cx": 368,
    "cy": 355,
    "border": false,
    "defaultSpecial": "gold",
    "neighbors": [
      "sincheon",
      "hyomok",
      "samdeok",
      "manchon",
      "bongdeok",
      "hwanggeum"
    ]
  },
  {
    "id": "manchon",
    "name": "만촌동",
    "gu": "수성구",
    "desc": "만촌네거리 · 인터불고",
    "points": "392,379 391,334 468,324 471,339 447,396 394,381",
    "cx": 429,
    "cy": 357,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "hyomok",
      "ansim",
      "beomeo",
      "siji",
      "hwanggeum",
      "jisan"
    ]
  },
  {
    "id": "siji",
    "name": "시지·신매",
    "gu": "수성구",
    "desc": "라이온즈파크 · 신매광장",
    "points": "563,375 555,415 477,481 447,396 471,339",
    "cx": 500,
    "cy": 403,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "ansim",
      "manchon",
      "jisan"
    ]
  },
  {
    "id": "daemyeong",
    "name": "대명동",
    "gu": "남구",
    "desc": "앞산 전망대 · 안지랑 곱창",
    "points": "231,394 278,357 290,363 291,364 294,448 279,461",
    "cx": 270,
    "cy": 406,
    "border": false,
    "defaultSpecial": "mystery",
    "neighbors": [
      "dongseongro",
      "duryu",
      "samdeok",
      "bongdeok",
      "sangin",
      "gachang"
    ]
  },
  {
    "id": "bongdeok",
    "name": "봉덕동",
    "gu": "남구",
    "desc": "영남대병원 · 신천변",
    "points": "294,448 291,364 340,369 341,371 325,435",
    "cx": 312,
    "cy": 401,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "samdeok",
      "beomeo",
      "daemyeong",
      "hwanggeum",
      "gachang"
    ]
  },
  {
    "id": "hwanggeum",
    "name": "황금·수성못",
    "gu": "수성구",
    "desc": "수성못 오리배 · 들안길",
    "points": "325,435 341,371 392,379 394,381 361,438",
    "cx": 356,
    "cy": 404,
    "border": false,
    "defaultSpecial": "gold",
    "neighbors": [
      "beomeo",
      "manchon",
      "bongdeok",
      "jisan",
      "gachang"
    ]
  },
  {
    "id": "jisan",
    "name": "지산·범물",
    "gu": "수성구",
    "desc": "3호선 종점 · 용지역",
    "points": "477,481 447,506 361,438 394,381 447,396",
    "cx": 422,
    "cy": 440,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "manchon",
      "siji",
      "hwanggeum",
      "gachang"
    ]
  },
  {
    "id": "wolseong",
    "name": "월성·진천",
    "gu": "달서구",
    "desc": "월배지구 · 달서구 남서부",
    "points": "115,405 164,374 195,396 173,465",
    "cx": 160,
    "cy": 414,
    "border": false,
    "defaultSpecial": null,
    "neighbors": [
      "seongseo",
      "gamsam",
      "sangin",
      "hwawon"
    ]
  },
  {
    "id": "sangin",
    "name": "상인동",
    "gu": "달서구",
    "desc": "월광수변공원 · 상인역",
    "points": "241,560 228,563 189,521 173,465 195,396 222,389 231,394 279,461",
    "cx": 223,
    "cy": 472,
    "border": true,
    "defaultSpecial": "bomb",
    "neighbors": [
      "gamsam",
      "duryu",
      "daemyeong",
      "wolseong",
      "hwawon",
      "gachang",
      "hyeonpung"
    ]
  },
  {
    "id": "hwawon",
    "name": "화원읍",
    "gu": "달성군",
    "desc": "사문진 나루터 · 낙동강",
    "points": "44,476 45,467 35,406 60,397 115,405 173,465 189,521",
    "cx": 106,
    "cy": 455,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "dasa",
      "seongseo",
      "wolseong",
      "sangin",
      "hyeonpung"
    ]
  },
  {
    "id": "gachang",
    "name": "가창면",
    "gu": "달성군",
    "desc": "가창 찐빵거리 · 청도 방면",
    "points": "447,506 444,509 326,543 241,560 279,461 294,448 325,435 361,438",
    "cx": 334,
    "cy": 497,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "daemyeong",
      "bongdeok",
      "hwanggeum",
      "jisan",
      "sangin"
    ]
  },
  {
    "id": "hyeonpung",
    "name": "현풍·유가",
    "gu": "달성군",
    "desc": "테크노폴리스 · DGIST · 비슬산",
    "points": "228,563 170,575 34,571 44,476 189,521",
    "cx": 114,
    "cy": 536,
    "border": true,
    "defaultSpecial": null,
    "neighbors": [
      "sangin",
      "hwawon"
    ]
  }
];

  const REGION_MAP = {};
  REGIONS.forEach((r, idx) => {
    r.index = idx;
    REGION_MAP[r.id] = r;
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
