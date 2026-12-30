import type {
  AnimateAnimationJson,
  AnimateSpritemapJson,
  CharacterXmlData,
  RuntimeCharacterAsset,
} from '../types/codenameXml';
import { parseCharacterXml, parseSparrowXml } from '../engine/codenameXmlParser';
import { serializeCharacterXml } from '../engine/codenameXmlSerializer';
import { assetUrl } from '../utils/assetUrl';

export const DEFAULT_TEST_OPPONENT_ID = 'test-dad';
export const DEFAULT_TEST_PLAYER_ID = 'test-bf';
export const DEFAULT_TEST_GF_ID = 'test-gf';

const ASSET_PATHS = {
  bfCharXml: assetUrl('assets/aistudio/bf_cefe3f6a.xml'),
  bfXml: assetUrl('assets/aistudio/bf_65da1e13.xml'),
  bfPng: assetUrl('assets/aistudio/bf_ccea01d5.png'),
  bfDeadXml: assetUrl('assets/aistudio/bf-dead_c2f1697d.xml'),
  bfDeadPng: assetUrl('assets/aistudio/bf-dead_7cc39e3b.png'),
  dadCharXml: assetUrl('assets/aistudio/dad_ad0c8e58.xml'),
  dadXml: assetUrl('assets/aistudio/dad_f0d69a3e.xml'),
  dadPng: assetUrl('assets/aistudio/dad_11b0041c.png'),
  gfCharXml: assetUrl('assets/aistudio/gf_7d6c16be.xml'),
  gfAnimationJson: assetUrl('assets/aistudio/Animation_c6d7515e.json'),
  gfSpritemapJson: assetUrl('assets/aistudio/spritemap1_82009981.json'),
  gfSpritemapPng: assetUrl('assets/aistudio/spritemap1_80858572.png'),
};

const BOYFRIEND_DEAD_DATA: CharacterXmlData = {
  name: 'bf-dead',
  sprite: 'bf-dead',
  isPlayer: true,
  isGF: false,
  flipX: true,
  x: 0,
  y: 0,
  camX: 0,
  camY: -20,
  scale: 1,
  antialiasing: true,
  holdTime: 4,
  icon: 'bf',
  color: '#31B0D1',
  skewX: 0,
  skewY: 0,
  anims: [
    { name: 'firstDeath', anim: 'BF dies', x: 37, y: 11, fps: 24, loop: false, type: 'none', forced: true },
    { name: 'deathLoop', anim: 'BF Dead Loop', x: 37, y: 5, fps: 24, loop: true, type: 'loop', forced: true },
    { name: 'deathConfirm', anim: 'BF Dead confirm', x: 37, y: 69, fps: 24, loop: false, type: 'none', forced: true },
  ],
  warnings: [],
};

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = url;
  });
}

async function fetchTextNoBom(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (${res.status})`);
  }
  return (await res.text()).replace(/^\uFEFF/, '');
}

let cachedPromise: Promise<RuntimeCharacterAsset[]> | null = null;

async function loadSparrowBuiltin(
  id: string,
  displayName: string,
  charXmlUrl: string | null,
  fallbackData: CharacterXmlData | null,
  xmlUrl: string,
  pngUrl: string,
): Promise<RuntimeCharacterAsset | null> {
  try {
    const [charXmlText, atlasXmlText, imageEl] = await Promise.all([
      charXmlUrl ? fetchTextNoBom(charXmlUrl) : Promise.resolve(null),
      fetchTextNoBom(xmlUrl),
      loadImage(pngUrl),
    ]);
    const data = charXmlText
      ? parseCharacterXml(charXmlText, displayName.toLowerCase())
      : fallbackData!;
    const atlasData = parseSparrowXml(atlasXmlText);
    return {
      id,
      name: displayName,
      data,
      atlasKind: 'sparrow',
      atlasData,
      imageUrl: pngUrl,
      imageEl,
      hasAtlas: imageEl.naturalWidth > 0,
      isBuiltin: true,
      xmlText: charXmlText || serializeCharacterXml(data),
      atlasXmlText,
    };
  } catch {
    return null;
  }
}

async function loadGfAnimateBuiltin(): Promise<RuntimeCharacterAsset | null> {
  try {
    const [charXmlText, animText, spritemapText, imageEl] = await Promise.all([
      fetchTextNoBom(ASSET_PATHS.gfCharXml),
      fetchTextNoBom(ASSET_PATHS.gfAnimationJson),
      fetchTextNoBom(ASSET_PATHS.gfSpritemapJson),
      loadImage(ASSET_PATHS.gfSpritemapPng),
    ]);
    const data = parseCharacterXml(charXmlText, 'gf');
    data.isGF = true;
    const animation = JSON.parse(animText) as AnimateAnimationJson;
    const spritemap = JSON.parse(spritemapText) as AnimateSpritemapJson;
    return {
      id: DEFAULT_TEST_GF_ID,
      name: 'Girlfriend',
      data,
      atlasKind: 'animate',
      animateData: { animation, spritemap },
      imageUrl: ASSET_PATHS.gfSpritemapPng,
      imageEl,
      hasAtlas: imageEl.naturalWidth > 0,
      isBuiltin: true,
      xmlText: charXmlText,
    };
  } catch {
    return null;
  }
}

/**
 * Loads the 4 built-in test characters directly from `/assets/aistudio/`
 * using their exact attached Codename Engine character XML definitions
 * (`dad_ad0c8e58.xml`, `bf_cefe3f6a.xml`, `gf_7d6c16be.xml`).
 */
export function loadBuiltinTestCharacters(): Promise<RuntimeCharacterAsset[]> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      loadSparrowBuiltin(
        DEFAULT_TEST_OPPONENT_ID,
        'Daddy Dearest',
        ASSET_PATHS.dadCharXml,
        null,
        ASSET_PATHS.dadXml,
        ASSET_PATHS.dadPng,
      ),
      loadSparrowBuiltin(
        DEFAULT_TEST_PLAYER_ID,
        'Boyfriend',
        ASSET_PATHS.bfCharXml,
        null,
        ASSET_PATHS.bfXml,
        ASSET_PATHS.bfPng,
      ),
      loadGfAnimateBuiltin(),
      loadSparrowBuiltin(
        'test-bf-dead',
        'Boyfriend (Dead)',
        null,
        BOYFRIEND_DEAD_DATA,
        ASSET_PATHS.bfDeadXml,
        ASSET_PATHS.bfDeadPng,
      ),
    ]).then((items) => {
      const result: RuntimeCharacterAsset[] = [];
      for (const item of items) {
        if (item) result.push(item);
      }
      return result;
    });
  }
  return cachedPromise;
}
