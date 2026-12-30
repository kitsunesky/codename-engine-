import type { SparrowAtlas } from '../types/codenameXml';
import { parseSparrowXml } from '../engine/codenameXmlParser';

export const LOADING_FUNKAY_URL = '/assets/aistudio/funkay_b454f692.png';

export const MENU_BG_YELLOW_URL = '/assets/aistudio/menuBG_32c3b984.png';
export const MENU_BG_BLUE_URL = '/assets/aistudio/menuBGBlue_768131c8.png';
export const MENU_BG_MAGENTA_URL = '/assets/aistudio/menuBGMagenta_28d37197.png';
export const MENU_BG_EDITORS_URL = '/assets/aistudio/menuEditors_9e053bb0.png';

export const MENU_BG_CYCLE_URLS: readonly string[] = [
  MENU_BG_YELLOW_URL,
  MENU_BG_BLUE_URL,
  MENU_BG_MAGENTA_URL,
];

export const NOTESKIN_PNG_URL = '/assets/aistudio/default_4b5dc91f.png';
export const NOTESKIN_XML_URL = '/assets/aistudio/default_b7819523.xml';

export const NOTESPLASH_PNG_URL = '/assets/aistudio/default_2b9e894f.png';
export const NOTESPLASH_XML_URL = '/assets/aistudio/default_ce447681.xml';

export const HEALTH_BAR_IMG_URL = '/assets/aistudio/healthBar_a6f9c913.png';

export const COUNTDOWN_IMAGES = {
  ready: '/assets/aistudio/ready_57288254.png',
  set: '/assets/aistudio/set_45580c99.png',
  go: '/assets/aistudio/go_2e3307eb.png',
} as const;

export const MENU_BUTTON_ASSETS = {
  STORY_MODE: {
    imageUrl: '/assets/aistudio/story_mode_7a47cd25.png',
    xmlUrl: '/assets/aistudio/story_mode_64586e4b.xml',
    basicPrefix: 'story mode basic',
    whitePrefix: 'story mode white',
  },
  FREEPLAY: {
    imageUrl: '/assets/aistudio/freeplay_917cc876.png',
    xmlUrl: '/assets/aistudio/freeplay_ed7ef8f2.xml',
    basicPrefix: 'freeplay basic',
    whitePrefix: 'freeplay white',
  },
  CREDITS: {
    imageUrl: '/assets/aistudio/credits_3d9e6c79.png',
    xmlUrl: '/assets/aistudio/credits_37fc54b5.xml',
    basicPrefix: 'credits basic',
    whitePrefix: 'credits white',
  },
  OPTIONS: {
    imageUrl: '/assets/aistudio/options_00d8972c.png',
    xmlUrl: '/assets/aistudio/options_66e49506.xml',
    basicPrefix: 'options basic',
    whitePrefix: 'options white',
  },
} as const;

export const STORY_CHAR_ASSETS = {
  dad: {
    imageUrl: '/assets/aistudio/dad_cfbd23cf.png',
    xmlUrl: '/assets/aistudio/dad_4a0e7740.xml',
    idlePrefix: 'Dad idle dance BLACK LINE',
  },
  bf: {
    imageUrl: '/assets/aistudio/bf_c5d67acb.png',
    xmlUrl: '/assets/aistudio/bf_341e3a88.xml',
    idlePrefix: 'BF idle dance white',
    heyPrefix: 'BF HEY!!',
  },
  gf: {
    imageUrl: '/assets/aistudio/gf_9e285611.png',
    xmlUrl: '/assets/aistudio/gf_e2a380b5.xml',
    idlePrefix: 'GF Dancing Beat WHITE',
  },
} as const;

export const BF_DEAD_ASSETS = {
  imageUrl: '/assets/aistudio/bf-dead_7cc39e3b.png',
  xmlUrl: '/assets/aistudio/bf-dead_c2f1697d.xml',
  diesPrefix: 'BF dies',
  loopPrefix: 'BF Dead Loop',
  confirmPrefix: 'BF Dead confirm',
} as const;

