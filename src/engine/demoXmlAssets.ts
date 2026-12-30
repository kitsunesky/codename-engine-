import {
  parseCharacterXml,
  parseSparrowXml,
  parseStageXml,
  parseWeekXml,
} from './codenameXmlParser';
import type {
  StoredCharacterAsset,
  StoredStageAsset,
  StoredWeekAsset,
} from '../types/codenameXml';

export const SAMPLE_CHARACTER_XML = `<?xml version="1.0" encoding="utf-8"?>
<character name="volt-sparrow" sprite="volt-sparrow" isPlayer="false" flipX="false" x="0" y="0" camx="20" camy="-40" scale="1.0" antialiasing="true" holdTime="4" icon="volt" color="#00C8E6">
  <anim name="idle" anim="Volt Idle" x="0" y="0" fps="12" loop="true" />
  <anim name="singLEFT" anim="Volt Left" x="14" y="-2" fps="14" loop="false" />
  <anim name="singDOWN" anim="Volt Down" x="0" y="-12" fps="14" loop="false" />
  <anim name="singUP" anim="Volt Up" x="-4" y="18" fps="14" loop="false" />
  <anim name="singRIGHT" anim="Volt Right" x="-16" y="0" fps="14" loop="false" />
  <anim name="singLEFTmiss" anim="Volt Left" x="14" y="-2" fps="10" loop="false" />
</character>`;

export const SAMPLE_STAGE_XML = `<?xml version="1.0" encoding="utf-8"?>
<stage name="cyber-deck" zoom="0.92" folder="stages/cyber-deck/" startCamPosX="640" startCamPosY="380">
  <solid name="sky_base" x="-300" y="-200" width="1900" height="1100" color="#111622" scroll="0.0" />
  <solid name="horizon_glow" x="-300" y="280" width="1900" height="240" color="#1E2942" scroll="0.2" alpha="0.85" />
  <solid name="back_wall" x="-180" y="160" width="1640" height="390" color="#181F2D" scroll="0.55" />
  <solid name="neon_trim" x="-180" y="538" width="1640" height="10" color="#00C8E6" scroll="0.85" />
  <solid name="stage_floor" x="-260" y="548" width="1800" height="340" color="#141821" scroll="1.0" />
  <solid name="spotlight_left" x="180" y="-100" width="220" height="660" color="#F5A623" scroll="0.7" alpha="0.09" />
  <solid name="spotlight_right" x="880" y="-100" width="220" height="660" color="#00C8E6" scroll="0.7" alpha="0.09" />
  <gf x="640" y="585" scroll="0.95" scale="0.9" />
  <dad x="330" y="610" scroll="1.0" scale="1.0" />
  <boyfriend x="950" y="610" scroll="1.0" scale="1.0" />
  <combo x="640" y="340" />
</stage>`;

export const SAMPLE_WEEK_XML = `<?xml version="1.0" encoding="utf-8"?>
<week name="Volt Demo Session" chars="volt-sparrow,gf,bf" sprite="week-volt">
  <song displayName="Neon Alley">neon-alley</song>
  <song displayName="Midnight Check">midnight-check</song>
  <difficulty name="easy" />
  <difficulty name="normal" />
  <difficulty name="hard" />
</week>`;

interface FrameSpec {
  prefix: string;
  count: number;
  pose: 'idle' | 'left' | 'down' | 'up' | 'right';
}

const FRAME_SPECS: FrameSpec[] = [
  { prefix: 'Volt Idle', count: 4, pose: 'idle' },
  { prefix: 'Volt Left', count: 3, pose: 'left' },
  { prefix: 'Volt Down', count: 3, pose: 'down' },
  { prefix: 'Volt Up', count: 3, pose: 'up' },
  { prefix: 'Volt Right', count: 3, pose: 'right' },
];

function drawVoltFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  pose: FrameSpec['pose'],
  frameIdx: number,
  totalFrames: number,
): void {
  const phase = frameIdx / Math.max(1, totalFrames);
  const pulse = Math.sin(phase * Math.PI * 2);

  let dx = 0;
  let dy = 0;
  let tilt = 0;
  let visorColor = '#00C8E6';
  let mouthOpen = false;

  if (pose === 'idle') {
    dy = pulse * 6;
    tilt = pulse * 0.025;
  } else if (pose === 'left') {
    dx = -16 + frameIdx * 4;
    tilt = -0.09;
    visorColor = '#C24B99';
    mouthOpen = true;
  } else if (pose === 'down') {
    dy = 16 - frameIdx * 4;
    tilt = 0.02;
    visorColor = '#00C8E6';
    mouthOpen = true;
  } else if (pose === 'up') {
    dy = -18 + frameIdx * 5;
    tilt = -0.02;
    visorColor = '#12E25A';
    mouthOpen = true;
  } else if (pose === 'right') {
    dx = 16 - frameIdx * 4;
    tilt = 0.09;
    visorColor = '#F9393F';
    mouthOpen = true;
  }

  ctx.save();
  ctx.translate(cx + dx, footY + dy);
  ctx.rotate(tilt);

  const ink = '#0B0D12';
  ctx.lineWidth = 4;
  ctx.strokeStyle = ink;

  // Boots
  ctx.fillStyle = '#1E2433';
  ctx.beginPath();
  ctx.roundRect(-36, -24, 30, 22, 7);
  ctx.roundRect(6, -24, 30, 22, 7);
  ctx.fill();
  ctx.stroke();

  // Legs
  ctx.fillStyle = '#2B3347';
  ctx.beginPath();
  ctx.roundRect(-28, -78, 22, 58, 7);
  ctx.roundRect(6, -78, 22, 58, 7);
  ctx.fill();
  ctx.stroke();

  // Jacket torso
  ctx.fillStyle = '#F3F4F6';
  ctx.beginPath();
  ctx.roundRect(-42, -162, 84, 92, 20);
  ctx.fill();
  ctx.stroke();

  // Accent chest stripe
  ctx.fillStyle = visorColor;
  ctx.beginPath();
  ctx.roundRect(-18, -142, 36, 48, 8);
  ctx.fill();
  ctx.stroke();

  // Microphone arm
  ctx.save();
  ctx.translate(38, -126);
  ctx.rotate(pose === 'up' ? -0.75 : pose === 'down' ? 0.5 : pose === 'right' ? -0.15 : 0.15);
  ctx.fillStyle = '#1F2636';
  ctx.beginPath();
  ctx.roundRect(-6, -9, 44, 18, 8);
  ctx.fill();
  ctx.stroke();
  // Mic head
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(44, -22, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0F131C';
  ctx.fillRect(39, -12, 10, 18);
  ctx.restore();

  // Head
  ctx.fillStyle = '#F4D5B8';
  ctx.beginPath();
  ctx.arc(0, -198, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hood / Headphones hair
  ctx.fillStyle = '#181C28';
  ctx.beginPath();
  ctx.arc(0, -206, 42, Math.PI * 0.92, Math.PI * 2.08);
  ctx.fill();
  ctx.stroke();

  // Glowing geometric visor
  ctx.fillStyle = visorColor;
  ctx.beginPath();
  ctx.roundRect(-30, -209, 60, 19, 8);
  ctx.fill();
  ctx.stroke();
  // Visor glint
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.roundRect(-22, -205, 18, 6, 3);
  ctx.fill();

  // Expression mouth
  if (mouthOpen) {
    ctx.fillStyle = '#7F1D1D';
    ctx.beginPath();
    ctx.ellipse(0, -176, 11, pose === 'up' ? 11 : 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, -178, 9, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Procedurally renders a genuine multi-frame Sparrow v2 PNG spritesheet + XML atlas
 * paired with a Codename Engine `character.xml`, `stage.xml`, and `weeks/*.xml`.
 */
export async function generateSampleXmlPack(): Promise<{
  character: StoredCharacterAsset;
  stage: StoredStageAsset;
  week: StoredWeekAsset;
}> {
  const cellW = 240;
  const cellH = 290;
  const cols = 4;
  const totalFrames = FRAME_SPECS.reduce((acc, s) => acc + s.count, 0);
  const rows = Math.ceil(totalFrames / cols);

  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create offscreen canvas for Sparrow generator.');

  const subTextureLines: string[] = [];
  let cursor = 0;

  for (const spec of FRAME_SPECS) {
    for (let i = 0; i < spec.count; i++) {
      const col = cursor % cols;
      const row = Math.floor(cursor / cols);
      const x = col * cellW;
      const y = row * cellH;

      drawVoltFrame(ctx, x + cellW / 2 - 12, y + cellH - 18, spec.pose, i, spec.count);

      const paddedIdx = String(i).padStart(4, '0');
      subTextureLines.push(
        `  <SubTexture name="${spec.prefix}${paddedIdx}" x="${x}" y="${y}" width="${cellW}" height="${cellH}" frameX="0" frameY="0" frameWidth="${cellW}" frameHeight="${cellH}" />`,
      );
      cursor += 1;
    }
  }

  const atlasXmlText = `<?xml version="1.0" encoding="utf-8"?>\n<TextureAtlas imagePath="volt-sparrow.png">\n${subTextureLines.join('\n')}\n</TextureAtlas>`;
  const imageBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode Sparrow PNG blob.'));
    }, 'image/png');
  });

  const charData = parseCharacterXml(SAMPLE_CHARACTER_XML, 'volt-sparrow');
  const atlasData = parseSparrowXml(atlasXmlText);
  const stageData = parseStageXml(SAMPLE_STAGE_XML, 'cyber-deck');
  const weekData = parseWeekXml(SAMPLE_WEEK_XML, 'Volt Demo Session');
  const now = new Date().toISOString();

  return {
    character: {
      id: 'sample-char-volt-sparrow',
      name: charData.name,
      xmlText: SAMPLE_CHARACTER_XML,
      data: charData,
      atlasXmlText,
      atlasData,
      imageBlob,
      hasAtlas: true,
      importedAt: now,
    },
    stage: {
      id: 'sample-stage-cyber-deck',
      name: stageData.name,
      xmlText: SAMPLE_STAGE_XML,
      data: stageData,
      sprites: {},
      importedAt: now,
    },
    week: {
      id: 'sample-week-volt',
      name: weekData.name,
      xmlText: SAMPLE_WEEK_XML,
      data: weekData,
      importedAt: now,
    },
  };
}
