import type {
  CharacterAnimDef,
  CharacterXmlData,
  SparrowAtlas,
  SparrowFrame,
  StageElement,
  StageElementAnim,
  StageElementType,
  StageXmlData,
  WeekSongEntry,
  WeekXmlData,
} from '../types/codenameXml';

function parseXmlDocument(xmlText: string, expectedLabel: string): Document {
  const cleaned = xmlText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error(`${expectedLabel} is empty.`);
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(cleaned, 'text/xml');
  const parserErr = doc.querySelector('parsererror');
  if (parserErr) {
    const detail = (parserErr.textContent || 'Invalid XML syntax').replace(/\s+/g, ' ').trim();
    throw new Error(`Failed to parse ${expectedLabel}: ${detail.slice(0, 180)}`);
  }
  return doc;
}

function getAttr(el: Element, names: string[]): string | null {
  for (const name of names) {
    const val = el.getAttribute(name);
    if (val !== null) return val;
  }
  // Case-insensitive fallback
  for (const attr of Array.from(el.attributes)) {
    if (names.some((n) => n.toLowerCase() === attr.name.toLowerCase())) {
      return attr.value;
    }
  }
  return null;
}

function parseNum(raw: string | null, fallback: number): number {
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parseBool(raw: string | null, fallback: boolean): boolean {
  if (raw === null || raw.trim() === '') return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower === 'true' || lower === '1' || lower === 'yes') return true;
  if (lower === 'false' || lower === '0' || lower === 'no') return false;
  return fallback;
}

function normalizeColor(raw: string | null, fallback = '#F5A623'): string {
  if (!raw || !raw.trim()) return fallback;
  const s = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  if (/^0x[0-9a-fA-F]{6,8}$/i.test(s)) {
    return `#${s.slice(-6)}`;
  }
  if (/^#[0-9a-fA-F]{8}$/.test(s)) {
    return `#${s.slice(-6)}`;
  }
  return fallback;
}

/**
 * Expands Codename/Psych animation indices like "0,1,2,3..7,10" into a number array.
 */
export function parseIndicesString(raw: string | null): number[] | undefined {
  if (!raw || !raw.trim()) return undefined;
  const result: number[] = [];
  const tokens = raw.split(',');
  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const rangeMatch = trimmed.match(/^(\d+)\s*\.\.\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const step = start <= end ? 1 : -1;
      for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
        result.push(i);
      }
      continue;
    }
    const dashMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (dashMatch) {
      const start = parseInt(dashMatch[1], 10);
      const end = parseInt(dashMatch[2], 10);
      const step = start <= end ? 1 : -1;
      for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
        result.push(i);
      }
      continue;
    }
    const single = parseInt(trimmed, 10);
    if (Number.isFinite(single) && single >= 0) result.push(single);
  }
  return result.length > 0 ? result : undefined;
}

function stripTrailingFrameNumber(name: string): string {
  return name.replace(/\d{3,5}$/, '').trim();
}

function extractTrailingFrameNumber(name: string): number {
  const m = name.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

/**
 * Parses a Sparrow v2 TextureAtlas `.xml` file.
 */
export function parseSparrowXml(xmlText: string): SparrowAtlas {
  const doc = parseXmlDocument(xmlText, 'Sparrow XML');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'textureatlas') {
    throw new Error('Expected <TextureAtlas> root element in Sparrow XML.');
  }

  const imagePath = getAttr(root, ['imagePath']) || '';
  const subTextures = Array.from(root.querySelectorAll('SubTexture'));
  if (subTextures.length === 0) {
    throw new Error('No <SubTexture> entries found in Sparrow XML.');
  }

  const frames: SparrowFrame[] = subTextures.map((el) => {
    const width = Math.max(0, parseNum(getAttr(el, ['width']), 0));
    const height = Math.max(0, parseNum(getAttr(el, ['height']), 0));
    const rotated = parseBool(getAttr(el, ['rotated']), false);
    const frameX = parseNum(getAttr(el, ['frameX']), 0);
    const frameY = parseNum(getAttr(el, ['frameY']), 0);
    const defaultFW = rotated ? height : width;
    const defaultFH = rotated ? width : height;
    return {
      name: getAttr(el, ['name']) || 'frame0000',
      x: Math.max(0, parseNum(getAttr(el, ['x']), 0)),
      y: Math.max(0, parseNum(getAttr(el, ['y']), 0)),
      width,
      height,
      frameX,
      frameY,
      frameWidth: Math.max(1, parseNum(getAttr(el, ['frameWidth']), defaultFW)),
      frameHeight: Math.max(1, parseNum(getAttr(el, ['frameHeight']), defaultFH)),
      rotated,
    };
  });

  const animationsByPrefix: Record<string, SparrowFrame[]> = {};
  for (const frame of frames) {
    const prefix = stripTrailingFrameNumber(frame.name) || frame.name;
    if (!animationsByPrefix[prefix]) animationsByPrefix[prefix] = [];
    animationsByPrefix[prefix].push(frame);
  }

  for (const prefix of Object.keys(animationsByPrefix)) {
    animationsByPrefix[prefix].sort(
      (a, b) => extractTrailingFrameNumber(a.name) - extractTrailingFrameNumber(b.name),
    );
  }

  return {
    imagePath,
    frames,
    animationsByPrefix,
  };
}

