// Built-in 28-track royalty-free music library for RoScroll.
// Every track synthesizes a crisp looping stereo/mono PCM WAV Blob URL locally on demand
// so playback works reliably offline, on iOS Safari, Android Chrome, and Desktop with zero broken links.

export interface RoScrollMusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  durationSec: number;
  accentColor: string;
  rootMidi: number;
  progression: number[]; // semitone offsets
  waveform: 'saw' | 'square' | 'triangle' | 'sine';
  bassDrive: number; // 0..1
  arpSpeed: number; // 1 | 2 | 4
  drumStyle: 'phonk' | 'trap' | 'pop' | 'lofi' | 'edm' | 'drill';
}

export const ROSCROLL_MUSIC_LIBRARY: RoScrollMusicTrack[] = [
  {
    id: 'track-01',
    title: 'Bakı Gecələri (Phonk)',
    artist: 'RoBeat Studio',
    genre: 'Phonk',
    bpm: 132,
    durationSec: 8,
    accentColor: '#F43F5E',
    rootMidi: 48,
    progression: [0, 3, 7, 10],
    waveform: 'saw',
    bassDrive: 0.9,
    arpSpeed: 2,
    drumStyle: 'phonk',
  },
  {
    id: 'track-02',
    title: 'Neon Drift 2026',
    artist: 'CyberPulse',
    genre: 'Synthwave',
    bpm: 120,
    durationSec: 8,
    accentColor: '#3B82F6',
    rootMidi: 50,
    progression: [0, 7, 5, 3],
    waveform: 'saw',
    bassDrive: 0.7,
    arpSpeed: 4,
    drumStyle: 'edm',
  },
  {
    id: 'track-03',
    title: 'Roblox Arena Vibe',
    artist: 'BloxWave',
    genre: 'Gaming',
    bpm: 128,
    durationSec: 8,
    accentColor: '#10B981',
    rootMidi: 55,
    progression: [0, 4, 7, 12],
    waveform: 'square',
    bassDrive: 0.65,
    arpSpeed: 4,
    drumStyle: 'pop',
  },
  {
    id: 'track-04',
    title: 'Xəzər Dalğası',
    artist: 'Caspian Lo-Fi',
    genre: 'Lo-Fi',
    bpm: 88,
    durationSec: 8,
    accentColor: '#06B6D4',
    rootMidi: 53,
    progression: [0, 4, 7, 11],
    waveform: 'sine',
    bassDrive: 0.35,
    arpSpeed: 1,
    drumStyle: 'lofi',
  },
  {
    id: 'track-05',
    title: 'Qızıl Saat (Golden Hour)',
    artist: 'Ayla Synth',
    genre: 'Pop',
    bpm: 112,
    durationSec: 8,
    accentColor: '#F59E0B',
    rootMidi: 57,
    progression: [0, 5, 7, 4],
    waveform: 'triangle',
    bassDrive: 0.5,
    arpSpeed: 2,
    drumStyle: 'pop',
  },
  {
    id: 'track-06',
    title: 'Midnight Turbo',
    artist: 'Kənan Bass',
    genre: 'Phonk',
    bpm: 140,
    durationSec: 8,
    accentColor: '#EC4899',
    rootMidi: 45,
    progression: [0, 1, 5, 7],
    waveform: 'saw',
    bassDrive: 0.95,
    arpSpeed: 2,
    drumStyle: 'phonk',
  },
  {
    id: 'track-07',
    title: 'Kosmos Səyahəti',
    artist: 'Nova Orbit',
    genre: 'Electronic',
    bpm: 124,
    durationSec: 8,
    accentColor: '#8B5CF6',
    rootMidi: 52,
    progression: [0, 3, 7, 12],
    waveform: 'triangle',
    bassDrive: 0.6,
    arpSpeed: 4,
    drumStyle: 'edm',
  },
  {
    id: 'track-08',
    title: 'Səhər Qəhvəsi',
    artist: 'ChillSpot',
    genre: 'Lo-Fi',
    bpm: 84,
    durationSec: 8,
    accentColor: '#D97706',
    rootMidi: 55,
    progression: [0, 4, 9, 7],
    waveform: 'sine',
    bassDrive: 0.3,
    arpSpeed: 1,
    drumStyle: 'lofi',
  },
  {
    id: 'track-09',
    title: 'Shadow Drill',
    artist: 'Rauf 808',
    genre: 'Drill',
    bpm: 138,
    durationSec: 8,
    accentColor: '#EF4444',
    rootMidi: 46,
    progression: [0, 1, 3, 7],
    waveform: 'saw',
    bassDrive: 0.92,
    arpSpeed: 2,
    drumStyle: 'drill',
  },
  {
    id: 'track-10',
    title: 'Arcade Pixel Jump',
    artist: '8BitHero',
    genre: 'Arcade',
    bpm: 136,
    durationSec: 8,
    accentColor: '#22C55E',
    rootMidi: 60,
    progression: [0, 4, 7, 11],
    waveform: 'square',
    bassDrive: 0.55,
    arpSpeed: 4,
    drumStyle: 'pop',
  },
  {
    id: 'track-11',
    title: 'Alov Rəqsi',
    artist: 'DJ Tural',
    genre: 'Dance',
    bpm: 126,
    durationSec: 8,
    accentColor: '#F97316',
    rootMidi: 50,
    progression: [0, 5, 8, 7],
    waveform: 'saw',
    bassDrive: 0.8,
    arpSpeed: 2,
    drumStyle: 'edm',
  },
  {
    id: 'track-12',
    title: 'Göy Qurşağı',
    artist: 'Ləman Pop',
    genre: 'Pop',
    bpm: 116,
    durationSec: 8,
    accentColor: '#14B8A6',
    rootMidi: 59,
    progression: [0, 4, 7, 9],
    waveform: 'triangle',
    bassDrive: 0.45,
    arpSpeed: 2,
    drumStyle: 'pop',
  },
  {
    id: 'track-13',
    title: 'Street King Trap',
    artist: 'Muro Trap',
    genre: 'Trap',
    bpm: 134,
    durationSec: 8,
    accentColor: '#6366F1',
    rootMidi: 47,
    progression: [0, 3, 6, 7],
    waveform: 'saw',
    bassDrive: 0.88,
    arpSpeed: 2,
    drumStyle: 'trap',
  },
  {
    id: 'track-14',
    title: 'Yağışlı Küçə',
    artist: 'Mellow Rain',
    genre: 'Chill',
    bpm: 90,
    durationSec: 8,
    accentColor: '#0EA5E9',
    rootMidi: 52,
    progression: [0, 3, 7, 10],
    waveform: 'sine',
    bassDrive: 0.35,
    arpSpeed: 1,
    drumStyle: 'lofi',
  },
  {
    id: 'track-15',
    title: 'Hyper Speed Run',
    artist: 'SpeedRunner',
    genre: 'Gaming',
    bpm: 144,
    durationSec: 8,
    accentColor: '#A855F7',
    rootMidi: 56,
    progression: [0, 5, 7, 12],
    waveform: 'square',
    bassDrive: 0.78,
    arpSpeed: 4,
    drumStyle: 'edm',
  },
  {
    id: 'track-16',
    title: 'Lazer Şousu',
    artist: 'ElectroAZ',
    genre: 'Electronic',
    bpm: 128,
    durationSec: 8,
    accentColor: '#06B6D4',
    rootMidi: 51,
    progression: [0, 7, 10, 3],
    waveform: 'saw',
    bassDrive: 0.82,
    arpSpeed: 4,
    drumStyle: 'edm',
  },
  {
    id: 'track-17',
    title: 'Yaz Küləyi',
    artist: 'Nigar Acoustic',
    genre: 'Chill',
    bpm: 96,
    durationSec: 8,
    accentColor: '#84CC16',
    rootMidi: 57,
    progression: [0, 4, 7, 11],
    waveform: 'triangle',
    bassDrive: 0.3,
    arpSpeed: 2,
    drumStyle: 'lofi',
  },
  {
    id: 'track-18',
    title: 'Tokio Drift Phonk',
    artist: 'DriftGod',
    genre: 'Phonk',
    bpm: 136,
    durationSec: 8,
    accentColor: '#E11D48',
    rootMidi: 44,
    progression: [0, 3, 7, 8],
    waveform: 'saw',
    bassDrive: 0.94,
    arpSpeed: 2,
    drumStyle: 'phonk',
  },
  {
    id: 'track-19',
    title: 'Ulduz Tozu',
    artist: 'DreamWave',
    genre: 'Synthwave',
    bpm: 114,
    durationSec: 8,
    accentColor: '#C084FC',
    rootMidi: 54,
    progression: [0, 4, 7, 12],
    waveform: 'triangle',
    bassDrive: 0.55,
    arpSpeed: 4,
    drumStyle: 'pop',
  },
  {
    id: 'track-20',
    title: 'Boss Fight 99',
    artist: 'PixelBoss',
    genre: 'Arcade',
    bpm: 142,
    durationSec: 8,
    accentColor: '#DC2626',
    rootMidi: 49,
    progression: [0, 1, 6, 7],
    waveform: 'square',
    bassDrive: 0.85,
    arpSpeed: 4,
    drumStyle: 'trap',
  },
  {
    id: 'track-21',
    title: 'Şəhər İşıqları',
    artist: 'Elvin Beats',
    genre: 'Trap',
    bpm: 126,
    durationSec: 8,
    accentColor: '#2563EB',
    rootMidi: 48,
    progression: [0, 3, 7, 5],
    waveform: 'triangle',
    bassDrive: 0.84,
    arpSpeed: 2,
    drumStyle: 'trap',
  },
  {
    id: 'track-22',
    title: 'Yay Tətili',
    artist: 'SunClub',
    genre: 'Dance',
    bpm: 122,
    durationSec: 8,
    accentColor: '#FBBF24',
    rootMidi: 58,
    progression: [0, 4, 7, 9],
    waveform: 'triangle',
    bassDrive: 0.65,
    arpSpeed: 2,
    drumStyle: 'pop',
  },
  {
    id: 'track-23',
    title: 'Qaranlıq Gecə',
    artist: 'Noir808',
    genre: 'Drill',
    bpm: 140,
    durationSec: 8,
    accentColor: '#475569',
    rootMidi: 45,
    progression: [0, 1, 4, 7],
    waveform: 'saw',
    bassDrive: 0.93,
    arpSpeed: 2,
    drumStyle: 'drill',
  },
  {
    id: 'track-24',
    title: 'Retro Joystick',
    artist: 'ChiptuneLab',
    genre: 'Arcade',
    bpm: 130,
    durationSec: 8,
    accentColor: '#10B981',
    rootMidi: 62,
    progression: [0, 4, 7, 12],
    waveform: 'square',
    bassDrive: 0.5,
    arpSpeed: 4,
    drumStyle: 'pop',
  },
  {
    id: 'track-25',
    title: 'Okean Sükutu',
    artist: 'AquaChill',
    genre: 'Lo-Fi',
    bpm: 82,
    durationSec: 8,
    accentColor: '#38BDF8',
    rootMidi: 54,
    progression: [0, 4, 7, 11],
    waveform: 'sine',
    bassDrive: 0.28,
    arpSpeed: 1,
    drumStyle: 'lofi',
  },
  {
    id: 'track-26',
    title: 'Mega Victory',
    artist: 'ChampAudio',
    genre: 'Gaming',
    bpm: 132,
    durationSec: 8,
    accentColor: '#F59E0B',
    rootMidi: 56,
    progression: [0, 4, 7, 12],
    waveform: 'saw',
    bassDrive: 0.72,
    arpSpeed: 4,
    drumStyle: 'edm',
  },
  {
    id: 'track-27',
    title: 'Buz Kristalı',
    artist: 'FrostSynth',
    genre: 'Electronic',
    bpm: 118,
    durationSec: 8,
    accentColor: '#67E8F9',
    rootMidi: 55,
    progression: [0, 3, 7, 10],
    waveform: 'sine',
    bassDrive: 0.55,
    arpSpeed: 4,
    drumStyle: 'pop',
  },
  {
    id: 'track-28',
    title: 'Əfsanə Final',
    artist: 'RoLegend',
    genre: 'Phonk',
    bpm: 138,
    durationSec: 8,
    accentColor: '#FB7185',
    rootMidi: 47,
    progression: [0, 3, 5, 7],
    waveform: 'saw',
    bassDrive: 0.92,
    arpSpeed: 2,
    drumStyle: 'phonk',
  },
];

