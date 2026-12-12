import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileUp,
  Link2,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  FloorThemeId,
  MugguComponent,
  SharePayloadV1,
} from '../types/muggu';
import { downloadTextFile } from '../utils/exportArtwork';
import { buildShareUrl, decodeShareInput } from '../utils/shareCodec';
import { ComponentThumbnail, MugguPreviewSvg } from './MugguRenderer';

interface ShareModalProps {
  mode: 'share' | 'import';
  payload: SharePayloadV1 | null;
  allComponents: MugguComponent[];
  floorTheme: FloorThemeId;
  onClose: () => void;
  onConfirmImport: (payload: SharePayloadV1, openImmediately: boolean) => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  mode,
  payload,
  allComponents,
  floorTheme,
  onClose,
  onConfirmImport,
}) => {
  const [shareUrl, setShareUrl] = useState('');
  const [shareCode, setShareCode] = useState('');
  const [copiedField, setCopiedField] = useState<'url' | 'code' | null>(null);

  // Import state
  const [importText, setImportText] = useState('');
  const [decoded, setDecoded] = useState<SharePayloadV1 | null>(
    mode === 'import' ? payload : null
  );
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, [onClose]);

  useEffect(() => {
    if (mode === 'share' && payload) {
      let active = true;
      buildShareUrl(payload)
        .then(({ url, code }) => {
          if (!active) return;
          setShareUrl(url);
          setShareCode(code);
        })
        .catch(() => {
          if (!active) return;
          setShareUrl('');
        });
      return () => {
        active = false;
      };
    }
    if (mode === 'import') {
      setImportText('');
      setDecoded(payload);
      setDecodeError(null);
    }
  }, [mode, payload]);

  const handleCopy = async (text: string, which: 'url' | 'code') => {
    if (!text) return;
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      // Fallback for non-HTTPS LAN origins (e.g. http://192.168.x.x on mobile)
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }

    if (copied) {
      setCopiedField(which);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedField(null), 2000);
    }
  };

  const handleParseImport = async (raw: string) => {
    setImportText(raw);
    if (!raw.trim()) {
      setDecoded(null);
      setDecodeError(null);
      return;
    }
    try {
      const parsed = await decodeShareInput(raw);
      setDecoded(parsed);
      setDecodeError(null);
    } catch (err) {
      setDecoded(null);
      setDecodeError(
        err instanceof Error ? err.message : 'Could not decode share link or JSON'
      );
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void handleParseImport(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const previewComponents = React.useMemo(() => {
    const target = mode === 'share' ? payload : decoded;
    if (!target?.bundledComponents?.length) return allComponents;
    const map = new Map(allComponents.map((c) => [c.id, c]));
    for (const c of target.bundledComponents) {
      map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [allComponents, mode, payload, decoded]);

  const activePreview = mode === 'share' ? payload : decoded;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            {mode === 'share' ? <Share2 size={18} /> : <Sparkles size={18} />}
            <h3>
              {mode === 'share'
                ? payload?.kind === 'component'
                  ? 'Share Muggu Component'
                  : 'Share Complete Muggu'
                : 'Import Shared Component or Muggu'}
            </h3>
          </div>
          <button className="btn-icon-xs" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {mode === 'import' && !payload && (
            <div className="import-input-section">
              <label className="field-label">
                <span>Paste Shareable Link, Share Code, or JSON</span>
                <textarea
                  rows={3}
                  value={importText}
                  onChange={(e) => void handleParseImport(e.target.value)}
                  placeholder="https://...#share=z.eJx...  or  z.eJx...  or  { ... }"
                />
              </label>
              <div className="file-upload-row">
                <label className="btn-secondary file-btn">
                  <FileUp size={14} /> Upload .json file
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    hidden
                  />
                </label>
                {decodeError && <span className="error-text">{decodeError}</span>}
              </div>
            </div>
          )}

          {activePreview && (
            <div className="share-preview-box">
              <div className="share-preview-visual">
                {activePreview.kind === 'component' && activePreview.component ? (
                  <ComponentThumbnail
                    component={activePreview.component}
                    themeId={floorTheme}
                    size={156}
                  />
                ) : activePreview.kind === 'muggu' && activePreview.muggu ? (
                  <MugguPreviewSvg
                    design={activePreview.muggu}
                    components={previewComponents}
                    size={168}
                    idPrefix="share_prev"
                  />
                ) : null}
              </div>

              <div className="share-preview-info">
                <span className="meta-chip">
                  {activePreview.kind === 'component' ? 'Reusable Component' : 'Complete Muggu'}
                </span>
                <h4>
                  {activePreview.kind === 'component'
                    ? activePreview.component?.name
                    : activePreview.muggu?.name}
                </h4>
                <p>
                  {activePreview.kind === 'component'
                    ? activePreview.component?.description
                    : activePreview.muggu?.description}
                </p>
                <div className="share-meta-lines">
                  <span>
                    Author:{' '}
                    <strong>
                      {activePreview.kind === 'component'
                        ? activePreview.component?.author
                        : activePreview.muggu?.author}
                    </strong>
                  </span>
                  {activePreview.bundledComponents &&
                    activePreview.bundledComponents.length > 0 && (
                      <span className="bundle-note">
                        Includes {activePreview.bundledComponents.length} custom component
                        {activePreview.bundledComponents.length === 1 ? '' : 's'} bundled inside link!
                      </span>
                    )}
                </div>
              </div>
            </div>
          )}

          {mode === 'share' && payload && (
            <div className="share-links-section">
              <div className="stateless-banner">
                <Link2 size={14} />
                <span>
                  <strong>100% Stateless Link</strong> — Everything is compressed directly into the URL ({shareCode.length} chars). Works directly on GitHub Pages with no server!
                </span>
              </div>

              <label className="field-label">
                <span>Shareable URL</span>
                <div className="copy-input-row">
                  <input type="text" readOnly value={shareUrl} />
                  <button
                    className="btn-primary-sm"
                    onClick={() => void handleCopy(shareUrl, 'url')}
                  >
                    {copiedField === 'url' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedField === 'url' ? 'Copied!' : 'Copy Link'}
                  </button>
                </div>
              </label>

              <label className="field-label">
                <span>Compact Share Code (for chat / WhatsApp)</span>
                <div className="copy-input-row">
                  <input type="text" readOnly value={shareCode} />
                  <button
                    className="btn-secondary-sm"
                    onClick={() => void handleCopy(shareCode, 'code')}
                  >
                    {copiedField === 'code' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedField === 'code' ? 'Copied' : 'Copy Code'}
                  </button>
                </div>
              </label>

              <div className="modal-footer-row">
                <button
                  className="btn-ghost-sm"
                  onClick={() => {
                    const baseName =
                      payload.kind === 'component'
                        ? payload.component?.name ?? 'component'
                        : payload.muggu?.name ?? 'muggu';
                    const safe = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                    downloadTextFile(
                      `${safe}.${payload.kind}.json`,
                      JSON.stringify(payload, null, 2)
                    );
                  }}
                >
                  <Download size={14} /> Download .json
                </button>
                <button className="btn-secondary" onClick={onClose}>
                  Done
                </button>
              </div>
            </div>
          )}

          {mode === 'import' && (
            <div className="modal-footer-row">
              <button className="btn-ghost-sm" onClick={onClose}>
                Cancel
              </button>
              <div className="footer-actions">
                <button
                  className="btn-secondary"
                  disabled={!decoded}
                  onClick={() => decoded && onConfirmImport(decoded, false)}
                >
                  Save to Library
                </button>
                <button
                  className="btn-primary"
                  disabled={!decoded}
                  onClick={() => decoded && onConfirmImport(decoded, true)}
                >
                  {decoded?.kind === 'component'
                    ? 'Import & Place in Muggu'
                    : 'Import & Open in Studio'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