/**
 * Finds Sparrow frames matching a given animation prefix and optional frame indices.
 */
export function findSparrowFrames(
  atlas: SparrowAtlas,
  prefix: string,
  indices?: number[],
): SparrowFrame[] {
  const cleanPrefix = prefix.trim();
  const lowerPrefix = cleanPrefix.toLowerCase();

  // Exact match on base prefix first
  let matched: SparrowFrame[] = [];
  if (atlas.animationsByPrefix[cleanPrefix]) {
    matched = [...atlas.animationsByPrefix[cleanPrefix]];
  } else {
    matched = atlas.frames.filter((f) => f.name.toLowerCase().startsWith(lowerPrefix));
    if (matched.length === 0) {
      // Fallback: stripped prefix case-insensitive match
      matched = atlas.frames.filter(
        (f) => stripTrailingFrameNumber(f.name).toLowerCase() === lowerPrefix,
      );
    }
    matched.sort((a, b) => extractTrailingFrameNumber(a.name) - extractTrailingFrameNumber(b.name));
  }

  if (matched.length === 0) return [];
  if (!indices || indices.length === 0) return matched;

  const picked: SparrowFrame[] = [];
  for (const idx of indices) {
    if (idx >= 0 && idx < matched.length) {
      picked.push(matched[idx]);
    }
  }
  return picked.length > 0 ? picked : matched;
}

/**
 * Parses a Codename Engine `character.xml` file.
 */
export function parseCharacterXml(xmlText: string, fallbackName = 'custom-character'): CharacterXmlData {
  const warnings: string[] = [];
  const doc = parseXmlDocument(xmlText, 'character.xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'character') {
    throw new Error('Expected <character> root element in character.xml.');
  }

  const name = (getAttr(root, ['name']) || fallbackName).trim();
  const sprite = (getAttr(root, ['sprite']) || name).trim();
  const animElements = Array.from(root.querySelectorAll('anim'));

  const anims: CharacterAnimDef[] = animElements.map((el, idx) => {
    const rawType = (getAttr(el, ['type']) || 'none').toLowerCase();
    const type: 'none' | 'beat' | 'loop' =
      rawType === 'beat' ? 'beat' : rawType === 'loop' ? 'loop' : 'none';
    const animName = getAttr(el, ['name']) || `anim_${idx}`;
    const animPrefix = getAttr(el, ['anim']) || animName;

    return {
      name: animName,
      anim: animPrefix,
      x: parseNum(getAttr(el, ['x']), 0),
      y: parseNum(getAttr(el, ['y']), 0),
      fps: Math.max(1, parseNum(getAttr(el, ['fps']), 24)),
      loop: parseBool(getAttr(el, ['loop']), false) || type === 'loop',
      indices: parseIndicesString(getAttr(el, ['indices'])),
      type,
      forced: parseBool(getAttr(el, ['forced']), false),
    };
  });

  if (anims.length === 0) {
    warnings.push('No <anim> tags found in character.xml; animations will fall back to Sparrow prefixes.');
  }

  return {
    name,
    sprite,
    isPlayer: parseBool(getAttr(root, ['isPlayer']), false),
    isGF: parseBool(getAttr(root, ['isGF']), false),
    flipX: parseBool(getAttr(root, ['flipX']), false),
    x: parseNum(getAttr(root, ['x']), 0),
    y: parseNum(getAttr(root, ['y']), 0),
    camX: parseNum(getAttr(root, ['camx', 'camX']), 0),
    camY: parseNum(getAttr(root, ['camy', 'camY']), 0),
    scale: Math.max(0.05, parseNum(getAttr(root, ['scale']), 1)),
    antialiasing: parseBool(getAttr(root, ['antialiasing']), true),
    holdTime: Math.max(0.5, parseNum(getAttr(root, ['holdTime']), 4)),
    icon: getAttr(root, ['icon']) || name,
    color: normalizeColor(getAttr(root, ['color']), '#F5A623'),
    gameOverChar: getAttr(root, ['gameOverChar']) || undefined,
    skewX: parseNum(getAttr(root, ['skewX', 'skewx']), 0),
    skewY: parseNum(getAttr(root, ['skewY', 'skewy']), 0),
    anims,
    warnings,
  };
}

