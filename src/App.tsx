import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EngineOptions, PlaySessionConfig, ScreenId, SongEntry } from './types/codename';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  RuntimeWeekAsset,
  SparrowAtlas,
} from './types/codenameXml';
import { BUILTIN_SONGS, COVER_DEMO_TRACK, STAGE_NEON_ALLEY_BG } from './data/demoTrack';
import {
  DEFAULT_TEST_GF_ID,
  DEFAULT_TEST_OPPONENT_ID,
  DEFAULT_TEST_PLAYER_ID,
  loadBuiltinTestCharacters,
} from './data/testCharacters';
import { loadAllModsFromDB, deleteModFromDB, loadOptions, loadScores, saveOptions, type ScoreMap } from './engine/storage';
import { loadAllCharacters, loadAllStages, loadAllWeeks } from './engine/assetStorage';
import { parseSparrowXml } from './engine/codenameXmlParser';
import { sharedAudioEngine } from './engine/audioEngine';
import { TitleAndMainMenu } from './components/TitleAndMainMenu';
import { TopBar } from './components/TopBar';
import { StoryModeView } from './components/StoryModeView';
import { FreeplayView } from './components/FreeplayView';
import { ModImporterView } from './components/ModImporterView';
import { OptionsView, type OptionsCategory } from './components/OptionsView';
import { CreditsView } from './components/CreditsView';
import { EditorsStubView } from './components/EditorsStubView';
import type { EditorDraftState } from './components/ChartEditorView';
import { GameplayCanvas } from './components/GameplayCanvas';

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = url;
  });
}

