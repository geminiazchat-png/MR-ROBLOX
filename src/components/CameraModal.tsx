import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Camera, RefreshCw, Send, Square, Video, X } from 'lucide-react';
import { formatDuration, uploadMediaFile } from '../api';
import { translateText, useTr } from '../i18n';
import { pickVideoRecorderOptions, requestMediaStream } from '../media';

interface CameraModalProps {
  photoOnly?: boolean;
  onClose: () => void;
  onCaptured: (url: string, mediaType: 'image' | 'video') => void;
}

export function CameraModal({ photoOnly = false, onClose, onCaptured }: CameraModalProps) {
  const tr = useTr();
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [previewBlob, setPreviewBlob] = useState<{
    blob: Blob;
    url: string;
    type: 'image' | 'video';
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      setError('');
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      try {
        const stream = await requestMediaStream({
          video: { facingMode: facing },
          audio: !photoOnly && mode === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : translateText('Kameraya və ya mikrofona qoşulmaq mümkün olmadı.'),
        );
      }
    }

    if (!previewBlob) {
      startCamera();
    }

    return () => {
      cancelled = true;
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facing, mode, photoOnly, previewBlob]);

  function takePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setPreviewBlob({ blob, url, type: 'image' });
      },
      'image/jpeg',
      0.9,
    );
  }

  function startVideoRecording() {
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    const picked = pickVideoRecorderOptions();
    try {
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || picked.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type });
        const url = URL.createObjectURL(blob);
        setPreviewBlob({ blob, url, type: 'video' });
      };
      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError(translateText('Bu brauzerdə video yazma formatı dəstəklənmir.'));
    }
  }

  function stopVideoRecording() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  function resetPreview() {
    if (previewBlob) URL.revokeObjectURL(previewBlob.url);
    setPreviewBlob(null);
  }

  async function confirmSend() {
    if (!previewBlob) return;
    setUploading(true);
    setError('');
    try {
      const ext =
        previewBlob.type === 'image'
          ? 'photo.jpg'
          : previewBlob.blob.type.includes('mp4')
            ? 'video.mp4'
            : 'video.webm';
      const uploaded = await uploadMediaFile(previewBlob.blob, ext);
      URL.revokeObjectURL(previewBlob.url);
      onCaptured(uploaded.url, previewBlob.type);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tr('Göndərilə bilmədi'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.94 }}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold">
              {photoOnly ? tr('Kamera ilə profil şəkli') : tr('Kameradan şəkil və ya video')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Bağla')}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!photoOnly && !previewBlob && (
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1.5 dark:bg-slate-900">
            <button
              type="button"
              disabled={recording}
              onClick={() => setMode('photo')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                mode === 'photo'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              {tr('Şəkil')}
            </button>
            <button
              type="button"
              disabled={recording}
              onClick={() => setMode('video')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                mode === 'video'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              {tr('Video')}
            </button>
          </div>
        )}

        <div className="relative aspect-[4/3] w-full bg-black">
          {previewBlob ? (
            previewBlob.type === 'image' ? (
              <img
                src={previewBlob.url}
                alt={tr('Çəkilmiş şəkil')}
                className="h-full w-full object-contain"
              />
            ) : (
              <video
                src={previewBlob.url}
                controls
                autoPlay
                className="h-full w-full object-contain"
              />
            )
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}

          {recording && (
            <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-red-600/90 px-3 py-1 text-xs font-semibold text-white">
              <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
              <span className="font-mono-num">{formatDuration(recSeconds)}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between px-5 py-4">
          {previewBlob ? (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={resetPreview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {tr('Yenidən çək')}
              </button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={uploading}
                onClick={confirmSend}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {uploading ? tr('Yüklənir...') : photoOnly ? tr('İstifadə et') : tr('Göndər')}
              </motion.button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={recording}
                onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {tr('Kameranı çevir')}
              </button>

              {mode === 'photo' ? (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={takePhoto}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
                >
                  <Camera className="h-4 w-4" />
                  {tr('Şəkil çək')}
                </motion.button>
              ) : recording ? (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={stopVideoRecording}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-red-700"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {tr('Videonu dayandır')}
                </motion.button>
              ) : (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={startVideoRecording}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-red-700"
                >
                  <Video className="h-4 w-4" />
                  {tr('Video çəkilişə başla')}
                </motion.button>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