/**
 * Parses a Codename Engine `stage.xml` file preserving exact layer Z-order.
 */
export function parseStageXml(xmlText: string, fallbackName = 'custom-stage'): StageXmlData {
  const warnings: string[] = [];
  const doc = parseXmlDocument(xmlText, 'stage.xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'stage') {
    throw new Error('Expected <stage> root element in stage.xml.');
  }

  const elements: StageElement[] = [];
  let counter = 0;

  for (const child of Array.from(root.children)) {
    const tag = child.tagName.toLowerCase();
    const id = `${tag}-${++counter}`;

    const scrollDefault = parseNum(getAttr(child, ['scroll']), 1);
    const scrollX = parseNum(getAttr(child, ['scrollx', 'scrollX']), scrollDefault);
    const scrollY = parseNum(getAttr(child, ['scrolly', 'scrollY']), scrollDefault);
    const scaleDefault = parseNum(getAttr(child, ['scale']), 1);
    const scaleX = parseNum(getAttr(child, ['scalex', 'scaleX']), scaleDefault);
    const scaleY = parseNum(getAttr(child, ['scaley', 'scaleY']), scaleDefault);

    let kind: StageElementType | null = null;
    if (tag === 'sprite' || tag === 'spr') kind = 'sprite';
    else if (tag === 'solid') kind = 'solid';
    else if (tag === 'box') kind = 'box';
    else if (tag === 'gf' || tag === 'girlfriend') kind = 'gf';
    else if (tag === 'dad' || tag === 'opponent') kind = 'dad';
    else if (tag === 'bf' || tag === 'boyfriend' || tag === 'player') kind = 'boyfriend';
    else if (tag === 'character') kind = 'character';
    else if (tag === 'combo') kind = 'combo';

    if (!kind) {
      warnings.push(`Skipped unrecognized stage tag <${child.tagName}>.`);
      continue;
    }

    const animEls = Array.from(child.querySelectorAll('anim'));
    const anims: StageElementAnim[] = animEls.map((a, idx) => {
      const rawType = (getAttr(a, ['type']) || 'loop').toLowerCase();
      const type: 'none' | 'beat' | 'loop' =
        rawType === 'beat' ? 'beat' : rawType === 'none' ? 'none' : 'loop';
      return {
        name: getAttr(a, ['name']) || `anim_${idx}`,
        anim: getAttr(a, ['anim']) || getAttr(a, ['name']) || '',
        fps: Math.max(1, parseNum(getAttr(a, ['fps']), 24)),
        loop: parseBool(getAttr(a, ['loop']), true),
        x: parseNum(getAttr(a, ['x']), 0),
        y: parseNum(getAttr(a, ['y']), 0),
        indices: parseIndicesString(getAttr(a, ['indices'])),
        type,
      };
    });

    const rawElType = (getAttr(child, ['type']) || 'loop').toLowerCase();
    const elType: 'none' | 'beat' | 'loop' =
      rawElType === 'beat' ? 'beat' : rawElType === 'none' ? 'none' : 'loop';

    elements.push({
      id,
      kind,
      name: getAttr(child, ['name']) || (kind === 'sprite' ? getAttr(child, ['sprite']) || id : kind),
      sprite: getAttr(child, ['sprite']) || undefined,
      x: parseNum(getAttr(child, ['x']), 0),
      y: parseNum(getAttr(child, ['y']), 0),
      width: getAttr(child, ['width']) !== null ? parseNum(getAttr(child, ['width']), 200) : undefined,
      height: getAttr(child, ['height']) !== null ? parseNum(getAttr(child, ['height']), 200) : undefined,
      scrollX,
      scrollY,
      scaleX,
      scaleY,
      camXOffset: parseNum(getAttr(child, ['camxoffset', 'camXOffset']), 0),
      camYOffset: parseNum(getAttr(child, ['camyoffset', 'camYOffset']), 0),
      alpha: Math.max(0, Math.min(1, parseNum(getAttr(child, ['alpha']), 1))),
      angle: parseNum(getAttr(child, ['angle']), 0),
      antialiasing: parseBool(getAttr(child, ['antialiasing']), true),
      flipX: parseBool(getAttr(child, ['flipX', 'flipx']), false),
      flipY: parseBool(getAttr(child, ['flipY', 'flipy']), false),
      color: getAttr(child, ['color']) ? normalizeColor(getAttr(child, ['color']), '#1A1E29') : undefined,
      anim: getAttr(child, ['anim']) || undefined,
      fps: parseNum(getAttr(child, ['fps']), 24),
      loop: parseBool(getAttr(child, ['loop']), true),
      type: elType,
      updateHitbox: parseBool(getAttr(child, ['updateHitbox']), false),
      blend: getAttr(child, ['blend']) || undefined,
      anims: anims.length > 0 ? anims : undefined,
    });
  }

  return {
    name: (getAttr(root, ['name']) || fallbackName).trim(),
    zoom: Math.max(0.25, Math.min(3, parseNum(getAttr(root, ['zoom']), 1))),
    folder: (getAttr(root, ['folder']) || '').trim(),
    startCamPosX: parseNum(getAttr(root, ['startCamPosX']), 640),
    startCamPosY: parseNum(getAttr(root, ['startCamPosY']), 360),
    elements,
    warnings,
  };
}