export function App() {
  const [screen, setScreen] = useState<ScreenId>('TITLE');
  const [options, setOptions] = useState<EngineOptions>(() => loadOptions());
  const [scores, setScores] = useState<ScoreMap>(() => loadScores());
  const [importedMods, setImportedMods] = useState<SongEntry[]>([]);
  const [characters, setCharacters] = useState<RuntimeCharacterAsset[]>([]);
  const [stages, setStages] = useState<RuntimeStageAsset[]>([]);
  const [xmlWeeks, setXmlWeeks] = useState<RuntimeWeekAsset[]>([]);
  const [activeOpponentCharId, setActiveOpponentCharId] = useState<string | null>(DEFAULT_TEST_OPPONENT_ID);
  const [activePlayerCharId, setActivePlayerCharId] = useState<string | null>(DEFAULT_TEST_PLAYER_ID);
  const [activeGfCharId, setActiveGfCharId] = useState<string | null>(DEFAULT_TEST_GF_ID);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<PlaySessionConfig | null>(null);
  const [optionsReturnToGame, setOptionsReturnToGame] = useState(false);
  const [optionsInitialCategory, setOptionsInitialCategory] = useState<OptionsCategory | null>(null);
  const [editorDraft, setEditorDraft] = useState<EditorDraftState | null>(null);

  // Apply options to audio engine
  useEffect(() => {
    sharedAudioEngine.applyOptions(options);
  }, [options]);

  const hydrateXmlAssets = useCallback(async () => {
    const [builtinChars, charRecords, stageRecords, weekRecords] = await Promise.all([
      loadBuiltinTestCharacters(),
      loadAllCharacters(),
      loadAllStages(),
      loadAllWeeks(),
    ]);

    const runtimeChars: RuntimeCharacterAsset[] = await Promise.all(
      charRecords.map(async (rec) => {
        let imageUrl: string | undefined;
        let imageEl: HTMLImageElement | undefined;
        if (rec.imageBlob) {
          imageUrl = URL.createObjectURL(rec.imageBlob);
          imageEl = await loadHtmlImage(imageUrl);
        }
        return {
          id: rec.id,
          name: rec.name,
          data: rec.data,
          atlasKind: 'sparrow',
          atlasData: rec.atlasData,
          imageUrl,
          imageEl,
          hasAtlas: Boolean(rec.hasAtlas && rec.atlasData && imageEl),
          xmlText: rec.xmlText,
          atlasXmlText: rec.atlasXmlText,
        };
      }),
    );

    const runtimeStages: RuntimeStageAsset[] = await Promise.all(
      stageRecords.map(async (rec) => {
        const spriteUrls: Record<string, string> = {};
        const spriteImages: Record<string, HTMLImageElement> = {};
        const spriteAtlases: Record<string, SparrowAtlas> = {};

        for (const [key, blob] of Object.entries(rec.sprites || {})) {
          const url = URL.createObjectURL(blob);
          spriteUrls[key] = url;
          spriteImages[key] = await loadHtmlImage(url);
        }
        for (const [key, xml] of Object.entries(rec.spriteAtlases || {})) {
          try {
            spriteAtlases[key] = parseSparrowXml(xml);
          } catch {
            // ignore invalid optional prop atlas
          }
        }
        return {
          id: rec.id,
          name: rec.name,
          data: rec.data,
          spriteUrls,
          spriteImages,
          spriteAtlases,
          xmlText: rec.xmlText,
        };
      }),
    );

    const runtimeWeeks: RuntimeWeekAsset[] = weekRecords.map((rec) => ({
      id: rec.id,
      name: rec.name,
      data: rec.data,
      bannerUrl: rec.bannerBlob ? URL.createObjectURL(rec.bannerBlob) : undefined,
      xmlText: rec.xmlText,
    }));

    setCharacters([...builtinChars, ...runtimeChars]);
    setStages(runtimeStages);
    setXmlWeeks(runtimeWeeks);
  }, []);

  const hydrateModSongs = useCallback(async () => {
    const records = await loadAllModsFromDB();
    const entries: SongEntry[] = records.map((rec) => {
      const hasCover = Boolean(rec.audio?.coverBlob);
      const coverUrl = hasCover
        ? URL.createObjectURL(rec.audio.coverBlob!)
        : COVER_DEMO_TRACK;
      const stageBgUrl = !rec.boundStageId && hasCover
        ? coverUrl
        : rec.stageBackgroundUrl || STAGE_NEON_ALLEY_BG;
      return {
        id: rec.id,
        source: 'mod',
        meta: rec.meta,
        charts: rec.charts,
        events: rec.events,
        stageBackgroundUrl: stageBgUrl,
        coverArtUrl: coverUrl,
        accentColor: rec.accentColor || rec.meta.color || '#F5A623',
        description: rec.description,
        importedAt: rec.importedAt,
        boundStageId: rec.boundStageId,
        boundOpponentCharId: rec.boundOpponentCharId,
        boundPlayerCharId: rec.boundPlayerCharId,
        boundGfCharId: rec.boundGfCharId,
        scriptSource: rec.scriptSource,
        scriptName: rec.scriptName,
        skippedHxScripts: rec.skippedHxScripts,
        importReport: rec.importReport,
        audioInfo: rec.audioInfo,
      };
    });
    setImportedMods(entries);
  }, []);

  const hydrateAllLibrary = useCallback(async () => {
    await Promise.all([hydrateModSongs(), hydrateXmlAssets()]);
  }, [hydrateModSongs, hydrateXmlAssets]);

  // Hydrate persisted mods & XML assets from IndexedDB on boot
  useEffect(() => {
    hydrateAllLibrary();
  }, [hydrateAllLibrary]);

  const allSongs = useMemo(() => [...BUILTIN_SONGS, ...importedMods], [importedMods]);
  const activeOpponentChar = useMemo(
    () => characters.find((c) => c.id === activeOpponentCharId) || null,
    [characters, activeOpponentCharId],
  );
  const activePlayerChar = useMemo(
    () => characters.find((c) => c.id === activePlayerCharId) || null,
    [characters, activePlayerCharId],
  );
  const activeGfChar = useMemo(
    () => characters.find((c) => c.id === activeGfCharId) || null,
    [characters, activeGfCharId],
  );
  const activeStage = useMemo(
    () => stages.find((s) => s.id === activeStageId) || null,
    [stages, activeStageId],
  );

  const handleOptionsChange = useCallback((next: EngineOptions) => {
    setOptions(next);
    saveOptions(next);
  }, []);

  const launchSong = useCallback(
    (
      song: SongEntry,
      difficulty: string,
      returnTo: PlaySessionConfig['returnTo'],
      weekQueue?: { song: SongEntry; difficulty: string }[],
      weekIndex?: number,
    ) => {
      const avail = Object.keys(song.charts);
      const effectiveDiff = song.charts[difficulty]
        ? difficulty
        : song.charts.hard
          ? 'hard'
          : avail[0];
      const chart = song.charts[effectiveDiff];
      if (!chart) return;

      sharedAudioEngine.unlock();
      setActiveSession({
        song,
        difficulty: effectiveDiff,
        chart,
        returnTo,
        weekQueue,
        weekIndex,
      });
      setOptionsReturnToGame(false);
      setScreen('PLAYING');
    },
    [],
  );

  const handleQuickPlay = useCallback(() => {
    launchSong(BUILTIN_SONGS[0], 'normal', 'MAIN_MENU');
  }, [launchSong]);

  const handlePlayWeek = useCallback(
    (weekSongs: SongEntry[], difficulty: string) => {
      if (weekSongs.length === 0) return;
      const queue = weekSongs.map((s) => ({
        song: s,
        difficulty: s.charts[difficulty] ? difficulty : Object.keys(s.charts)[0] || 'hard',
      }));
      launchSong(queue[0].song, queue[0].difficulty, 'STORY_MODE', queue, 0);
    },
    [launchSong],
  );

  const handleNextWeekSong = useCallback(() => {
    if (!activeSession?.weekQueue || activeSession.weekIndex === undefined) return;
    const nextIdx = activeSession.weekIndex + 1;
    if (nextIdx >= activeSession.weekQueue.length) {
      setScreen('STORY_MODE');
      setActiveSession(null);
      return;
    }
    const next = activeSession.weekQueue[nextIdx];
    launchSong(next.song, next.difficulty, 'STORY_MODE', activeSession.weekQueue, nextIdx);
  }, [activeSession, launchSong]);

  const handleDeleteMod = useCallback(async (songId: string) => {
    await deleteModFromDB(songId);
    setImportedMods((prev) => prev.filter((m) => m.id !== songId));
    sharedAudioEngine.playMenuSfx('cancel');
  }, []);

  const hasNextWeekSong =
    Boolean(activeSession?.weekQueue) &&
    activeSession?.weekIndex !== undefined &&
    activeSession.weekIndex + 1 < (activeSession.weekQueue?.length || 0);

  if (screen === 'TITLE' || screen === 'MAIN_MENU') {
    return (
      <TitleAndMainMenu
        mode={screen}
        modCount={importedMods.length}
        gfChar={activeGfChar}
        onEnterMenu={() => setScreen('MAIN_MENU')}
        onNavigate={(next) => {
          setOptionsReturnToGame(false);
          setOptionsInitialCategory(null);
          setScreen(next);
        }}
        onQuickPlay={handleQuickPlay}
      />
    );
  }

  if (screen === 'PLAYING' && activeSession) {
    const song = activeSession.song;
    const resolvedOpponent =
      (song.boundOpponentCharId ? characters.find((c) => c.id === song.boundOpponentCharId) : undefined) ||
      activeOpponentChar;
    const resolvedPlayer =
      (song.boundPlayerCharId ? characters.find((c) => c.id === song.boundPlayerCharId) : undefined) ||
      activePlayerChar;
    const resolvedGf =
      (song.boundGfCharId ? characters.find((c) => c.id === song.boundGfCharId) : undefined) ||
      activeGfChar;
    const resolvedStage =
      (song.boundStageId ? stages.find((st) => st.id === song.boundStageId) : undefined) ||
      activeStage;

    return (
      <GameplayCanvas
        session={activeSession}
        options={options}
        opponentChar={resolvedOpponent}
        playerChar={resolvedPlayer}
        gfChar={resolvedGf}
        customStage={resolvedStage}
        allCharacters={characters}
        onExit={(target) => {
          sharedAudioEngine.stop();
          setActiveSession(null);
          setScreen(target);
        }}
        onOpenOptions={(category) => {
          sharedAudioEngine.stop();
          setOptionsInitialCategory(category || null);
          setOptionsReturnToGame(true);
          setScreen('OPTIONS');
        }}
        onNextWeekSong={hasNextWeekSong ? handleNextWeekSong : undefined}
        onScoreSaved={() => setScores(loadScores())}
      />
    );
  }

  if (screen === 'STORY_MODE') {
    return (
      <StoryModeView
        songs={allSongs}
        xmlWeeks={xmlWeeks}
        scores={scores}
        onPlayWeek={handlePlayWeek}
        onBack={() => setScreen('MAIN_MENU')}
      />
    );
  }

  if (screen === 'FREEPLAY') {
    return (
      <FreeplayView
        songs={allSongs}
        scores={scores}
        options={options}
        onToggleOpponentMode={() =>
          handleOptionsChange({ ...options, opponentMode: !options.opponentMode })
        }
        onPlaySong={(song, diff) => launchSong(song, diff, 'FREEPLAY')}
        onDeleteMod={handleDeleteMod}
        onBack={() => setScreen('MAIN_MENU')}
      />
    );
  }

  if (screen === 'CREDITS') {
    return <CreditsView onBack={() => setScreen('MAIN_MENU')} />;
  }

  if (screen === 'OPTIONS') {
    return (
      <OptionsView
        options={options}
        initialCategory={optionsInitialCategory}
        onChange={handleOptionsChange}
        returnLabel={optionsReturnToGame && activeSession ? 'Return to Game' : 'Main Menu'}
        onBack={() => {
          setOptionsInitialCategory(null);
          if (optionsReturnToGame && activeSession) {
            setOptionsReturnToGame(false);
            setScreen('PLAYING');
          } else {
            setScreen('MAIN_MENU');
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0E1015] text-[#F3F4F6]">
      <TopBar
        activeScreen={screen}
        onNavigate={(next) => {
          setOptionsReturnToGame(false);
          setOptionsInitialCategory(null);
          setScreen(next);
        }}
        onQuickPlay={handleQuickPlay}
      />

      {screen === 'MODS' && (
        <ModImporterView
          allSongs={allSongs}
          installedMods={importedMods}
          onModImported={(entry) => setImportedMods((prev) => [entry, ...prev])}
          onDeleteMod={handleDeleteMod}
          onPlaySong={(song, diff) => launchSong(song, diff, 'MODS')}
          characters={characters}
          stages={stages}
          weeks={xmlWeeks}
          activeOpponentCharId={activeOpponentCharId}
          activePlayerCharId={activePlayerCharId}
          activeGfCharId={activeGfCharId}
          activeStageId={activeStageId}
          onAssignOpponent={setActiveOpponentCharId}
          onAssignPlayer={setActivePlayerCharId}
          onAssignGf={setActiveGfCharId}
          onAssignStage={setActiveStageId}
          onAssetsChanged={hydrateXmlAssets}
          onZipImported={hydrateAllLibrary}
        />
      )}

      {screen === 'EDITORS' && (
        <EditorsStubView
          songs={allSongs}
          editorDraft={editorDraft}
          onEditorDraftChange={setEditorDraft}
          onPlaytestChart={(song, diff, chart, draft) => {
            setEditorDraft(draft);
            sharedAudioEngine.unlock();
            setActiveSession({
              song,
              difficulty: diff,
              chart,
              returnTo: 'EDITORS',
            });
            setOptionsReturnToGame(false);
            setScreen('PLAYING');
          }}
          characters={characters}
          stages={stages}
          weeks={xmlWeeks}
          activeOpponentCharId={activeOpponentCharId}
          activePlayerCharId={activePlayerCharId}
          activeGfCharId={activeGfCharId}
          activeStageId={activeStageId}
          onAssignOpponent={setActiveOpponentCharId}
          onAssignPlayer={setActivePlayerCharId}
          onAssignGf={setActiveGfCharId}
          onAssignStage={setActiveStageId}
          onAssetsChanged={hydrateXmlAssets}
        />
      )}
    </div>
  );
}

export default App;
