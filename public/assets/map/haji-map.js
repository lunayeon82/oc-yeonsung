// 하지네 주민 지도 정의 (전역 window.HajiMap). 값은 전부 docs/character-map/mock/Characters.dc.html에서 옮겼다.
// 이 파일이 기본값이다. 화면의 "지도 고치기"로 바꾼 값은 DB(oc_owner_maps)에 있고, 있으면 이 값을 덮어쓴다(owner-maps.js).
// 구역 키(c n e s w L W …)는 oc_characters.region이 가리키므로 바꾸지 말 것.
//
// 나중에 다른 오너도 지도를 가질 수 있게 window.OwnerMaps[오너 이름] = 지도 정의 꼴로 등록한다.
// character.html은 오너 이름으로 이 표를 찾아서, 있으면 "목록 | 지도" 스위치를 보여 준다.
(function () {
  const IMG = 'assets/map/';

  // 구역 표. color = 땅 색, flake = 흩날림 종류(flower-template.js의 flakes)
  const regions = {
    c: { label: '중앙 · 오윈', world: 'owin', color: '#F6B7C6', img: 'center.webp', flake: 'petal', flakeColor: '#F7B6C8' },
    n: { label: '북 · 버티', world: 'owin', color: '#C9BEEA', img: 'north.webp', flake: 'snow', flakeColor: '#FFFFFF' },
    e: { label: '동 · 블라이스', world: 'owin', color: '#F5A866', img: 'east.webp', flake: 'leaf', flakeColor: '#F0702E' },
    s: { label: '남 · 루세르', world: 'owin', color: '#9FD9C8', img: 'south.webp', flake: 'drop', flakeColor: '#6FB7F5' },
    w: { label: '서 · 다누', world: 'owin', color: '#CFE07A', img: 'west.webp', flake: 'petal', flakeColor: '#F4F08A', flakeSize: [9, 6] },
    L: { label: '린드홀', world: 'nimo', img: 'lindhol.webp', img2: 'bergent.webp' },
    W: { label: '웨스트런드', world: 'nimo', img: 'westlund.webp' },
    // 사는 캐릭터가 없는 니모의 나라들: 땅 그림과 작은 이름표만(핀 없음)
    N: { label: '누르비크', world: 'nimo', img: 'nurvik.webp', minor: true },
    C: { label: '센트리아', world: 'nimo', img: 'centria.webp', minor: true },
    K: { label: '코랄리스', world: 'nimo', img: 'coralis.webp', minor: true },
    T: { label: '카르디아', world: 'nimo', img: 'cardia.webp', minor: true },
    H: { label: '하프나르', world: 'nimo', img: 'hafnar.webp', minor: true },
    B: { label: '베르겐트', world: 'nimo', minor: true }, // 린드홀 땅 오른쪽 그림(img2)의 이름표. 따로 된 땅은 아니다
  };

  // ── 오윈: 공용 꽃잎 틀(flower-template.js) ──
  const owin = { ...window.MapTemplates.flower };

  // ── 니모: 대륙 다각형(좌표 기준 1672×941). 칸 비율은 시안대로 1672 / 1040 ──
  const BO = '#B9CC9A', OR = '#AEB8DF', TE = '#EBC79C', VE = '#DCE5EA';
  const nimo = {
    template: 'lands',
    size: [1672, 941],
    aspect: '1672 / 1040',
    lands: [
      ['N', BO, [[130, 290], [165, 250], [215, 200], [300, 200], [365, 150], [365, 90], [420, 70], [480, 85], [490, 130], [535, 180], [520, 250], [470, 300], [420, 320], [415, 355], [480, 390], [500, 460], [470, 480], [380, 490], [300, 520], [240, 490], [180, 440], [160, 370], [150, 320]]],
      [null, BO, [[213, 90], [250, 55], [295, 45], [305, 70], [270, 105], [225, 105]]],
      [null, BO, [[558, 405], [585, 395], [598, 425], [575, 442], [558, 430]]],
      ['L', BO, [[615, 180], [640, 110], [720, 50], [830, 20], [950, 25], [1080, 50], [1180, 80], [1220, 125], [1160, 160], [1080, 190], [1050, 255], [990, 295], [900, 300], [820, 340], [740, 365], [650, 345], [635, 280], [615, 230]]],
      ['W', OR, [[1340, 150], [1360, 180], [1330, 260], [1290, 350], [1240, 420], [1190, 455], [1150, 445], [1125, 400], [1120, 340], [1160, 300], [1230, 250], [1290, 190]]],
      ['C', OR, [[1370, 220], [1440, 170], [1520, 150], [1600, 185], [1650, 210], [1640, 300], [1615, 420], [1610, 530], [1570, 565], [1510, 520], [1440, 470], [1350, 450], [1330, 380], [1340, 300]]],
      [null, OR, [[1497, 600], [1545, 590], [1575, 625], [1555, 650], [1505, 650]]],
      ['K', OR, [[1445, 750], [1500, 700], [1580, 675], [1620, 690], [1600, 790], [1560, 850], [1500, 845], [1450, 800]]],
      ['T', TE, [[465, 770], [520, 740], [600, 660], [700, 610], [830, 575], [960, 590], [1040, 560], [1120, 545], [1200, 540], [1280, 570], [1370, 595], [1375, 650], [1330, 700], [1270, 750], [1265, 800], [1200, 850], [1160, 880], [1040, 845], [940, 800], [840, 810], [760, 790], [680, 820], [600, 870], [520, 890], [470, 860]]],
      [null, TE, [[735, 885], [790, 845], [860, 830], [920, 860], [925, 880], [860, 905], [780, 908]]],
      ['H', VE, [[120, 640], [200, 620], [270, 605], [360, 590], [370, 620], [330, 690], [290, 740], [250, 800], [200, 820], [150, 810], [105, 790], [110, 700]]],
      [null, VE, [[72, 595], [100, 578], [133, 575], [128, 598], [90, 608]]],
    ].map(([key, color, pts]) => ({ key, color, pts })),
    spots: [['L', 52.6, 20], ['W', 73, 36]],
    // 사는 사람이 없는 나라 이름표 자리(좁은 칸에서는 숨김). 이름은 위 regions에 있다.
    minorLabels: [['B', 67, 11], ['N', 19, 31], ['C', 87.5, 34], ['K', 88.5, 80], ['T', 54, 72], ['H', 13.5, 73]],
  };

  const HajiMap = {
    owner: '하지',
    ribbon: '하지네', // 지도 위 리본 글자
    img: (file) => (/^(https?|blob):/.test(file) ? file : IMG + file), // 화면에서 올린 그림은 주소가 통째로 온다
    regions,
    worlds: { owin, nimo },
    // 어떤 그룹이 어느 세계인지: 게임즈 = 니모, 나머지(응애 · 으른) = 오윈
    worldOf: (groupLabel) => (groupLabel === '게임즈' ? 'nimo' : 'owin'),
    // 편집 화면 "사는 구역" 고르기에 나오는 구역(사람이 살 수 있는 곳 = 핀 자리가 있는 곳)
    homeRegions: (world) => (world ? [world] : ['owin', 'nimo'])
      .flatMap((w) => { const def = w === 'owin' ? owin : nimo; return def.spots.map(([k]) => k); }),
  };

  window.HajiMap = HajiMap;
  window.OwnerMaps = Object.assign(window.OwnerMaps || {}, { [HajiMap.owner]: HajiMap });
})();
