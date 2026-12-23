import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Compass,
  FilePlus2,
  Flower2,
  PenTool,
  Upload,
} from 'lucide-react';
import { BUILTIN_COMPONENTS, BUILTIN_MUGGULU } from './data/builtInLibrary';
import type {
  DirectStroke,
  MugguComponent,
  MugguDesign,
  ReferenceUnderlay,
  SharePayloadV1,
} from './types/muggu';
import { downloadTextFile } from './utils/exportArtwork';
import { getStrokesBounds, uid } from './utils/geometry';
import {
  clearShareFromLocation,
  decodeShareInput,
  extractShareFromLocation,
} from './utils/shareCodec';
import {
  loadActiveDraft,
  loadCustomComponents,
  loadSavedMuggulu,
  saveActiveDraft,
  saveCustomComponents,
  saveSavedMuggulu,
} from './utils/storage';
import { ComponentBuilder } from './components/ComponentBuilder';
import { GalleryView } from './components/GalleryView';
import { MugguStudio } from './components/MugguStudio';
import { ShareModal } from './components/ShareModal';

type WorkspaceTab = 'studio' | 'builder' | 'gallery';

function createBlankMuggu(): MugguDesign {
  return {
    id: uid('muggu'),
    name: 'My Chukkala Muggu',
    author: 'Artist',
    description: 'Custom composable Chukkala Muggu.',
    gridType: 'straight',
    gridSize: 9,
    floorTheme: 'kavi',
    chalkTexture: true,
    showDots: true,
    showAxes: false,
    placements: [],
    directStrokes: [],
    builtIn: false,
    createdAt: Date.now(),
  };
}

interface DesignHistoryState {
  present: MugguDesign;
  past: MugguDesign[];
  future: MugguDesign[];
}

