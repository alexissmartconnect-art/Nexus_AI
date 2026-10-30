/** Lit l'image de référence et la réduit (1024 px max, JPEG) pour rester léger dans la requête gratuite. */
export async function readReferenceImage(file: File, maxSide = 1024): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new Error('Image trop volumineuse (20 Mo maximum).');
  if (!file.type.startsWith('image/')) throw new Error('Choisis un fichier image.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image illisible.'));
      el.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image illisible.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