export const EVENT_ICON_URLS: Record<string, string> = {
  'Add Camera Zoom': '/assets/aistudio/Add_Camera_Zoom_d5c9d860.png',
  'Alt Animation Toggle': '/assets/aistudio/Alt_Animation_Toggle_73feac29.png',
  'BPM Change': '/assets/aistudio/BPM_Change_61ccf2e5.png',
  'BPM Change Start': '/assets/aistudio/BPM_Change_Start_f5382b54.png',
  'Camera Bop': '/assets/aistudio/Camera_Bop_c83f5fdf.png',
  'Camera Flash': '/assets/aistudio/Camera_Flash_be2583dd.png',
  'Camera Modulo Change': '/assets/aistudio/Camera_Modulo_Change_ccb7aa6c.png',
  'Camera Movement': '/assets/aistudio/Camera_Movement_0b51c7bf.png',
  'Camera Position': '/assets/aistudio/Camera_Position_3132f5ca.png',
  'Camera Zoom': '/assets/aistudio/Camera_Zoom_5c9fcf2a.png',
  'HScript Call': '/assets/aistudio/HScript_Call_e782e8f8.png',
  'Play Animation': '/assets/aistudio/Play_Animation_5d50fc3d.png',
  'Scroll Speed Change': '/assets/aistudio/Scroll_Speed_Change_5b90bc9a.png',
  'Time Signature Change': '/assets/aistudio/Time_Signature_Change_69721ea8.png',
  Unknown: '/assets/aistudio/Unknown_7c25fdf8.png',
};

export function getEventIconUrl(eventName: string): string {
  return EVENT_ICON_URLS[eventName] || EVENT_ICON_URLS.Unknown;
}

export const RATING_IMAGE_URLS = {
  sick: '/assets/aistudio/sick_9396baa5.png',
  good: '/assets/aistudio/good_c531fc77.png',
  bad: '/assets/aistudio/bad_c47eaacf.png',
  shit: '/assets/aistudio/shit_bbb1263c.png',
  combo: '/assets/aistudio/combo_515b377b.png',
} as const;

export const NUM_IMAGE_URLS: readonly string[] = [
  '/assets/aistudio/num0_b72a4770.png',
  '/assets/aistudio/num1_512dda8b.png',
  '/assets/aistudio/num2_7e0fe0e8.png',
  '/assets/aistudio/num3_5dca387f.png',
  '/assets/aistudio/num4_f8a1fbf9.png',
  '/assets/aistudio/num5_f3fbac4b.png',
  '/assets/aistudio/num6_cfc10900.png',
  '/assets/aistudio/num7_6cd8cd72.png',
  '/assets/aistudio/num8_b17f3b0c.png',
  '/assets/aistudio/num9_c4e40260.png',
];

export interface LoadedNoteskin {
  image: HTMLImageElement;
  atlas: SparrowAtlas;
}

export interface LoadedRatingSprites {
  ratings: Record<keyof typeof RATING_IMAGE_URLS, HTMLImageElement>;
  numbers: HTMLImageElement[];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = url;
  });
}

const sparrowBundleCache = new Map<string, Promise<LoadedNoteskin | null>>();
let ratingSpritesPromise: Promise<LoadedRatingSprites> | null = null;

export function loadSparrowBundle(imageUrl: string, xmlUrl: string): Promise<LoadedNoteskin | null> {
  const key = `${imageUrl}::${xmlUrl}`;
  const existing = sparrowBundleCache.get(key);
  if (existing) return existing;

  const promise = Promise.all([
    fetch(xmlUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to fetch Sparrow XML (${r.status}): ${xmlUrl}`);
      return r.text();
    }),
    loadImage(imageUrl),
  ])
    .then(([xmlText, image]) => {
      const atlas = parseSparrowXml(xmlText.replace(/^\uFEFF/, ''));
      return image.naturalWidth > 0 ? { image, atlas } : null;
    })
    .catch(() => null);

  sparrowBundleCache.set(key, promise);
  return promise;
}

export function loadDefaultNoteskin(): Promise<LoadedNoteskin | null> {
  return loadSparrowBundle(NOTESKIN_PNG_URL, NOTESKIN_XML_URL);
}

export function loadNoteSplashes(): Promise<LoadedNoteskin | null> {
  return loadSparrowBundle(NOTESPLASH_PNG_URL, NOTESPLASH_XML_URL);
}

export function loadRatingSprites(): Promise<LoadedRatingSprites> {
  if (!ratingSpritesPromise) {
    ratingSpritesPromise = Promise.all([
      loadImage(RATING_IMAGE_URLS.sick),
      loadImage(RATING_IMAGE_URLS.good),
      loadImage(RATING_IMAGE_URLS.bad),
      loadImage(RATING_IMAGE_URLS.shit),
      loadImage(RATING_IMAGE_URLS.combo),
      Promise.all(NUM_IMAGE_URLS.map((url) => loadImage(url))),
    ]).then(([sick, good, bad, shit, combo, numbers]) => ({
      ratings: { sick, good, bad, shit, combo },
      numbers,
    }));
  }
  return ratingSpritesPromise;
}
