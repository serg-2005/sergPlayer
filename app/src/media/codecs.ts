/** Human-readable names for the codec strings found in HLS playlists. */
export interface CodecLabels {
  video?: string;
  audio?: string;
}

const VIDEO: [RegExp, string][] = [
  [/^(avc1|avc3|h264)/i, 'H.264'],
  [/^(hvc1|hev1|h265|hevc)/i, 'H.265'],
  [/^(av01|av1)/i, 'AV1'],
  [/^(vp09|vp9)/i, 'VP9'],
  [/^(vp08|vp8)/i, 'VP8'],
  [/^(mp4v)/i, 'MPEG-4'],
  [/^(dvh|dolby)/i, 'Dolby Vision'],
];

const AUDIO: [RegExp, string][] = [
  [/^(mp4a|aac)/i, 'AAC'],
  [/^(ac-3|ac3)/i, 'AC-3'],
  [/^(ec-3|eac3)/i, 'E-AC-3'],
  [/^(opus)/i, 'Opus'],
  [/^(vorbis)/i, 'Vorbis'],
  [/^(flac)/i, 'FLAC'],
  [/^(mp3)/i, 'MP3'],
  [/^(alac)/i, 'ALAC'],
];

function label(value: string | undefined, table: [RegExp, string][]): string | undefined {
  const codec = String(value || '').trim();
  if (!codec) return undefined;
  for (const [pattern, name] of table) if (pattern.test(codec)) return name;
  // Unknown but present: show the family prefix rather than nothing.
  return codec.split('.')[0].slice(0, 12).toUpperCase();
}

/** Splits a level's codec fields into labels for the player overlay. */
export function describeCodecs(videoCodec?: string, audioCodec?: string): CodecLabels {
  return { video: label(videoCodec, VIDEO), audio: label(audioCodec, AUDIO) };
}
