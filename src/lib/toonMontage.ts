/** Montage local temps réel : les images seules vont au canvas, le son va au MediaRecorder via Web Audio. */
export async function exportToonMontage(files: File[], onProgress: (index: number) => void, voiceFiles: (File | undefined)[] = []): Promise<{ blob: Blob; extension: string }> {
  if (files.length !== 6) throw new Error('Il faut six clips pour le montage.');
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) throw new Error('Ce navigateur ne prend pas en charge le montage vidéo. Essayez une version récente de Chrome.');
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('Aucun format vidéo compatible pour l’export sur ce navigateur.');
  const urls: string[] = [];
  const videos: HTMLVideoElement[] = [];
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let raf = 0;
  try {
    await context.resume();
    if (context.state !== 'running') throw new Error('Le navigateur a bloqué le son. Autorisez la lecture audio puis réessayez.');
    const destination = context.createMediaStreamDestination();
    const voices: (AudioBuffer | null)[] = [];
    for (let i = 0; i < 6; i++) {
      const file = voiceFiles[i];
      if (!file) { voices.push(null); continue; }
      let decoded: AudioBuffer;
      try { decoded = await context.decodeAudioData(await file.arrayBuffer()); }
      catch { throw new Error(`Voix de la séquence ${i + 1} illisible.`); }
      if (decoded.duration > 10) throw new Error(`La voix de la séquence ${i + 1} dépasse 10 secondes.`);
      voices.push(decoded);
    }
    for (const file of files) {
      const url = URL.createObjectURL(file); urls.push(url);
      const video = document.createElement('video'); videos.push(video);
      video.preload = 'auto'; video.playsInline = true; video.src = url;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Chargement impossible : ${file.name}`)), 30000);
        video.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
        video.onerror = () => { clearTimeout(timer); reject(new Error(`Vidéo illisible : ${file.name}`)); };
      });
      if (!Number.isFinite(video.duration) || video.duration < 10) throw new Error(`${file.name} dure moins de 10 secondes ou sa durée est inconnue. Utilisez un clip d’au moins 10 secondes.`);
      context.createMediaElementSource(video).connect(destination);
    }
    const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Le navigateur ne peut pas créer le montage.');
    const canvasStream = canvas.captureStream(30);
    stream = new MediaStream([...canvasStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 192_000 });
    const chunks: Blob[] = [];
    const complete = new Promise<Blob>((resolve, reject) => {
      recorder!.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder!.onerror = () => reject(new Error('L’encodage vidéo a échoué.'));
      recorder!.onstop = () => resolve(new Blob(chunks, { type: mime }));
    });
    // Une erreur d'encodage doit être observée même avant la fin de la lecture.
    complete.catch(() => undefined);
    recorder.start();
    for (let i = 0; i < videos.length; i++) {
      onProgress(i);
      const video = videos[i];
      await video.play();
      let voiceSource: AudioBufferSourceNode | undefined;
      if (voices[i]) {
        voiceSource = context.createBufferSource();
        voiceSource.buffer = voices[i];
        voiceSource.connect(destination);
        voiceSource.start();
      }
      try { await new Promise<void>((resolve, reject) => {
        let last = video.currentTime, lastAdvance = Date.now();
        const draw = () => {
          if (recorder?.state === 'inactive') return reject(new Error('L’encodage vidéo s’est arrêté.'));
          if (context.state !== 'running') return reject(new Error('La lecture audio a été interrompue. Gardez la page active et réessayez.'));
          if (video.readyState < 3 || video.paused && !video.ended) return reject(new Error(`Lecture interrompue : ${files[i].name}. Réessayez en gardant la page active.`));
          if (video.error || video.ended && video.currentTime < 9.9) return reject(new Error(`Lecture interrompue : ${files[i].name}`));
          if (video.currentTime > last + 0.02) { last = video.currentTime; lastAdvance = Date.now(); }
          if (Date.now() - lastAdvance > 15000) return reject(new Error(`Lecture bloquée : ${files[i].name}`));
          const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
          const w = video.videoWidth * scale, h = video.videoHeight * scale;
          ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
          if (video.currentTime >= 10 || video.ended) { video.pause(); resolve(); return; }
          raf = requestAnimationFrame(draw);
        };
        raf = requestAnimationFrame(draw);
      }); } finally { if (voiceSource) { try { voiceSource.stop(); } catch { /* déjà terminée */ } voiceSource.disconnect(); } }
    }
    recorder.stop();
    const blob = await complete;
    if (!blob.size) throw new Error('Le fichier exporté est vide.');
    return { blob, extension: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  } finally {
    cancelAnimationFrame(raf);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    videos.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
    stream?.getTracks().forEach(t => t.stop());
    urls.forEach(URL.revokeObjectURL);
    await context.close();
  }
}
