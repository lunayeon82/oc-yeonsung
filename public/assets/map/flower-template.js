// 지도 틀(전역 window.MapTemplates). 오너가 달라도 모양이 같은 지도를 여기 둔다.
//
// 꽃잎 틀(flower): 가운데 원(돌바닥 · 성벽 · 중앙) + 동서남북 꽃잎 4장, 구역은 늘 c n e s w 다섯 개.
// 모양 · 자리는 고정이고, 이름 · 색 · 그림 · 흩날림만 지도마다 다르다. 하지의 오윈이 이 틀을 쓴다(haji-map.js).
// 세계 하나의 그리는 방식은 template 값이 정한다: 'flower' = 이 틀, 'lands' = 대륙 다각형(니모처럼 코드 파일에 좌표를 둔 지도).
(function () {
  const CX = 537, CY = 463;
  const petal = [[-197, -333], [-147, -378], [-107, -413], [-37, -423], [23, -418], [83, -403], [138, -388], [173, -353], [218, -313], [225, -268], [203, -238], [173, -208], [148, -173], [110, -150], [-110, -150], [-147, -193], [-187, -228], [-212, -273], [-209, -308]];
  const turn = {
    n: (q) => [CX + q[0], CY + q[1]],
    s: (q) => [CX - q[0], CY - q[1]],
    w: (q) => [CX + q[1] * 1.15, CY + q[0]],
    e: (q) => [CX - q[1] * 1.15, CY - q[0]],
  };
  const flower = {
    template: 'flower',
    size: [1080, 936],
    aspect: '1080 / 936',
    petals: ['n', 'e', 's', 'w'].map((key) => ({ key, pts: petal.map(turn[key]) })),
    circles: { center: [49.72, 49.47], paving: 292, wall: 196, middle: 126 },
    // 이름표·핀 위치(지도 칸 기준 %)
    spots: [['n', 50, 18], ['w', 19.5, 49.5], ['c', 49.7, 49.5], ['e', 80.5, 49.5], ['s', 50, 81.5]],
    minorLabels: [],
  };

  // 새 꽃잎 지도의 기본값
  const flowerRegions = {
    c: { label: '중앙', color: '#F6B7C6' },
    n: { label: '북', color: '#C9BEEA' },
    e: { label: '동', color: '#F5A866' },
    s: { label: '남', color: '#9FD9C8' },
    w: { label: '서', color: '#CFE07A' },
  };

  // 흩날림 종류: 조각 크기 [너비, 높이]와 기본 색. 종류 이름은 server/src/routes/maps.js의 FLAKES와 같아야 한다.
  const flakes = {
    none: { label: '없음' },
    petal: { label: '꽃잎', size: [10, 7], color: '#F7B6C8' },
    snow: { label: '눈', size: [7, 7], color: '#FFFFFF' },
    leaf: { label: '낙엽', size: [11, 8], color: '#F0702E' },
    drop: { label: '물방울', size: [6, 8], color: '#6FB7F5' },
  };

  // 구역의 흩날림을 [색, 너비, 높이]로. 없으면 null. flakeSize는 코드 파일이 조각 크기를 따로 정한 구역(하지의 서쪽)용.
  function flakeOf(region) {
    const kind = flakes[region?.flake];
    if (!kind || !kind.size) return null;
    return [region.flakeColor || kind.color, ...(region.flakeSize || kind.size)];
  }

  window.MapTemplates = { flower, flowerRegions, flakes, flakeOf };
})();
