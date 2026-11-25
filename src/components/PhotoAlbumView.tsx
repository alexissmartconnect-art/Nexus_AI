import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Images,
  Loader2,
  LockKeyhole,
  Maximize2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import {
  createPhotoAlbumRecord,
  deletePhotoAlbumPhoto,
  loadPhotoAlbum,
  PHOTO_ALBUM_ACCEPT,
  PHOTO_ALBUM_DEFAULT_TITLE,
  PHOTO_ALBUM_MAX_PHOTOS,
  photoAlbumOwnerId,
  savePhotoAlbumPhoto,
  savePhotoAlbumSettings,
  validatePhotoAlbumFile,
  type PhotoAlbumPhoto,
} from '../lib/photoAlbum/storage';
import './photoAlbum/photoAlbum.css';

type FlipDirection = 'next' | 'previous';

interface PhotoAlbumViewProps {
  userId?: string | null;
}

function formatPhotoDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(timestamp);
  } catch {
    return 'Un joli souvenir';
  }
}

function safeFilename(name: string): string {
  const trimmed = name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, '-');
  return trimmed || 'souvenir';
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Une erreur inattendue empêche l’accès à la bibliothèque locale.';
}

async function verifyImageFile(file: File): Promise<void> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) return;
    } catch {
      // Repli sur le décodeur natif <img>, notamment pour certains GIF/WebP mobiles.
    } finally {
      bitmap?.close();
    }
  }

  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const image = new Image();
      image.onload = () => image.naturalWidth > 0 && image.naturalHeight > 0
        ? resolve()
        : reject(new Error('Image illisible ou endommagée.'));
      image.onerror = () => reject(new Error('Image illisible ou endommagée.'));
      image.src = url;
    });
  } catch {
    throw new Error('Image illisible ou endommagée. Essaie un autre fichier.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoImage({ photo, alt, className }: { photo: PhotoAlbumPhoto; alt: string; className?: string }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(photo.blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [photo.blob]);

  return src ? <img src={src} alt={alt} className={className} draggable={false} loading="lazy" decoding="async" /> : <span className="album-image-loading" aria-hidden="true" />;
}

interface AlbumPageContentsProps {
  photo: PhotoAlbumPhoto | undefined;
  pageNumber: number;
  side: 'left' | 'right';
  onOpenPhoto: (photo: PhotoAlbumPhoto) => void;
  onAddPhotos: () => void;
  interactive?: boolean;
}

function AlbumPageContents({ photo, pageNumber, side, onOpenPhoto, onAddPhotos, interactive = true }: AlbumPageContentsProps) {
  if (!photo) {
    return (
      <div className={`album-empty-page album-empty-page-${side}`}>
        <span className="album-page-ornament" aria-hidden="true">✳</span>
        <div className="album-empty-copy">
          <span className="album-page-kicker">PAGE {String(pageNumber).padStart(2, '0')}</span>
          <h3>{pageNumber === 1 ? 'Le début de votre histoire' : 'Un souvenir à ajouter'}</h3>
          <p>Un moment, un sourire, un endroit… gardez-le précieusement ici.</p>
          {interactive ? (
            <button type="button" className="album-page-add" onClick={onAddPhotos}>
              <ImagePlus aria-hidden="true" /> Ajouter une photo
            </button>
          ) : (
            <span className="album-page-add"><ImagePlus aria-hidden="true" /> Ajouter une photo</span>
          )}
        </div>
        <span className="album-page-number">{String(pageNumber).padStart(2, '0')}</span>
      </div>
    );
  }

  return (
    <div className="album-page-content">
      <div className="album-page-topline">
        <span>INSTANT PRÉCIEUX</span>
        <Sparkles aria-hidden="true" />
      </div>
      {interactive ? (
        <button
          type="button"
          className="album-photo-mat"
          onClick={() => onOpenPhoto(photo)}
          aria-label={`Agrandir la photo ${photo.name}`}
        >
          <span className="album-photo-window">
            <PhotoImage photo={photo} alt={photo.caption || photo.name} className="album-photo-image" />
            <span className="album-photo-expand"><Maximize2 aria-hidden="true" /></span>
          </span>
        </button>
      ) : (
        <div className="album-photo-mat">
          <span className="album-photo-window">
            <PhotoImage photo={photo} alt="" className="album-photo-image" />
          </span>
        </div>
      )}
      <div className="album-page-caption">{photo.caption.trim() || formatPhotoDate(photo.createdAt)}</div>
      <div className="album-page-footer">
        <span>AVEC TENDRESSE</span>
        <span>{String(pageNumber).padStart(2, '0')}</span>
      </div>
    </div>
  );
}

function FilmstripImage({ photo }: { photo: PhotoAlbumPhoto }) {
  return <PhotoImage photo={photo} alt="" className="album-filmstrip-image" />;
}

export const PhotoAlbumView: React.FC<PhotoAlbumViewProps> = ({ userId = null }) => {
  const { isDark } = useLaptekTheme();
  const ownerId = useMemo(() => photoAlbumOwnerId(userId), [userId]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const flipTimerRef = useRef<number | null>(null);
  const importLockRef = useRef(false);
  const touchStartXRef = useRef<number | null>(null);

  const [photos, setPhotos] = useState<PhotoAlbumPhoto[]>([]);
  const [title, setTitle] = useState(PHOTO_ALBUM_DEFAULT_TITLE);
  const [activePhotoId, setActivePhotoId] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [spread, setSpread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadedOwnerId, setLoadedOwnerId] = useState('');
  const [importing, setImporting] = useState(false);
  const [flipDirection, setFlipDirection] = useState<FlipDirection | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [zoomedPhotoId, setZoomedPhotoId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const activePhoto = photos.find((photo) => photo.id === activePhotoId);
  const zoomedPhoto = photos.find((photo) => photo.id === zoomedPhotoId);
  const spreadCount = Math.max(1, Math.ceil(photos.length / 2));
  const leftPhoto = photos[spread * 2];
  const rightPhoto = photos[spread * 2 + 1];
  const activeIndex = activePhoto ? photos.findIndex((photo) => photo.id === activePhoto.id) : -1;
  const canGoPrevious = spread > 0 && !loading && !importing && !flipDirection;
  const canGoNext = spread < spreadCount - 1 && !loading && !importing && !flipDirection;
  const titleLabel = title.trim() || PHOTO_ALBUM_DEFAULT_TITLE;

  useEffect(() => {
    let current = true;
    setLoading(true);
    setLoadedOwnerId('');
    setPhotos([]);
    setTitle(PHOTO_ALBUM_DEFAULT_TITLE);
    setActivePhotoId('');
    setCaptionDraft('');
    setSpread(0);
    setZoomedPhotoId('');
    setConfirmDelete(false);
    setError('');

    void loadPhotoAlbum(ownerId)
      .then(({ photos: loadedPhotos, settings }) => {
        if (!current) return;
        setPhotos(loadedPhotos);
        setTitle(settings?.title || PHOTO_ALBUM_DEFAULT_TITLE);
        setActivePhotoId(loadedPhotos[0]?.id || '');
        setCaptionDraft(loadedPhotos[0]?.caption || '');
        setLoadedOwnerId(ownerId);
      })
      .catch((cause) => {
        if (current) setError(describeError(cause));
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    };
  }, [ownerId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (loadedOwnerId !== ownerId || loading) return;
    const timer = window.setTimeout(() => {
      void savePhotoAlbumSettings(ownerId, title).catch((cause) => setError(describeError(cause)));
    }, 420);
    return () => window.clearTimeout(timer);
  }, [title, ownerId, loadedOwnerId, loading]);

  useEffect(() => {
    if (!activePhoto || captionDraft === activePhoto.caption || loadedOwnerId !== ownerId || loading) return;
    const timer = window.setTimeout(() => {
      const updated = { ...activePhoto, caption: captionDraft, updatedAt: Date.now() };
      void savePhotoAlbumPhoto(updated)
        .then(() => setPhotos((current) => current.map((photo) => (photo.id === updated.id ? updated : photo))))
        .catch((cause) => setError(describeError(cause)));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [captionDraft, activePhoto, ownerId, loadedOwnerId, loading]);

  useEffect(() => () => {
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
  }, []);

  const openFilePicker = useCallback(() => {
    if (!loading && !importing) fileInputRef.current?.click();
  }, [loading, importing]);

  const importFiles = useCallback(async (incoming: FileList | File[]) => {
    if (loading || importLockRef.current || loadedOwnerId !== ownerId) return;
    const selectedFiles = Array.from(incoming);
    if (!selectedFiles.length) return;
    importLockRef.current = true;
    setError('');
    setNotice('');
    setImporting(true);
    setConfirmDelete(false);

    const room = Math.max(0, PHOTO_ALBUM_MAX_PHOTOS - photos.length);
    const files = selectedFiles.slice(0, room);
    const added: PhotoAlbumPhoto[] = [];
    const failures: string[] = [];
    let lastCreatedAt = Math.max(Date.now(), (photos[photos.length - 1]?.createdAt ?? 0) + 1);
    if (files.length < selectedFiles.length) failures.push(`La limite de ${PHOTO_ALBUM_MAX_PHOTOS} photos est atteinte.`);

    try {
      for (const file of files) {
        const invalid = validatePhotoAlbumFile(file);
        if (invalid) {
          failures.push(`${file.name || 'Photo'} : ${invalid}`);
          continue;
        }
        try {
          await verifyImageFile(file);
          lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 1);
          const photo = createPhotoAlbumRecord(ownerId, file, lastCreatedAt);
          await savePhotoAlbumPhoto(photo);
          added.push(photo);
        } catch (cause) {
          failures.push(`${file.name || 'Photo'} : ${describeError(cause)}`);
        }
      }

      if (added.length) {
        const firstNewIndex = photos.length;
        setPhotos((current) => [...current, ...added].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)));
        setActivePhotoId(added[0].id);
        setCaptionDraft(added[0].caption);
        setSpread(Math.floor(firstNewIndex / 2));
        setNotice(`${added.length} ${added.length > 1 ? 'photos ajoutées' : 'photo ajoutée'} à l’album. Elles restent sur cet appareil.`);
      }
      if (failures.length) setError(failures.slice(0, 3).join(' '));
      if (!added.length && !failures.length) setNotice('Aucune nouvelle photo à ajouter.');
    } finally {
      importLockRef.current = false;
      setImporting(false);
    }
  }, [loading, loadedOwnerId, ownerId, photos]);

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.currentTarget.files;
    if (files) void importFiles(files);
    event.currentTarget.value = '';
  };

  const selectPhoto = (photo: PhotoAlbumPhoto, open = false) => {
    const index = photos.findIndex((item) => item.id === photo.id);
    setActivePhotoId(photo.id);
    setCaptionDraft(photo.caption);
    setConfirmDelete(false);
    if (index >= 0) setSpread(Math.floor(index / 2));
    if (open) setZoomedPhotoId(photo.id);
  };

  const turnPage = useCallback((direction: FlipDirection) => {
    if (loading || importing || flipDirection) return;
    const nextSpread = direction === 'next' ? spread + 1 : spread - 1;
    if (nextSpread < 0 || nextSpread >= spreadCount) return;
    setFlipDirection(direction);
    if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
    flipTimerRef.current = window.setTimeout(() => {
      setSpread(nextSpread);
      const photo = photos[nextSpread * 2] || photos[nextSpread * 2 + 1];
      setActivePhotoId(photo?.id || '');
      setCaptionDraft(photo?.caption || '');
      setConfirmDelete(false);
      setFlipDirection(null);
      flipTimerRef.current = null;
    }, 650);
  }, [loading, importing, flipDirection, spread, spreadCount, photos]);

  const deleteActivePhoto = async () => {
    if (!activePhoto) return;
    setError('');
    try {
      const deleted = await deletePhotoAlbumPhoto(ownerId, activePhoto.id);
      if (!deleted) throw new Error('Cette photo n’est plus présente dans l’album.');
      const removedIndex = photos.findIndex((photo) => photo.id === activePhoto.id);
      const remaining = photos.filter((photo) => photo.id !== activePhoto.id);
      const nextIndex = remaining.length ? Math.min(Math.max(0, removedIndex), remaining.length - 1) : -1;
      const nextPhoto = nextIndex >= 0 ? remaining[nextIndex] : undefined;
      setPhotos(remaining);
      setActivePhotoId(nextPhoto?.id || '');
      setCaptionDraft(nextPhoto?.caption || '');
      setSpread(nextIndex >= 0 ? Math.floor(nextIndex / 2) : 0);
      setZoomedPhotoId('');
      setConfirmDelete(false);
      setNotice('Photo supprimée de cet appareil.');
    } catch (cause) {
      setError(describeError(cause));
    }
  };

  const downloadPhoto = (photo: PhotoAlbumPhoto) => {
    const url = URL.createObjectURL(photo.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeFilename(photo.name);
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const moveZoomedPhoto = (delta: number) => {
    if (!zoomedPhoto) return;
    const currentIndex = photos.findIndex((photo) => photo.id === zoomedPhoto.id);
    const next = photos[currentIndex + delta];
    if (next) setZoomedPhotoId(next.id);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (zoomedPhotoId) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setZoomedPhotoId('');
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          moveZoomedPhoto(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          moveZoomedPhoto(1);
        }
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        turnPage('previous');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        turnPage('next');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedPhotoId, zoomedPhoto, photos, turnPage]);

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartXRef.current;
    const end = event.changedTouches[0]?.clientX;
    touchStartXRef.current = null;
    if (start === null || end === undefined || Math.abs(end - start) < 55) return;
    turnPage(end < start ? 'next' : 'previous');
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    const hasFiles = Array.from(event.dataTransfer.types).includes('Files') || event.dataTransfer.files.length > 0;
    if (!hasFiles) return;
    event.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget;
    if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files?.length) void importFiles(event.dataTransfer.files);
  };

  const onOpenPagePhoto = (photo: PhotoAlbumPhoto) => selectPhoto(photo, true);

  return (
    <main className={`photo-album ${isDark ? 'photo-album-dark' : 'photo-album-light'}`}>
      <div className="photo-album-aura photo-album-aura-one" aria-hidden="true" />
      <div className="photo-album-aura photo-album-aura-two" aria-hidden="true" />
      <div className="photo-album-inner">
        <header className="photo-album-header">
          <div className="photo-album-brand">
            <span className="photo-album-brand-mark"><BookOpen aria-hidden="true" /></span>
            <div>
              <div className="photo-album-brand-name">MÉMOIRES</div>
              <div className="photo-album-brand-caption">ATELIER DE SOUVENIRS</div>
            </div>
          </div>
          <div className="photo-album-header-actions">
            <span className="photo-album-private"><LockKeyhole aria-hidden="true" /> Privé · stocké sur cet appareil</span>
            <button type="button" className="photo-album-add-button" onClick={openFilePicker} disabled={loading || importing}>
              {importing ? <Loader2 className="spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
              <span>{importing ? 'Ajout en cours…' : 'Ajouter des photos'}</span>
            </button>
          </div>
        </header>

        <section className="photo-album-intro">
          <div className="photo-album-heading-block">
            <div className="photo-album-eyebrow"><span /> VOTRE HISTOIRE, EN TROIS DIMENSIONS</div>
            <div className="photo-album-title-wrap">
              <input
                type="text"
                aria-label="Titre de l’album"
                value={title}
                maxLength={60}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={() => {
                  if (loadedOwnerId === ownerId && !loading) {
                    void savePhotoAlbumSettings(ownerId, title).catch((cause) => setError(describeError(cause)));
                  }
                }}
                disabled={loading || loadedOwnerId !== ownerId}
                placeholder={PHOTO_ALBUM_DEFAULT_TITLE}
              />
              <span className="photo-album-title-edit">MODIFIER LE TITRE</span>
            </div>
            <p>Tournez les pages, retrouvez vos instants préférés et composez un livre qui vous ressemble.</p>
          </div>
          <div className="photo-album-count-card" aria-label={`${photos.length} photos dans l’album`}>
            <span className="photo-album-count-number">{String(photos.length).padStart(2, '0')}</span>
            <span className="photo-album-count-label">{photos.length === 1 ? 'SOUVENIR' : 'SOUVENIRS'}</span>
          </div>
        </section>

        {error && (
          <div className="photo-album-message photo-album-error" role="alert">
            <span>{error}</span>
            <button type="button" aria-label="Fermer le message" onClick={() => setError('')}><X aria-hidden="true" /></button>
          </div>
        )}
        {notice && <div className="photo-album-message photo-album-notice" role="status">{notice}</div>}

        <section className="photo-album-workspace" aria-label="Album photo 3D">
          <div
            className={`photo-album-stage ${dragOver ? 'is-drag-over' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="photo-album-stage-glow" aria-hidden="true" />
            <div className="photo-album-floor-shadow" aria-hidden="true" />
            <div className="photo-album-book" role="region" aria-label={`Livre ouvert : ${titleLabel}`}>
              <div className="photo-album-cover-underlay" aria-hidden="true" />
              <div className="photo-album-page photo-album-page-left">
                <AlbumPageContents
                  photo={leftPhoto}
                  pageNumber={spread * 2 + 1}
                  side="left"
                  onOpenPhoto={onOpenPagePhoto}
                  onAddPhotos={openFilePicker}
                />
              </div>
              <div className="photo-album-page photo-album-page-right">
                <AlbumPageContents
                  photo={rightPhoto}
                  pageNumber={spread * 2 + 2}
                  side="right"
                  onOpenPhoto={onOpenPagePhoto}
                  onAddPhotos={openFilePicker}
                />
              </div>
              {flipDirection && (
                <div className={`photo-album-flip-sheet flip-${flipDirection}`} aria-hidden="true">
                  <div className="photo-album-flip-face photo-album-flip-front">
                    <AlbumPageContents
                      photo={flipDirection === 'next' ? rightPhoto : leftPhoto}
                      pageNumber={flipDirection === 'next' ? spread * 2 + 2 : spread * 2 + 1}
                      side={flipDirection === 'next' ? 'right' : 'left'}
                      onOpenPhoto={() => undefined}
                      onAddPhotos={openFilePicker}
                      interactive={false}
                    />
                  </div>
                  <div className="photo-album-flip-face photo-album-flip-back">
                    <AlbumPageContents
                      photo={flipDirection === 'next' ? photos[(spread + 1) * 2] : photos[(spread - 1) * 2 + 1]}
                      pageNumber={flipDirection === 'next' ? (spread + 1) * 2 + 1 : (spread - 1) * 2 + 2}
                      side={flipDirection === 'next' ? 'left' : 'right'}
                      onOpenPhoto={() => undefined}
                      onAddPhotos={openFilePicker}
                      interactive={false}
                    />
                  </div>
                </div>
              )}
              <div className="photo-album-spine" aria-hidden="true" />
            </div>

            {dragOver && (
              <div className="photo-album-drop-overlay" aria-live="polite">
                <span><ImagePlus aria-hidden="true" /></span>
                <strong>Déposez vos photos dans l’album</strong>
                <small>JPG · PNG · WebP · GIF</small>
              </div>
            )}
            {loading && (
              <div className="photo-album-loading-overlay" role="status">
                <Loader2 className="spin" aria-hidden="true" />
                <span>Ouverture de votre album…</span>
              </div>
            )}
          </div>

          <div className="photo-album-navigation">
            <button type="button" className="album-nav-button" onClick={() => turnPage('previous')} disabled={!canGoPrevious} aria-label="Pages précédentes">
              <ChevronLeft aria-hidden="true" /><span>Précédent</span>
            </button>
            <div className="album-page-counter">
              <span>{photos.length ? `${String(spread * 2 + 1).padStart(2, '0')} — ${String(Math.min(spread * 2 + 2, photos.length)).padStart(2, '0')}` : '—'}</span>
              <i />
              <small>{photos.length ? `${String(photos.length).padStart(2, '0')} PHOTOS` : 'ALBUM VIDE'}</small>
            </div>
            <button type="button" className="album-nav-button" onClick={() => turnPage('next')} disabled={!canGoNext} aria-label="Pages suivantes">
              <span>Suivant</span><ChevronRight aria-hidden="true" />
            </button>
          </div>

          <div className="photo-album-tip"><span>↔</span> Flèches du clavier, glissement tactile ou boutons pour tourner les pages</div>
        </section>

        <section className="photo-album-editor" aria-label="Détails de la photo sélectionnée">
          <div className="photo-album-caption-editor">
            <div className="photo-album-editor-icon"><Images aria-hidden="true" /></div>
            <div className="photo-album-caption-fields">
              <label htmlFor="photo-album-caption">
                {activePhoto ? `PHOTO ${String(activeIndex + 1).padStart(2, '0')} · LÉGENDE` : 'VOTRE LÉGENDE'}
              </label>
              <input
                id="photo-album-caption"
                type="text"
                maxLength={90}
                value={captionDraft}
                onChange={(event) => setCaptionDraft(event.target.value)}
                onBlur={() => {
                  if (activePhoto && captionDraft !== activePhoto.caption) {
                    const updated = { ...activePhoto, caption: captionDraft, updatedAt: Date.now() };
                    void savePhotoAlbumPhoto(updated)
                      .then(() => setPhotos((current) => current.map((photo) => (photo.id === updated.id ? updated : photo))))
                      .catch((cause) => setError(describeError(cause)));
                  }
                }}
                placeholder={activePhoto ? 'Ajoutez quelques mots à ce souvenir…' : 'Ajoutez vos photos pour commencer…'}
                disabled={!activePhoto || loading}
              />
              <small>{activePhoto ? 'Enregistrement automatique dans votre navigateur' : 'Les légendes restent privées, avec vos photos'}</small>
            </div>
          </div>
          {activePhoto && (
            <div className="photo-album-photo-actions">
              {confirmDelete ? (
                <div className="photo-album-delete-confirm" role="group" aria-label="Confirmer la suppression">
                  <span>Supprimer cette photo ?</span>
                  <button type="button" className="album-confirm-delete" onClick={() => void deleteActivePhoto()}>Supprimer</button>
                  <button type="button" className="album-cancel-delete" onClick={() => setConfirmDelete(false)}>Annuler</button>
                </div>
              ) : (
                <>
                  <button type="button" className="album-secondary-action" onClick={() => downloadPhoto(activePhoto)}>
                    <Download aria-hidden="true" /> Télécharger
                  </button>
                  <button type="button" className="album-delete-action" onClick={() => setConfirmDelete(true)}>
                    <Trash2 aria-hidden="true" /> Supprimer
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        <section className="photo-album-library" aria-label="Toutes les photos de l’album">
          <div className="photo-album-library-heading">
            <div>
              <span className="photo-album-library-eyebrow">VOTRE PETITE GALERIE</span>
              <h2>Les souvenirs de l’album</h2>
            </div>
            <button type="button" className="photo-album-library-add" onClick={openFilePicker} disabled={loading || importing}>
              <ImagePlus aria-hidden="true" /> Ajouter
            </button>
          </div>
          {photos.length ? (
            <div className="photo-album-filmstrip">
              {photos.map((photo, index) => (
                <button
                  type="button"
                  key={photo.id}
                  className={`photo-album-thumb ${activePhotoId === photo.id ? 'is-active' : ''}`}
                  onClick={() => selectPhoto(photo)}
                  aria-label={`Afficher la photo ${index + 1} : ${photo.caption || photo.name}`}
                  aria-pressed={activePhotoId === photo.id}
                >
                  <span className="photo-album-thumb-image"><FilmstripImage photo={photo} /></span>
                  <span className="photo-album-thumb-number">{String(index + 1).padStart(2, '0')}</span>
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="photo-album-empty-library" onClick={openFilePicker} disabled={loading || importing}>
              <span className="photo-album-empty-library-icon"><ImagePlus aria-hidden="true" /></span>
              <span><strong>Votre galerie commence ici</strong><small>Ajoutez des photos depuis votre téléphone ou votre ordinateur.</small></span>
              <span className="photo-album-empty-cta">Choisir des photos <ChevronRight aria-hidden="true" /></span>
            </button>
          )}
          <div className="photo-album-storage-note"><LockKeyhole aria-hidden="true" /> Vos photos sont conservées dans le stockage local de ce navigateur. Elles ne sont ni envoyées ni partagées.</div>
        </section>

        <input
          ref={fileInputRef}
          type="file"
          accept={PHOTO_ALBUM_ACCEPT}
          multiple
          hidden
          onChange={handleFileInput}
          aria-label="Choisir des photos à ajouter à l’album"
        />
      </div>

      {zoomedPhoto && (
        <div className="photo-album-lightbox" role="dialog" aria-modal="true" aria-label="Photo en grand format" onClick={() => setZoomedPhotoId('')}>
          <div className="photo-album-lightbox-panel" onClick={(event) => event.stopPropagation()}>
            <div className="photo-album-lightbox-header">
              <span><span className="photo-album-lightbox-dot" /> ALBUM · {String(photos.findIndex((photo) => photo.id === zoomedPhoto.id) + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span>
              <button type="button" aria-label="Fermer la photo" onClick={() => setZoomedPhotoId('')}><X aria-hidden="true" /></button>
            </div>
            <div className="photo-album-lightbox-image-wrap"><PhotoImage photo={zoomedPhoto} alt={zoomedPhoto.caption || zoomedPhoto.name} className="photo-album-lightbox-image" /></div>
            <div className="photo-album-lightbox-footer">
              <div><strong>{zoomedPhoto.caption.trim() || zoomedPhoto.name}</strong><small>{formatPhotoDate(zoomedPhoto.createdAt)}</small></div>
              <button type="button" onClick={() => downloadPhoto(zoomedPhoto)}><Download aria-hidden="true" /> Télécharger</button>
            </div>
            {photos.findIndex((photo) => photo.id === zoomedPhoto.id) > 0 && (
              <button type="button" className="photo-album-lightbox-arrow lightbox-previous" aria-label="Photo précédente" onClick={() => moveZoomedPhoto(-1)}><ChevronLeft aria-hidden="true" /></button>
            )}
            {photos.findIndex((photo) => photo.id === zoomedPhoto.id) < photos.length - 1 && (
              <button type="button" className="photo-album-lightbox-arrow lightbox-next" aria-label="Photo suivante" onClick={() => moveZoomedPhoto(1)}><ChevronRight aria-hidden="true" /></button>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
