const sharp = require('sharp');
const r2 = require('./r2');

// 캐릭터 그림(A컷 · 배경)의 줄인 판 만들기. 원본은 그대로 두고, 화면용·얼굴 칸용 webp를 따로 올린다.
// 업로드 라우트(routes/characters.js)와 기존 그림 채우기 스크립트(scripts/fill-portrait-sizes.js)가 같이 쓴다.
//
// 크기(HANDOVER 4.2의 제안값 그대로):
//   A컷 화면용   긴 변 1024, webp   images/portraits/{id}-view.webp
//   얼굴 칸용    256×256 가운데 자르기, webp   images/portraits/{id}-thumb.webp
//   배경 화면용  폭 1600, webp   images/covers/{id}-view.webp
// gif는 움직임이 사라지므로 줄인 판을 만들지 않는다(원본을 그대로 보여 준다).

const PORTRAIT_VIEW = 1024;
const THUMB = 256;
const COVER_VIEW = 1600;

const isGif = (contentTypeOrPath) => /gif$/i.test(contentTypeOrPath || '');

async function portraitSizes(id, buffer, contentType) {
  if (isGif(contentType)) return { viewPath: null, thumbPath: null };
  const viewPath = `images/portraits/${id}-view.webp`;
  const thumbPath = `images/portraits/${id}-thumb.webp`;
  const view = await sharp(buffer).rotate()
    .resize({ width: PORTRAIT_VIEW, height: PORTRAIT_VIEW, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 }).toBuffer();
  const thumb = await sharp(buffer).rotate()
    .resize(THUMB, THUMB, { fit: 'cover', position: 'centre' })
    .webp({ quality: 82 }).toBuffer();
  await r2.uploadObject(viewPath, view, 'image/webp');
  await r2.uploadObject(thumbPath, thumb, 'image/webp');
  return { viewPath, thumbPath };
}

async function coverSizes(id, buffer, contentType) {
  if (isGif(contentType)) return { viewPath: null };
  const viewPath = `images/covers/${id}-view.webp`;
  const view = await sharp(buffer).rotate()
    .resize({ width: COVER_VIEW, withoutEnlargement: true })
    .webp({ quality: 82 }).toBuffer();
  await r2.uploadObject(viewPath, view, 'image/webp');
  return { viewPath };
}

module.exports = { portraitSizes, coverSizes, isGif };
