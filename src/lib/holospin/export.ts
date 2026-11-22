import { findFan, findPhone } from './prompt';
import type { ExportSpec, SupportKind } from './types';

function parseResolution(text: string, fallbackW: number, fallbackH: number): { width: number; height: number } {
  const m = /(\d{3,5})\s*[x×]\s*(\d{3,5})/i.exec(text);
  if (!m) return { width: fallbackW, height: fallbackH };
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 16 || height < 16) {
    return { width: fallbackW, height: fallbackH };
  }
  return { width, height };
}

function slug(subject: string): string {
  const s = subject
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'holospin';
}

/** Résolution et format d’export calés sur le support choisi. */
export function resolveExportSpec(opts: {
  support: SupportKind;
  deviceId: string;
  subject?: string;
  kind?: 'image' | 'video';
}): ExportSpec {
  const kind = opts.kind ?? 'image';
  const ext = kind === 'video' ? 'mp4' : 'png';
  const mimeType = kind === 'video' ? 'video/mp4' : 'image/png';
  if (opts.support === 'fan') {
    const fan = findFan(opts.deviceId);
    const fallback = fan.aspectRatio === '16:9'
      ? { width: 1280, height: 720 }
      : fan.aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : { width: 1024, height: 1024 };
    const { width, height } = parseResolution(fan.targetResolution, fallback.width, fallback.height);
    return {
      aspectRatio: fan.aspectRatio,
      width,
      height,
      mimeType,
      filename: `holospin-${slug(opts.subject ?? fan.id)}-${width}x${height}.${ext}`,
      formatNote: `${fan.name} · ${width}×${height} · ${fan.aspectRatio}. ${fan.formatNote}`,
    };
  }
  const phone = findPhone(opts.deviceId);
  return {
    aspectRatio: phone.exportRatio,
    width: phone.pixelWidth,
    height: phone.pixelHeight,
    mimeType,
    filename: `holospin-${slug(opts.subject ?? phone.id)}-${phone.pixelWidth}x${phone.pixelHeight}.${ext}`,
    formatNote: `${phone.name} · ${phone.resolutionText} · export ${phone.exportRatio}.`,
  };
}

/** Redimensionne une image (bitmap) au format cible et renvoie un blob PNG. */
export async function rasterizeToExport(
  source: CanvasImageSource,
  spec: ExportSpec,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible pour l’export.');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, spec.width, spec.height);
  ctx.drawImage(source, 0, 0, spec.width, spec.height);
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Export PNG impossible.'));
    }, 'image/png');
  });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Le fichier téléchargé est le média brut : ne pas lui attribuer les dimensions cibles. */
export function rawMediaFilename(filename: string, mimeType: string): string {
  const extensions: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  };
  const ext = extensions[mimeType.toLowerCase().split(';')[0].trim()] ?? 'bin';
  return `${filename.replace(/-\d+x\d+(?=\.[^.]+$)/i, '').replace(/\.[^.]+$/, '')}-original.${ext}`;
}

export async function downloadUrlAsFile(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status}).`);
  const blob = await res.blob();
  triggerDownload(blob, rawMediaFilename(filename, blob.type));
}