const wavUrlCache = new Map<string, string>();

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function sampleWave(type: RoScrollMusicTrack['waveform'], phase: number): number {
  const p = phase - Math.floor(phase);
  if (type === 'sine') return Math.sin(p * Math.PI * 2);
  if (type === 'triangle') return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
  if (type === 'square') return p < 0.5 ? 0.75 : -0.75;
  // sawtooth
  return 2 * p - 1;
}

export function getRoScrollMusicTrack(id: string | null | undefined): RoScrollMusicTrack | null {
  if (!id) return null;
  return ROSCROLL_MUSIC_LIBRARY.find((t) => t.id === id) || null;
}

export function renderMusicTrackWavUrl(trackId: string): string {
  const cached = wavUrlCache.get(trackId);
  if (cached) return cached;

  const track = getRoScrollMusicTrack(trackId) || ROSCROLL_MUSIC_LIBRARY[0];
  const sampleRate = 22050;
  const beatDur = 60 / track.bpm;
  // Exactly 16 beats so loops are bar-aligned (~7 to 11s)
  const totalBeats = 16;
  const duration = totalBeats * beatDur;
  const numSamples = Math.floor(sampleRate * duration);

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let leadPhase = 0;
  let bassPhase = 0;
  let padPhase = 0;
  let noiseSeed = 1337;

  const nextNoise = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed / 1073741823.5) - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatDur;
    const beatIndex = Math.floor(beatPos);
    const beatFrac = beatPos - beatIndex;
    const barIndex = Math.floor(beatIndex / 4) % track.progression.length;
    const chordRoot = track.rootMidi + track.progression[barIndex];

    // Kick on beats 0, 1, 2, 3 (syncopated for drill/trap/phonk)
    const kickTrig =
      track.drumStyle === 'drill' || track.drumStyle === 'trap'
        ? beatIndex % 4 === 0 || (beatIndex % 4 === 2 && beatFrac > 0.5)
        : true;
    const kT = kickTrig ? beatFrac * beatDur : 1;
    const kickEnv = kT < 0.14 ? Math.exp(-kT * 24) : 0;
    const kickFreq = 125 * Math.exp(-kT * 20) + 46;
    const kick = kickEnv * Math.sin(2 * Math.PI * kickFreq * kT) * (0.55 + track.bassDrive * 0.3);

    // Snare / clap on beats 1 and 3
    const isSnareBeat = beatIndex % 2 === 1;
    const sT = isSnareBeat ? beatFrac * beatDur : 1;
    const snareEnv = sT < 0.13 ? Math.exp(-sT * 28) : 0;
    const snare = snareEnv * nextNoise() * (track.drumStyle === 'lofi' ? 0.2 : 0.36);

    // Hi-hat on 8ths or 16ths
    const hatDiv = track.drumStyle === 'trap' || track.drumStyle === 'drill' ? 4 : 2;
    const hatFrac = (beatPos * hatDiv) % 1;
    const hT = hatFrac * (beatDur / hatDiv);
    const hatEnv = hT < 0.045 ? Math.exp(-hT * 75) : 0;
    const hat = hatEnv * nextNoise() * 0.14;

    // Bass line
    const bassFreq = midiToHz(chordRoot - 12);
    bassPhase += bassFreq / sampleRate;
    const bassEnv = 0.75 + 0.25 * (1 - beatFrac);
    const bass =
      (Math.sin(bassPhase * Math.PI * 2) * 0.7 + sampleWave('triangle', bassPhase) * 0.3) *
      bassEnv *
      (0.28 + track.bassDrive * 0.25);

    // Melodic Arp Lead
    const arpStep = Math.floor(beatPos * track.arpSpeed);
    const arpFrac = (beatPos * track.arpSpeed) % 1;
    const scaleInterval = track.progression[arpStep % track.progression.length];
    const octaveShift = arpStep % 3 === 2 ? 12 : 0;
    const leadFreq = midiToHz(chordRoot + 12 + scaleInterval + octaveShift);
    leadPhase += leadFreq / sampleRate;
    const leadEnv = Math.exp(-arpFrac * 3.4);
    const lead = sampleWave(track.waveform, leadPhase) * leadEnv * 0.22;

    // Warm Pad
    const padFreq = midiToHz(chordRoot + 7);
    padPhase += padFreq / sampleRate;
    const pad = Math.sin(padPhase * Math.PI * 2) * 0.12;

    // Soft limiter
    let mix = kick + snare + hat + bass + lead + pad;
    mix = Math.tanh(mix * 1.15) * 0.85;
    const pcm = Math.max(-32767, Math.min(32767, Math.round(mix * 32767)));
    view.setInt16(44 + i * 2, pcm, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  wavUrlCache.set(trackId, url);
  return url;
}
