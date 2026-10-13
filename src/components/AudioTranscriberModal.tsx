import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Upload,
  Copy,
  Check,
  FileAudio,
  Sparkles,
  RotateCcw,
  X,
  MessageSquare,
  BookOpen,
  FileText,
  Volume2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { ApiKeyRecord } from '../types';

export interface AudioTranscriberModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKeys: ApiKeyRecord[];
  userEmail?: string;
  onInsertToChat?: (text: string) => void;
  onInsertToNotes?: (text: string) => void;
  onInsertToPromptLibrary?: (title: string, prompt: string) => void;
}

export const AudioTranscriberModal: React.FC<AudioTranscriberModalProps> = ({
  isOpen,
  onClose,
  apiKeys,
  userEmail,
  onInsertToChat,
  onInsertToNotes,
  onInsertToPromptLibrary,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcription, setTranscription] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up on close
  useEffect(() => {
    if (!isOpen) {
      stopRecording();
      setErrorMessage(null);
    }
  }, [isOpen]);

  const geminiKey = apiKeys.find((k) => k.provider === 'gemini' && k.key?.trim())?.key || '';

  const startRecording = async () => {
    setErrorMessage(null);
    setTranscription('');
    setFileName(null);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      // Audio Level VU Meter
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateLevel = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        setAudioLevel(Math.min(1, (sum / dataArray.length) / 128));
        animFrameRef.current = requestAnimationFrame(updateLevel);
      };
      updateLevel();

      // Media Recorder
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : undefined,
      });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await processAudioTranscription(audioBlob);
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingDuration(0);

      const startTime = Date.now();
      timerRef.current = window.setInterval(() => {
        setRecordingDuration(Math.floor((Date.now() - startTime) / 1000));
      }, 500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(`Accès au micro refusé : ${msg}`);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setAudioLevel(0);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    processAudioTranscription(file);
  };

  const processAudioTranscription = async (blob: Blob) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64Data = reader.result as string;

        const res = await fetch('/api/transcribe-audio', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(geminiKey ? { 'x-gemini-api-key': geminiKey } : {}),
            ...(userEmail ? { 'x-user-email': userEmail } : {}),
          },
          body: JSON.stringify({
            audio: base64Data,
            mimeType: blob.type || 'audio/webm',
            apiKey: geminiKey,
            userEmail,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          setTranscription(data.text || '(Silence / Aucun mot détecté)');
        } else {
          setErrorMessage(data.error || 'Erreur lors de la transcription avec gemini-3.5-transcribe');
        }
        setIsLoading(false);
      };
      reader.readAsDataURL(blob);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(`Erreur : ${msg}`);
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!transcription) return;
    navigator.clipboard.writeText(transcription);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0d111a] p-6 shadow-2xl overflow-hidden text-zinc-100"
        >
          {/* Top Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                <Mic className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>Transcripteur Audio Ultra-Précis</span>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                    gemini-3.5-transcribe
                  </span>
                </h2>
                <p className="text-xs text-zinc-400">
                  Enregistrez votre micro ou importez un fichier audio pour une transcription fidèle mot à mot.
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Recording & Input Controls */}
          <div className="flex flex-col items-center justify-center p-6 rounded-xl bg-black/40 border border-white/5 mb-6">
            {isRecording ? (
              <div className="flex flex-col items-center gap-4">
                <div className="relative flex items-center justify-center">
                  <motion.div
                    animate={{
                      scale: [1, 1 + audioLevel * 0.8, 1],
                      opacity: [0.3, 0.7, 0.3],
                    }}
                    transition={{ repeat: Infinity, duration: 0.8 }}
                    className="absolute h-24 w-24 rounded-full bg-red-500/30 blur-md"
                  />
                  <button
                    onClick={stopRecording}
                    className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-500/30 hover:bg-red-500 transition-all cursor-pointer"
                  >
                    <MicOff className="h-7 w-7" />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-sm font-mono text-red-400 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  <span>Enregistrement en cours : {recordingDuration}s</span>
                </div>
                <p className="text-xs text-zinc-400">Cliquez pour arrêter et transcrire immédiatement.</p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-4 w-full justify-center">
                <button
                  onClick={startRecording}
                  disabled={isLoading}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-medium shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Mic className="h-5 w-5" />
                  <span>Démarrer l'enregistrement</span>
                </button>

                <div className="text-xs text-zinc-500 font-medium">OU</div>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  className="flex items-center gap-2 px-5 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                >
                  <Upload className="h-4 w-4 text-cyan-400" />
                  <span>Importer un fichier audio</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            )}

            {fileName && (
              <div className="mt-3 flex items-center gap-2 text-xs text-cyan-300 font-mono">
                <FileAudio className="h-4 w-4" />
                <span>Fichier sélectionné : {fileName}</span>
              </div>
            )}
          </div>

          {/* Status & Error */}
          {isLoading && (
            <div className="flex items-center justify-center gap-3 p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-sm mb-4 font-mono">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Transcription en cours via gemini-3.5-transcribe...</span>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs mb-4">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Transcription Result Area */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-400 uppercase tracking-wider">
              <span>Résultat de la transcription</span>
              {transcription && (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-zinc-500">{transcription.split(/\s+/).filter(Boolean).length} mots</span>
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copié !' : 'Copier'}</span>
                  </button>
                </div>
              )}
            </div>

            <textarea
              value={transcription}
              onChange={(e) => setTranscription(e.target.value)}
              placeholder="La transcription apparaîtra ici une fois l'enregistrement terminé..."
              rows={5}
              className="w-full rounded-xl border border-white/10 bg-black/50 p-4 font-sans text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/50 resize-y"
            />
          </div>

          {/* Action Export Buttons */}
          {transcription && (
            <div className="mt-4 flex flex-wrap items-center gap-2 justify-end border-t border-white/10 pt-4">
              {onInsertToChat && (
                <button
                  onClick={() => {
                    onInsertToChat(transcription);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/30 text-xs font-semibold transition-all cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Insérer dans le Chat Studio</span>
                </button>
              )}

              {onInsertToNotes && (
                <button
                  onClick={() => {
                    onInsertToNotes(transcription);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/30 hover:bg-violet-500/30 text-xs font-semibold transition-all cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Ajouter aux Notes</span>
                </button>
              )}

              {onInsertToPromptLibrary && (
                <button
                  onClick={() => {
                    onInsertToPromptLibrary('Transcription Vocale', transcription);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 text-xs font-semibold transition-all cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Sauvegarder en Prompt</span>
                </button>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
