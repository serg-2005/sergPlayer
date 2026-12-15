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
  [/^(mp2v|mpeg2|v_mpeg2)/i, 'MPEG-2'],
  [/^(mp4v|xvid|divx|dx50|fmp4)/i, 'MPEG-4'],
  [/^(mjpg|mjpeg)/i, 'MJPEG'],
  [/^(dvh|dolby)/i, 'Dolby Vision'],
];

const AUDIO: [RegExp, string][] = [
  [/^(mp4a\.69|mp4a\.6b|mp3)/i, 'MP3'],
  [/^(mp2)/i, 'MP2'],
  [/^(mp4a|aac)/i, 'AAC'],
  [/^(ac-3|ac3)/i, 'AC-3'],
  [/^(ec-3|eac3)/i, 'E-AC-3'],
  [/^(dts|dtsc|dtsh|dtse|dtsl)/i, 'DTS'],
  [/^(mlpa|truehd)/i, 'TrueHD'],
  [/^(opus)/i, 'Opus'],
  [/^(vorbis)/i, 'Vorbis'],
  [/^(flac)/i, 'FLAC'],
  [/^(alac)/i, 'ALAC'],
  [/^(pcm|lpcm)/i, 'PCM'],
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