export function App() {
  const [tab, setTab] = useState<WorkspaceTab>('studio');
  const [customComponents, setCustomComponents] = useState<MugguComponent[]>(() =>
    loadCustomComponents()
  );
  const [savedMuggulu, setSavedMuggulu] = useState<MugguDesign[]>(() =>
    loadSavedMuggulu()
  );
  const [history, setHistory] = useState<DesignHistoryState>(() => ({
    present: loadActiveDraft() ?? BUILTIN_MUGGULU[0],
    past: [],
    future: [],
  }));
  const design = history.present;
  const past = history.past;
  const future = history.future;

  const [activeStampComponentId, setActiveStampComponentId] = useState<string | null>(
    null
  );
  const [builderTarget, setBuilderTarget] = useState<MugguComponent | null>(null);
  const [builderUnderlay, setBuilderUnderlay] = useState<ReferenceUnderlay | null>(null);

  // Share / Import modal state
  const [modalState, setModalState] = useState<{
    mode: 'share' | 'import';
    payload: SharePayloadV1 | null;
  } | null>(null);

  const allComponents = useMemo(() => {
    const customIds = new Set(customComponents.map((c) => c.id));
    return [
      ...customComponents,
      ...BUILTIN_COMPONENTS.filter((b) => !customIds.has(b.id)),
    ];
  }, [customComponents]);

  const allMuggulu = useMemo(() => {
    const savedIds = new Set(savedMuggulu.map((s) => s.id));
    return [
      ...savedMuggulu,
      ...BUILTIN_MUGGULU.filter((b) => !savedIds.has(b.id)),
    ];
  }, [savedMuggulu]);

  // Persist to localStorage
  useEffect(() => {
    saveCustomComponents(customComponents);
  }, [customComponents]);

  useEffect(() => {
    saveSavedMuggulu(savedMuggulu);
  }, [savedMuggulu]);

  useEffect(() => {
    saveActiveDraft(design);
  }, [design]);

  // Detect stateless `#share=...` URLs on mount and hashchange
  useEffect(() => {
    const checkHash = async () => {
      const token = extractShareFromLocation();
      if (!token) return;
      try {
        const parsed = await decodeShareInput(`#share=${token}`);
        setModalState({ mode: 'import', payload: parsed });
      } catch {
        // Ignore malformed hashes
      }
    };
    void checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  const handleChangeDesign = useCallback(
    (updater: (prev: MugguDesign) => MugguDesign, recordHistory = true) => {
      setHistory((h) => {
        const next = updater(h.present);
        if (!recordHistory) {
          return { ...h, present: next };
        }
        return {
          present: next,
          past: [...h.past.slice(-30), h.present],
          future: [],
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        present: previous,
        past: h.past.slice(0, -1),
        future: [h.present, ...h.future.slice(0, 30)],
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        present: next,
        past: [...h.past.slice(-30), h.present],
        future: h.future.slice(1),
      };
    });
  }, []);

  const handleSaveComponent = (comp: MugguComponent, openInStudio: boolean) => {
    const clean: MugguComponent = { ...comp, builtIn: false };
    setCustomComponents((prev) => {
      const idx = prev.findIndex((c) => c.id === clean.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = clean;
        return next;
      }
      return [clean, ...prev];
    });
    if (openInStudio) {
      setActiveStampComponentId(clean.id);
      setTab('studio');
    }
  };

  const handleDeleteComponent = (id: string) => {
    setCustomComponents((prev) => prev.filter((c) => c.id !== id));
    if (activeStampComponentId === id) {
      setActiveStampComponentId(null);
    }
  };

  const buildMugguSharePayload = (target: MugguDesign): SharePayloadV1 => {
    // Collect any referenced custom (non-builtIn) components, including per-corner slot overrides!
    const usedIds = new Set<string>();
    for (const pl of target.placements) {
      usedIds.add(pl.componentId);
      if (pl.slotOverrides) {
        for (const ov of Object.values(pl.slotOverrides)) {
          if (ov.componentId) usedIds.add(ov.componentId);
        }
      }
    }
    const bundledComponents = customComponents.filter((c) => usedIds.has(c.id));
    return {
      v: 1,
      kind: 'muggu',
      muggu: { ...target, builtIn: false },
      bundledComponents: bundledComponents.length > 0 ? bundledComponents : undefined,
    };
  };

  const handleShareComponent = (comp: MugguComponent) => {
    setModalState({
      mode: 'share',
      payload: {
        v: 1,
        kind: 'component',
        component: { ...comp, builtIn: false },
      },
    });
  };

  const handleShareMuggu = (target: MugguDesign) => {
    setModalState({
      mode: 'share',
      payload: buildMugguSharePayload(target),
    });
  };

  const handleSaveMugguToGallery = (target: MugguDesign) => {
    const copy: MugguDesign = {
      ...target,
      id: target.builtIn ? uid('muggu') : target.id,
      builtIn: false,
      createdAt: Date.now(),
    };
    setSavedMuggulu((prev) => {
      const idx = prev.findIndex((m) => m.id === copy.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = copy;
        return next;
      }
      return [copy, ...prev];
    });
    if (target.builtIn) {
      setHistory((h) => ({ ...h, present: copy }));
    }
  };

  const handleConfirmImport = (payload: SharePayloadV1, openImmediately: boolean) => {
    if (payload.kind === 'component' && payload.component) {
      const isBuiltInCompCollision = BUILTIN_COMPONENTS.some(
        (b) => b.id === payload.component!.id
      );
      const imported: MugguComponent = {
        ...payload.component,
        id: !payload.component.id || isBuiltInCompCollision ? uid('comp') : payload.component.id,
        builtIn: false,
      };
      setCustomComponents((prev) => [
        imported,
        ...prev.filter((c) => c.id !== imported.id),
      ]);
      if (openImmediately) {
        setActiveStampComponentId(imported.id);
        setTab('studio');
      }
    } else if (payload.kind === 'muggu' && payload.muggu) {
      if (payload.bundledComponents?.length) {
        setCustomComponents((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          for (const bc of payload.bundledComponents!) {
            if (!BUILTIN_COMPONENTS.some((b) => b.id === bc.id)) {
              map.set(bc.id, { ...bc, builtIn: false });
            }
          }
          return Array.from(map.values());
        });
      }
      const isBuiltInCollision = BUILTIN_MUGGULU.some((b) => b.id === payload.muggu!.id);
      const importedDesign: MugguDesign = {
        ...payload.muggu,
        id: !payload.muggu.id || isBuiltInCollision ? uid('muggu') : payload.muggu.id,
        builtIn: false,
      };
      setSavedMuggulu((prev) => [
        importedDesign,
        ...prev.filter((m) => m.id !== importedDesign.id),
      ]);
      if (openImmediately) {
        handleChangeDesign(() => importedDesign, true);
        setTab('studio');
      }
    }

    clearShareFromLocation();
    setModalState(null);
  };

  const handleExtractDirectStrokes = (directStrokes: DirectStroke[]) => {
    if (directStrokes.length === 0) return;
    const rawStrokes = directStrokes.map((ds) => ds.stroke);
    const bounds = getStrokesBounds(rawStrokes);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const spanX = Math.max(3, Math.min(15, Math.ceil(bounds.maxX - bounds.minX) + 1));
    const spanY = Math.max(3, Math.min(15, Math.ceil(bounds.maxY - bounds.minY) + 1));
    const centered = rawStrokes.map((s) => ({
      ...s,
      id: uid('st'),
      points: s.points.map((p) => ({
        x: Number((p.x - cx).toFixed(3)),
        y: Number((p.y - cy).toFixed(3)),
      })),
    }));
    const newComp: MugguComponent = {
      id: uid('comp'),
      name: `${design.name} Motif`,
      category: 'custom',
      description: 'Extracted from freehand chalk strokes in Muggu Studio.',
      author: design.author || 'Artist',
      tags: ['freehand', 'custom'],
      gridRadius: Math.max(1, Math.ceil(Math.max(spanX - 1, spanY - 1) / 2)),
      gridCols: spanX,
      gridRows: spanY,
      defaultSymmetry: 'cyclic-4',
      strokes: centered,
      builtIn: false,
      createdAt: Date.now(),
    };
    setBuilderTarget(newComp);
    setTab('builder');
  };

  return (
    <div className="app-shell">
      <header className="top-nav">
        <button
          type="button"
          className="brand-block"
          onClick={() => setTab('studio')}
        >
          <div className="brand-emblem">
            <Flower2 size={20} />
          </div>
          <div className="brand-text">
            <h1>Chukkala Muggulu</h1>
            <span className="brand-sub">చుక్కల ముగ్గులు • రంగవల్లి Studio</span>
          </div>
        </button>

        <nav className="workspace-tabs" aria-label="Workspaces">
          <button
            className={`nav-tab ${tab === 'studio' ? 'active' : ''}`}
            onClick={() => setTab('studio')}
          >
            <Flower2 size={15} /> Muggu Studio
          </button>
          <button
            className={`nav-tab ${tab === 'builder' ? 'active' : ''}`}
            onClick={() => setTab('builder')}
          >
            <PenTool size={15} /> Component Builder
          </button>
          <button
            className={`nav-tab ${tab === 'gallery' ? 'active' : ''}`}
            onClick={() => setTab('gallery')}
          >
            <Compass size={15} /> Gallery &amp; Library
          </button>
        </nav>

        <div className="nav-actions">
          <button
            className="btn-ghost-sm"
            onClick={() => {
              handleChangeDesign(() => createBlankMuggu(), true);
              setTab('studio');
            }}
            title="Start a blank Muggu"
          >
            <FilePlus2 size={14} /> New Muggu
          </button>
          <button
            className="btn-secondary-sm"
            onClick={() => setModalState({ mode: 'import', payload: null })}
          >
            <Upload size={14} /> Import
          </button>
        </div>
      </header>

      <main className="app-main">
        {tab === 'studio' && (
          <MugguStudio
            design={design}
            components={allComponents}
            activeStampComponentId={activeStampComponentId}
            onSelectStampComponent={setActiveStampComponentId}
            onChangeDesign={handleChangeDesign}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCreateComponent={() => {
              setBuilderTarget(null);
              setTab('builder');
            }}
            onEditComponent={(comp) => {
              setBuilderTarget(comp);
              setTab('builder');
            }}
            onShareComponent={handleShareComponent}
            onShareMuggu={handleShareMuggu}
            onSaveMugguToGallery={handleSaveMugguToGallery}
            onExtractDirectStrokesAsComponent={handleExtractDirectStrokes}
          />
        )}

        {tab === 'builder' && (
          <ComponentBuilder
            initialComponent={builderTarget}
            floorTheme={design.floorTheme}
            underlay={builderUnderlay}
            onChangeUnderlay={setBuilderUnderlay}
            onSaveComponent={handleSaveComponent}
            onShareComponent={handleShareComponent}
            onDownloadComponentJson={(comp) => {
              const safe = comp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
              downloadTextFile(
                `${safe}.component.json`,
                JSON.stringify({ v: 1, kind: 'component', component: comp }, null, 2)
              );
            }}
          />
        )}

        {tab === 'gallery' && (
          <GalleryView
            components={allComponents}
            muggulu={allMuggulu}
            floorTheme={design.floorTheme}
            onUseComponent={(id) => {
              setActiveStampComponentId(id);
              setTab('studio');
            }}
            onEditComponent={(comp) => {
              setBuilderTarget(comp);
              setTab('builder');
            }}
            onDeleteComponent={handleDeleteComponent}
            onShareComponent={handleShareComponent}
            onOpenMuggu={(m) => {
              handleChangeDesign(
                () => ({
                  ...m,
                  placements: m.placements.map((pl) => ({
                    ...pl,
                    slotOverrides: pl.slotOverrides ? { ...pl.slotOverrides } : undefined,
                  })),
                  directStrokes: [...m.directStrokes],
                }),
                true
              );
              setTab('studio');
            }}
            onDeleteMuggu={(id) =>
              setSavedMuggulu((prev) => prev.filter((m) => m.id !== id))
            }
            onShareMuggu={handleShareMuggu}
            onDownloadMugguJson={(m) => {
              const safe = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
              downloadTextFile(
                `${safe}.muggu.json`,
                JSON.stringify(buildMugguSharePayload(m), null, 2)
              );
            }}
            onOpenImportModal={() => setModalState({ mode: 'import', payload: null })}
            onCreateComponent={() => {
              setBuilderTarget(null);
              setTab('builder');
            }}
          />
        )}
      </main>

      {modalState && (
        <ShareModal
          mode={modalState.mode}
          payload={modalState.payload}
          allComponents={allComponents}
          floorTheme={design.floorTheme}
          onClose={() => {
            clearShareFromLocation();
            setModalState(null);
          }}
          onConfirmImport={handleConfirmImport}
        />
      )}
    </div>
  );
}

export default App;
