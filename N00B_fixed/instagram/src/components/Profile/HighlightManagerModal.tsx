import React, { useRef, useState } from 'react';
import { Layers, Plus, Trash2, X, Check, Play, Loader2 } from 'lucide-react';
import { StoryHighlight } from '../../types';
import { uploadMediaFile, createManualHighlight, renameHighlight, addToHighlight, removeHighlightItem, deleteHighlight } from '../../services/api';
import confetti from 'canvas-confetti';
import './highlightManager.css';

interface HighlightManagerModalProps {
  // Editing an existing highlight (auto-built from stories, or made manually — both can be
  // renamed and have items added/removed here), or omitted to create a brand-new manual one.
  existingHighlight?: StoryHighlight | null;
  onClose: () => void;
  // Called once, right before closing, with whatever actually changed happened during this
  // session — the caller just re-fetches the highlight list rather than patching it by hand,
  // since create/rename/add/remove/delete all funnel through here.
  onDone: () => void;
}

type PendingItem = { mediaUrl: string; mediaType: 'image' | 'video'; localPreview: string };

export const HighlightManagerModal: React.FC<HighlightManagerModalProps> = ({ existingHighlight, onClose, onDone }) => {
  const isEditing = !!existingHighlight;
  const [title, setTitle] = useState(existingHighlight?.title || '');
  const [items, setItems] = useState(existingHighlight?.items || []);
  const [pendingNew, setPendingNew] = useState<PendingItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [changed, setChanged] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const MAX_PICK_AT_ONCE = 50;

  const handleClose = () => {
    if (changed) onDone();
    onClose();
  };

  // One combined button/input for both photos and videos, with `multiple` — people naturally pick
  // mixed media together (a few photos and a clip from the same event), and splitting that into two
  // separate taps was needless friction once the actual upload bug (below) was fixed for real.
  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // Logged unconditionally, before anything can go wrong: if this line is missing from the
    // console after tapping "Add Photos/Videos" and picking files, the tap never reached the
    // <input> at all (a picker/permissions/overlay problem) rather than the upload failing.
    console.log('[HighlightManagerModal] handlePickFiles fired', { fileCount: e.target.files?.length ?? 0 });
    // input.files is a LIVE FileList tied to the input itself, not a snapshot — resetting the
    // input's value (below, so the same files can be re-picked later) mutates this exact object
    // in place, dropping its length to 0. Copying the files out into a real array FIRST, before
    // that reset, was the actual bug: every previous fix in this component's history worked around
    // symptoms downstream of this line silently returning empty-handed, never around this line
    // itself, so nothing ever got as far as uploadMediaFile.
    let files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    let skippedCount = 0;
    if (files.length > MAX_PICK_AT_ONCE) {
      skippedCount = files.length - MAX_PICK_AT_ONCE;
      files = files.slice(0, MAX_PICK_AT_ONCE);
    }

    setErrorMessage(
      skippedCount > 0 ? `You can add up to ${MAX_PICK_AT_ONCE} at a time — the other ${skippedCount} were skipped.` : null
    );
    setIsUploading(true);
    setUploadProgress({ done: 0, total: files.length });
    try {
      for (const file of files) {
        const mediaType: 'image' | 'video' = file.type.startsWith('video/') ? 'video' : 'image';
        if (file.size > 25 * 1024 * 1024) {
          setErrorMessage('Each photo or video must be under 25MB.');
          setUploadProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
          continue;
        }
        // uploadMediaFile THROWS (rather than returning an error) for a format the browser can't
        // handle — most commonly HEIC, the default photo format on iPhone. Without this catch,
        // that exception silently aborted the whole picker with no message and no item added,
        // which is exactly what looked like "choosing a photo does nothing".
        try {
          const uploaded = await uploadMediaFile(file, 'stories');
          if (!uploaded.url) { setErrorMessage('Upload failed. Please try again.'); continue; }
          const pending: PendingItem = { mediaUrl: uploaded.objectKey || uploaded.url, mediaType, localPreview: uploaded.url };

          if (isEditing && existingHighlight) {
            // Already-created highlight: commit immediately, one at a time, so a mid-batch failure
            // doesn't lose the ones that already succeeded.
            const res = await addToHighlight(existingHighlight.id, [{ mediaUrl: pending.mediaUrl, mediaType: pending.mediaType }]);
            if (!res.success) { setErrorMessage(res.error || 'Could not add that item.'); continue; }
            setItems((prev) => [...prev, { id: `pending_${Date.now()}_${Math.random()}`, mediaUrl: pending.localPreview, mediaType, createdAt: new Date().toISOString() }]);
            setChanged(true);
          } else {
            setPendingNew((prev) => [...prev, pending]);
          }
        } catch (err) {
          // Logged too, not just shown — so a screenshot of the console after tapping "Add
          // Photos/Videos" always has something concrete on it if this still fails.
          console.error('[HighlightManagerModal] upload failed:', err);
          setErrorMessage(err instanceof Error ? err.message : 'Upload failed. Please try again.');
        } finally {
          setUploadProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
        }
      }
    } catch (err) {
      console.error('[HighlightManagerModal] handlePickFiles crashed:', err);
      setErrorMessage(err instanceof Error ? err.message : 'Something went wrong picking those files.');
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const handleRemoveExisting = async (itemId: string) => {
    if (!existingHighlight) return;
    const prev = items;
    setItems((cur) => cur.filter((it) => it.id !== itemId));
    setChanged(true);
    const res = await removeHighlightItem(existingHighlight.id, itemId);
    if (!res.success) {
      setItems(prev);
      setErrorMessage(res.error || 'Could not remove that item.');
    } else if (items.length <= 1) {
      // that was the last item — the highlight itself is gone now
      onDone();
      onClose();
    }
  };

  const handleRemovePending = (idx: number) => {
    setPendingNew((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveName = async () => {
    if (!existingHighlight || !title.trim() || title.trim() === existingHighlight.title) return;
    setIsSavingName(true);
    setErrorMessage(null);
    const res = await renameHighlight(existingHighlight.id, title.trim());
    setIsSavingName(false);
    if (res.success) { setChanged(true); } else { setErrorMessage(res.error || 'Could not rename the highlight.'); }
  };

  const handleCreate = async () => {
    if (pendingNew.length === 0) { setErrorMessage('Please add at least one photo or video.'); return; }
    setIsSaving(true);
    setErrorMessage(null);
    const res = await createManualHighlight(title.trim(), pendingNew.map((p) => ({ mediaUrl: p.mediaUrl, mediaType: p.mediaType })));
    setIsSaving(false);
    if (!res.success) { setErrorMessage(res.error || 'Could not create the highlight.'); return; }
    confetti({ particleCount: 30, spread: 60, origin: { y: 0.7 } });
    onDone();
    onClose();
  };

  const handleDeleteWhole = async () => {
    if (!existingHighlight) return;
    const ok = await deleteHighlight(existingHighlight.id);
    if (ok) { onDone(); onClose(); } else { setErrorMessage('Could not delete the highlight.'); }
  };

  const displayItems: { key: string; url: string; type: 'image' | 'video'; onRemove: () => void }[] = isEditing
    ? items.map((it) => ({ key: it.id, url: it.mediaUrl, type: it.mediaType, onRemove: () => handleRemoveExisting(it.id) }))
    : pendingNew.map((p, idx) => ({ key: `${p.mediaUrl}_${idx}`, url: p.localPreview, type: p.mediaType, onRemove: () => handleRemovePending(idx) }));

  const canSave = !isSaving && pendingNew.length > 0;
  const coverUrl = displayItems[0]?.url;

  return (
    <div className="hlm-scrim" data-testid="highlight-manager">
      <div className="hlm-sheet" role="dialog" aria-label={isEditing ? 'Edit highlight' : 'New highlight'}>
        {/* top bar: close, title, the main action */}
        <header className="hlm-top">
          <button type="button" onClick={handleClose} className="hlm-icon" aria-label="Close"><X size={24} strokeWidth={2} /></button>
          <h2 className="hlm-title">{isEditing ? 'Edit highlight' : 'New highlight'}</h2>
          {isEditing ? (
            <button type="button" onClick={handleClose} className="hlm-action">Done</button>
          ) : (
            <button type="button" onClick={handleCreate} disabled={!canSave} className="hlm-action" data-testid="highlight-save-top">
              {isSaving ? <Loader2 className="hlm-spin" size={18} /> : 'Save'}
            </button>
          )}
        </header>

        <div className="hlm-body">
          {errorMessage && <div className="hlm-error" role="alert">{errorMessage}</div>}

          {/* the cover: the first picture, in the round frame a highlight has on the profile */}
          <div className="hlm-cover-wrap">
            <button type="button" className="hlm-cover" onClick={() => fileInputRef.current?.click()} disabled={isUploading} aria-label="Add photos or videos">
              <span className="hlm-cover-in">
                {coverUrl ? (
                  displayItems[0].type === 'video' ? <video src={coverUrl} muted playsInline /> : <img src={coverUrl} alt="" referrerPolicy="no-referrer" />
                ) : (
                  <Layers size={34} strokeWidth={1.6} />
                )}
              </span>
            </button>
            <p className="hlm-cover-note">{coverUrl ? 'Cover' : 'Your first picture is the cover'}</p>
          </div>

          {/* the name */}
          <div className="hlm-name">
            <input
              type="text"
              maxLength={40}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Highlight name"
              aria-label="Highlight name"
              className="hlm-input"
            />
            {isEditing && title.trim() && title.trim() !== existingHighlight?.title && (
              <button type="button" onClick={handleSaveName} disabled={isSavingName} className="hlm-rename" aria-label="Save the name">
                {isSavingName ? <Loader2 className="hlm-spin" size={16} /> : <Check size={16} />}
              </button>
            )}
          </div>
          {!isEditing && <p className="hlm-hint">Optional. Leave it empty for an automatic name. A highlight never appears as a 24-hour story.</p>}

          {/* the pictures */}
          <div className="hlm-sec">
            <span>Photos &amp; videos</span><b>{displayItems.length}</b>
          </div>
          <div className="hlm-grid">
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploading} className="hlm-add" data-testid="highlight-add-media">
              {isUploading ? <Loader2 className="hlm-spin" size={24} /> : <Plus size={28} strokeWidth={1.8} />}
              <span>{isUploading ? `Uploading ${uploadProgress ? `${uploadProgress.done}/${uploadProgress.total}` : ''}` : 'Add'}</span>
            </button>
            <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple onChange={handlePickFiles} className="hidden" />

            {displayItems.map((m, idx) => (
              <div key={m.key} className="hlm-tile">
                {m.type === 'video' ? (
                  <>
                    <video src={m.url} muted playsInline />
                    <Play className="hlm-play" size={20} fill="currentColor" />
                  </>
                ) : (
                  <img src={m.url} alt="Highlight media" referrerPolicy="no-referrer" />
                )}
                {idx === 0 && <span className="hlm-badge">Cover</span>}
                <button type="button" onClick={m.onRemove} className="hlm-remove" title="Remove" aria-label="Remove">
                  <X size={14} strokeWidth={2.6} />
                </button>
              </div>
            ))}
          </div>

          {isEditing && (
            <div className="hlm-danger">
              {!confirmDelete ? (
                <button type="button" onClick={() => setConfirmDelete(true)} className="hlm-delete"><Trash2 size={16} /> Delete highlight</button>
              ) : (
                <div className="hlm-confirm">
                  <button type="button" onClick={handleDeleteWhole} className="hlm-delete is-sure"><Trash2 size={16} /> Yes, delete it</button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="hlm-keep">Keep</button>
                </div>
              )}
            </div>
          )}
        </div>

        {!isEditing && (
          <footer className="hlm-foot">
            <button type="button" onClick={handleCreate} disabled={!canSave} className="hlm-primary" data-testid="highlight-save">
              {isSaving ? <Loader2 className="hlm-spin" size={18} /> : <Check size={18} strokeWidth={2.6} />} Save highlight
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
