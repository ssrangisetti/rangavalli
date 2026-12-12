import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FolderOpen,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { FloorThemeId, MugguComponent, MugguDesign } from '../types/muggu';
import { formatGridLabel } from '../utils/geometry';
import { ComponentThumbnail, MugguPreviewSvg } from './MugguRenderer';

interface GalleryViewProps {
  components: MugguComponent[];
  muggulu: MugguDesign[];
  floorTheme: FloorThemeId;
  onUseComponent: (componentId: string) => void;
  onEditComponent: (comp: MugguComponent) => void;
  onDeleteComponent: (id: string) => void;
  onShareComponent: (comp: MugguComponent) => void;
  onOpenMuggu: (design: MugguDesign) => void;
  onDeleteMuggu: (id: string) => void;
  onShareMuggu: (design: MugguDesign) => void;
  onDownloadMugguJson: (design: MugguDesign) => void;
  onOpenImportModal: () => void;
  onCreateComponent: () => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  components,
  muggulu,
  floorTheme,
  onUseComponent,
  onEditComponent,
  onDeleteComponent,
  onShareComponent,
  onOpenMuggu,
  onDeleteMuggu,
  onShareMuggu,
  onDownloadMugguJson,
  onOpenImportModal,
  onCreateComponent,
}) => {
  const [subTab, setSubTab] = useState<'muggulu' | 'components'>('muggulu');
  const [query, setQuery] = useState('');

  const filteredMuggulu = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return muggulu;
    return muggulu.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q)
    );
  }, [muggulu, query]);

  const filteredComponents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return components;
    return components.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.indicName?.toLowerCase().includes(q) ?? false) ||
        c.category.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q)) ||
        c.author.toLowerCase().includes(q)
    );
  }, [components, query]);

  return (
    <div className="gallery-page">
      <div className="gallery-hero">
        <div>
          <h2>Gallery &amp; Shared Library</h2>
          <p>
            Explore curated Chukkala Muggulu &amp; reusable components, remix any design in the studio, or share yours via stateless links.
          </p>
        </div>
        <div className="gallery-hero-actions">
          <button className="btn-secondary" onClick={onOpenImportModal}>
            <Upload size={15} /> Import Link / JSON
          </button>
          <button className="btn-primary" onClick={onCreateComponent}>
            <Plus size={15} /> New Component
          </button>
        </div>
      </div>

      <div className="gallery-toolbar">
        <div className="segmented-row">
          <button
            className={`seg-btn ${subTab === 'muggulu' ? 'active' : ''}`}
            onClick={() => setSubTab('muggulu')}
          >
            <Sparkles size={14} /> Complete Muggulu ({muggulu.length})
          </button>
          <button
            className={`seg-btn ${subTab === 'components' ? 'active' : ''}`}
            onClick={() => setSubTab('components')}
          >
            Composable Components ({components.length})
          </button>
        </div>

        <div className="search-input-wrap gallery-search">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              subTab === 'muggulu'
                ? 'Search muggulu by name or style...'
                : 'Search components by name, tag, or Telugu name...'
            }
          />
        </div>
      </div>

      {subTab === 'muggulu' ? (
        <div className="gallery-grid-muggulu">
          {filteredMuggulu.map((m) => (
            <article key={m.id} className="gallery-muggu-card">
              <div className="gallery-muggu-preview" onClick={() => onOpenMuggu(m)}>
                <MugguPreviewSvg
                  design={m}
                  components={components}
                  size="100%"
                  idPrefix={`gal_${m.id}`}
                />
                {!m.builtIn && <span className="gallery-pill-badge">Saved</span>}
              </div>
              <div className="gallery-card-body">
                <div className="gallery-card-head">
                  <h4>{m.name}</h4>
                  <span className="meta-chip">{formatGridLabel(m)}</span>
                </div>
                <p className="gallery-card-desc">{m.description}</p>
                <div className="gallery-card-meta-row">
                  <span>By {m.author}</span>
                  <span>{m.placements.length} components</span>
                </div>
                <div className="gallery-card-actions">
                  <button
                    className="btn-primary-sm"
                    onClick={() => onOpenMuggu(m)}
                  >
                    <FolderOpen size={13} /> Open &amp; Remix
                  </button>
                  <button
                    className="btn-ghost-sm"
                    onClick={() => onShareMuggu(m)}
                    title="Copy shareable link"
                  >
                    <Share2 size={13} /> Share
                  </button>
                  <button
                    className="btn-icon-xs"
                    onClick={() => onDownloadMugguJson(m)}
                    title="Export JSON"
                  >
                    <Download size={13} />
                  </button>
                  {!m.builtIn && (
                    <button
                      className="btn-icon-xs danger"
                      onClick={() => onDeleteMuggu(m.id)}
                      title="Delete saved muggu"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="gallery-grid-components">
          {filteredComponents.map((c) => (
            <article key={c.id} className="gallery-comp-card">
              <div
                className="gallery-comp-thumb"
                onClick={() => onUseComponent(c.id)}
              >
                <ComponentThumbnail
                  component={c}
                  themeId={floorTheme}
                  size={132}
                />
                {!c.builtIn && <span className="gallery-pill-badge">Custom</span>}
              </div>
              <div className="gallery-card-body">
                <div className="gallery-card-head">
                  <div>
                    <h4>{c.name}</h4>
                    {c.indicName && <span className="indic-sub">{c.indicName}</span>}
                  </div>
                  <span className="meta-chip">{c.category}</span>
                </div>
                <p className="gallery-card-desc">{c.description}</p>
                <div className="tag-row">
                  {c.tags.slice(0, 4).map((t) => (
                    <span key={t} className="tag-chip">
                      #{t}
                    </span>
                  ))}
                </div>
                <div className="gallery-card-actions">
                  <button
                    className="btn-primary-sm"
                    onClick={() => onUseComponent(c.id)}
                  >
                    Use in Muggu
                  </button>
                  <button
                    className="btn-ghost-sm"
                    onClick={() => onEditComponent(c)}
                  >
                    <Edit3 size={13} /> {c.builtIn ? 'Fork' : 'Edit'}
                  </button>
                  <button
                    className="btn-icon-xs"
                    onClick={() => onShareComponent(c)}
                    title="Share Component Link"
                  >
                    <Share2 size={13} />
                  </button>
                  {!c.builtIn && (
                    <button
                      className="btn-icon-xs danger"
                      onClick={() => onDeleteComponent(c.id)}
                      title="Delete Component"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
