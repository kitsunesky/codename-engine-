export interface SparrowFrame {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameX: number;
  frameY: number;
  frameWidth: number;
  frameHeight: number;
  rotated: boolean;
}

export interface SparrowAtlas {
  imagePath: string;
  frames: SparrowFrame[];
  /** Base animation prefixes (trailing 4-digit indices stripped) mapped to sorted frames */
  animationsByPrefix: Record<string, SparrowFrame[]>;
}

export interface CharacterAnimDef {
  name: string;
  /** Sparrow SubTexture prefix */
  anim: string;
  x: number;
  y: number;
  fps: number;
  loop: boolean;
  /** Optional expanded frame indices (e.g. [0,1,2,3]) */
  indices?: number[];
  /** Optional inclusive sub-range for timeline symbols (e.g. GF danceLeft 0..14) */
  startFrame?: number;
  endFrame?: number;
  type: 'none' | 'beat' | 'loop';
  forced: boolean;
}

export interface AnimateSpriteRect {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

export interface AnimateSpritemapJson {
  ATLAS: {
    SPRITES: Array<{ SPRITE: AnimateSpriteRect }>;
  };
  meta?: {
    image?: string;
    size?: { w: number; h: number };
    resolution?: string;
  };
}

export interface AnimateElement {
  ASI?: {
    N: string;
    M3D?: number[];
    MX?: number[];
  };
  SI?: {
    SN: string;
    IN?: string;
    ST?: string;
    FF?: number;
    LP?: 'LP' | 'PO' | 'SF' | string;
    TRP?: { x: number; y: number };
    M3D?: number[];
    MX?: number[];
  };
}

export interface AnimateKeyframe {
  I: number;
  DU?: number;
  E?: AnimateElement[];
}

export interface AnimateLayer {
  LN: string;
  FR?: AnimateKeyframe[];
}

export interface AnimateSymbol {
  SN: string;
  TL?: {
    L?: AnimateLayer[];
  };
}

export interface AnimateAnimationJson {
  AN?: {
    N?: string;
    SN?: string;
    TL?: {
      L?: AnimateLayer[];
    };
  };
  SD?: {
    S?: AnimateSymbol[];
  };
  MD?: {
    FRT?: number;
  };
}

export interface AnimateAtlasBundle {
  animation: AnimateAnimationJson;
  spritemap: AnimateSpritemapJson;
}

export interface CharacterXmlData {
  name: string;
  sprite: string;
  isPlayer: boolean;
  isGF: boolean;
  flipX: boolean;
  x: number;
  y: number;
  camX: number;
  camY: number;
  scale: number;
  antialiasing: boolean;
  holdTime: number;
  icon: string;
  color: string;
  gameOverChar?: string;
  skewX: number;
  skewY: number;
  anims: CharacterAnimDef[];
  warnings: string[];
}

export type StageElementType = 'sprite' | 'solid' | 'box' | 'gf' | 'dad' | 'boyfriend' | 'character' | 'combo';

export interface StageElementAnim {
  name: string;
  anim: string;
  fps: number;
  loop: boolean;
  x: number;
  y: number;
  indices?: number[];
  type: 'none' | 'beat' | 'loop';
}

export interface StageElement {
  id: string;
  kind: StageElementType;
  name: string;
  sprite?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  scrollX: number;
  scrollY: number;
  scaleX: number;
  scaleY: number;
  camXOffset?: number;
  camYOffset?: number;
  alpha: number;
  angle: number;
  antialiasing: boolean;
  flipX: boolean;
  flipY: boolean;
  color?: string;
  anim?: string;
  fps?: number;
  loop?: boolean;
  type?: 'none' | 'beat' | 'loop';
  updateHitbox?: boolean;
  blend?: string;
  anims?: StageElementAnim[];
}

export interface StageXmlData {
  name: string;
  zoom: number;
  folder: string;
  startCamPosX: number;
  startCamPosY: number;
  elements: StageElement[];
  warnings: string[];
}

export interface WeekSongEntry {
  name: string;
  displayName?: string;
  hide: boolean;
}

export interface WeekXmlData {
  id: string;
  name: string;
  sprite: string;
  /** [opponent, gf, player] character slots */
  chars: [string, string, string];
  songs: WeekSongEntry[];
  difficulties: string[];
  warnings: string[];
}

export interface StoredCharacterAsset {
  id: string;
  name: string;
  xmlText: string;
  data: CharacterXmlData;
  atlasXmlText?: string;
  atlasData?: SparrowAtlas;
  imageBlob?: Blob;
  hasAtlas: boolean;
  importedAt: string;
}

export interface StoredStageAsset {
  id: string;
  name: string;
  xmlText: string;
  data: StageXmlData;
  /** Map of lowercase sprite key (or filename without ext) -> image Blob */
  sprites: Record<string, Blob>;
  /** Optional Sparrow XMLs for animated stage props */
  spriteAtlases?: Record<string, string>;
  importedAt: string;
}

export interface StoredWeekAsset {
  id: string;
  name: string;
  xmlText: string;
  data: WeekXmlData;
  bannerBlob?: Blob;
  importedAt: string;
}

export interface RuntimeCharacterAsset {
  id: string;
  name: string;
  data: CharacterXmlData;
  atlasKind?: 'sparrow' | 'animate';
  atlasData?: SparrowAtlas;
  animateData?: AnimateAtlasBundle;
  imageUrl?: string;
  imageEl?: HTMLImageElement;
  hasAtlas: boolean;
  isBuiltin?: boolean;
  xmlText: string;
  atlasXmlText?: string;
}

export interface RuntimeStageAsset {
  id: string;
  name: string;
  data: StageXmlData;
  spriteUrls: Record<string, string>;
  spriteImages: Record<string, HTMLImageElement>;
  spriteAtlases: Record<string, SparrowAtlas>;
  xmlText: string;
}

export interface RuntimeWeekAsset {
  id: string;
  name: string;
  data: WeekXmlData;
  bannerUrl?: string;
  xmlText: string;
}
