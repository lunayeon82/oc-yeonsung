// 지도 설정 합치기(전역 window.MapSettings). 코드 파일의 지도(haji-map.js)가 기본값이고, 화면에서 고친 값
// (DB oc_owner_maps, GET /api/maps의 한 줄)이 있으면 덮어쓴다. 코드 파일이 없는 오너는 DB의 줄이 곧 꽃잎 틀 지도다.
// 결과는 window.OwnerMaps[오너]에 들어가서, 쓰는 쪽은 어느 쪽 지도인지 몰라도 된다.
(function () {
  const T = window.MapTemplates;
  const code = { ...(window.OwnerMaps || {}) };

  function flowerMap(owner) {
    const regions = {};
    for (const [key, r] of Object.entries(T.flowerRegions)) regions[key] = { ...r, world: 'main', img: null, flake: 'none' };
    return {
      owner,
      ribbon: `${owner}네`,
      img: (url) => url,
      regions,
      worlds: { main: { ...T.flower } },
      worldOf: () => 'main',
      homeRegions: () => T.flower.spots.map(([k]) => k),
    };
  }

  // 고친 값이 하나도 없을 때의 지도
  const base = (owner) => code[owner] || flowerMap(owner);

  function resolve(owner, row) {
    const def = base(owner);
    const regions = {};
    for (const [key, r] of Object.entries(def.regions)) {
      const own = row.regions[key] || {};
      const out = { ...r, ...own };
      // 흩날림 종류를 바꿨으면 기본값의 색 · 조각 크기는 따라오지 않는다
      if (out.flake !== r.flake) { delete out.flakeSize; out.flakeColor = own.flakeColor; }
      regions[key] = out;
    }
    return { ...def, ribbon: row.ribbon || def.ribbon, regions };
  }

  window.MapSettings = {
    base,
    resolve,
    hasCode: (owner) => Object.hasOwn(code, owner),
    // rows: { 오너 이름: 설정 줄 }
    apply(rows) {
      window.OwnerMaps = { ...code };
      for (const [owner, row] of Object.entries(rows)) window.OwnerMaps[owner] = resolve(owner, row);
    },
  };
})();
