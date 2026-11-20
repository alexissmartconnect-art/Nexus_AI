import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

const APK_URL = '/downloads/Nexus-Android.apk';

/** A missing APK must not look like a successful download of the SPA HTML. */
export const AndroidApkDownload: React.FC = () => {
  const [status, setStatus] = useState<'checking' | 'available' | 'unavailable'>('checking');
  useEffect(() => {
    const controller = new AbortController();
    fetch(APK_URL, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
      .then((response) => {
        const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
        setStatus(response.ok && type === 'application/vnd.android.package-archive' ? 'available' : 'unavailable');
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('unavailable'); });
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-2">
      {status === 'available' ? (
        <a href={APK_URL} download="Nexus-Android.apk" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500">
          <Download className="h-4 w-4" /> Télécharger l’APK Android
        </a>
      ) : (
        <p role="status" className="text-xs text-amber-300">
          {status === 'checking' ? 'Vérification de l’APK…' : 'APK indisponible sur ce site pour le moment.'}
        </p>
      )}
      <p className="text-xs text-slate-300">Android 8 ou plus récent · Internet et navigateur compatible requis. Après téléchargement, ouvrez le fichier et autorisez l’installation depuis cette source si Android le demande.</p>
    </div>
  );
};
