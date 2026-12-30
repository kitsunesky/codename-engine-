import type {
  CharacterXmlData,
  StageXmlData,
  WeekXmlData,
} from '../types/codenameXml';

function esc(value: string | number | boolean | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatIndices(indices?: number[]): string | null {
  if (!indices || indices.length === 0) return null;
  return indices.join(',');
}

/**
 * Serializes a CharacterXmlData object into valid Codename Engine `character.xml`.
 */
export function serializeCharacterXml(data: CharacterXmlData): string {
  const attrs: string[] = [
    `isPlayer="${data.isPlayer ? 'true' : 'false'}"`,
    `flipX="${data.flipX ? 'true' : 'false'}"`,
    `x="${Math.round(data.x)}"`,
    `y="${Math.round(data.y)}"`,
    `camx="${Math.round(data.camX)}"`,
    `camy="${Math.round(data.camY)}"`,
    `scale="${Number(data.scale.toFixed(3))}"`,
    `antialiasing="${data.antialiasing ? 'true' : 'false'}"`,
    `holdTime="${Number(data.holdTime.toFixed(2))}"`,
    `icon="${esc(data.icon || data.name)}"`,
    `color="${esc(data.color || '#F5A623')}"`,
    `sprite="${esc(data.sprite || data.name)}"`,
  ];

  if (data.isGF) attrs.push(`isGF="true"`);
  if (data.gameOverChar) attrs.push(`gameOverChar="${esc(data.gameOverChar)}"`);
  if (data.skewX) attrs.push(`skewX="${data.skewX}"`);
  if (data.skewY) attrs.push(`skewY="${data.skewY}"`);

  const animLines = data.anims.map((a) => {
    const aAttrs = [
      `name="${esc(a.name)}"`,
      `anim="${esc(a.anim)}"`,
      `x="${Math.round(a.x)}"`,
      `y="${Math.round(a.y)}"`,
      `fps="${Math.round(a.fps)}"`,
      `loop="${a.loop ? 'true' : 'false'}"`,
    ];
    const idxStr = formatIndices(a.indices);
    if (idxStr) aAttrs.push(`indices="${idxStr}"`);
    if (a.type && a.type !== 'none') aAttrs.push(`type="${esc(a.type)}"`);
    if (a.forced) aAttrs.push(`forced="true"`);
    return `  <anim ${aAttrs.join(' ')} />`;
  });

  return [
    '<!DOCTYPE codename-engine-character>',
    `<character ${attrs.join(' ')}>`,
    ...animLines,
    '</character>',
  ].join('\n');
}

/**
 * Serializes a StageXmlData object into valid Codename Engine `stage.xml`.
 */
export function serializeStageXml(data: StageXmlData): string {
  const rootAttrs = [
    `zoom="${Number(data.zoom.toFixed(3))}"`,
    `name="${esc(data.name)}"`,
    `folder="${esc(data.folder)}"`,
    `startCamPosX="${Math.round(data.startCamPosX)}"`,
    `startCamPosY="${Math.round(data.startCamPosY)}"`,
  ];

  const lines = data.elements.map((el) => {
    const tag = el.kind;
    const attrs: string[] = [];

    if (el.kind === 'sprite' || el.kind === 'solid' || el.kind === 'box' || el.kind === 'character') {
      if (el.name) attrs.push(`name="${esc(el.name)}"`);
    }
    if (el.kind === 'sprite' && el.sprite) {
      attrs.push(`sprite="${esc(el.sprite)}"`);
    }

    attrs.push(`x="${Math.round(el.x)}"`, `y="${Math.round(el.y)}"`);

    if ((el.kind === 'solid' || el.kind === 'box') && el.width !== undefined && el.height !== undefined) {
      attrs.push(`width="${Math.round(el.width)}"`, `height="${Math.round(el.height)}"`);
    }

    if (el.scrollX === el.scrollY) {
      if (el.scrollX !== 1) attrs.push(`scroll="${Number(el.scrollX.toFixed(2))}"`);
    } else {
      attrs.push(
        `scrollx="${Number(el.scrollX.toFixed(2))}"`,
        `scrolly="${Number(el.scrollY.toFixed(2))}"`,
      );
    }

    if (el.scaleX === el.scaleY) {
      if (el.scaleX !== 1) attrs.push(`scale="${Number(el.scaleX.toFixed(2))}"`);
    } else {
      attrs.push(
        `scalex="${Number(el.scaleX.toFixed(2))}"`,
        `scaley="${Number(el.scaleY.toFixed(2))}"`,
      );
    }

    if (el.alpha !== 1) attrs.push(`alpha="${Number(el.alpha.toFixed(2))}"`);
    if (el.angle !== 0) attrs.push(`angle="${Math.round(el.angle)}"`);
    if (el.flipX) attrs.push(`flipX="true"`);
    if (el.flipY) attrs.push(`flipY="true"`);
    if (!el.antialiasing) attrs.push(`antialiasing="false"`);
    if (el.color && (el.kind === 'solid' || el.kind === 'box' || el.kind === 'sprite')) {
      attrs.push(`color="${esc(el.color)}"`);
    }
    if (el.camXOffset) attrs.push(`camxoffset="${Math.round(el.camXOffset)}"`);
    if (el.camYOffset) attrs.push(`camyoffset="${Math.round(el.camYOffset)}"`);

    if (el.anims && el.anims.length > 0) {
      const inner = el.anims.map(
        (a) =>
          `    <anim name="${esc(a.name)}" anim="${esc(a.anim)}" fps="${Math.round(a.fps)}" loop="${a.loop ? 'true' : 'false'}" />`,
      );
      return [`  <${tag} ${attrs.join(' ')}>`, ...inner, `  </${tag}>`].join('\n');
    }

    return `  <${tag} ${attrs.join(' ')} />`;
  });

  return [
    '<!DOCTYPE codename-engine-stage>',
    `<stage ${rootAttrs.join(' ')}>`,
    ...lines,
    '</stage>',
  ].join('\n');
}

/**
 * Serializes a WeekXmlData object into valid Codename Engine `weeks/*.xml`.
 */
export function serializeWeekXml(data: WeekXmlData): string {
  const rootAttrs = [
    `name="${esc(data.name)}"`,
    `chars="${esc(data.chars.join(','))}"`,
    `sprite="${esc(data.sprite || data.id)}"`,
  ];

  const songLines = data.songs.map((s) => {
    const attrs: string[] = [];
    if (s.displayName) attrs.push(`displayName="${esc(s.displayName)}"`);
    if (s.hide) attrs.push(`hide="true"`);
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return `  <song${attrStr}>${esc(s.name)}</song>`;
  });

  const diffLines = data.difficulties.map((d) => `  <difficulty name="${esc(d)}" />`);

  return [
    '<!DOCTYPE codename-engine-week>',
    `<week ${rootAttrs.join(' ')}>`,
    ...songLines,
    ...diffLines,
    '</week>',
  ].join('\n');
}