/**
 * Parses a Codename Engine `weeks/*.xml` file.
 */
export function parseWeekXml(xmlText: string, fallbackName = 'custom-week'): WeekXmlData {
  const warnings: string[] = [];
  const doc = parseXmlDocument(xmlText, 'week.xml');
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'week') {
    throw new Error('Expected <week> root element in weeks/*.xml.');
  }

  const name = (getAttr(root, ['name']) || fallbackName).trim();
  const sprite = (getAttr(root, ['sprite']) || '').trim();
  const charsRaw = (getAttr(root, ['chars']) || 'dad,gf,bf')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const chars: [string, string, string] = [
    charsRaw[0] || 'dad',
    charsRaw[1] || 'gf',
    charsRaw[2] || 'bf',
  ];

  const songs: WeekSongEntry[] = [];
  for (const el of Array.from(root.querySelectorAll('song'))) {
    const songText = (el.textContent || '').trim();
    const attrName = (getAttr(el, ['name']) || '').trim();
    const songName = songText || attrName;
    if (!songName) continue;
    songs.push({
      name: songName,
      displayName: (getAttr(el, ['displayName']) || '').trim() || undefined,
      hide: parseBool(getAttr(el, ['hide']), false),
    });
  }

  if (songs.length === 0) {
    warnings.push('No <song> entries found inside <week>.');
  }

  const diffNodes = Array.from(root.querySelectorAll('difficulty'));
  const difficulties = diffNodes
    .map((el) => (getAttr(el, ['name']) || (el.textContent || '').trim()).trim().toLowerCase())
    .filter(Boolean);

  if (difficulties.length === 0) {
    difficulties.push('easy', 'normal', 'hard');
    warnings.push('No <difficulty> tags listed; defaulted to easy, normal, hard.');
  }

  return {
    id: name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-'),
    name,
    sprite,
    chars,
    songs,
    difficulties,
    warnings,
  };
}
