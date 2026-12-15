import { describe, expect, it } from 'vitest';
import { describeCodecs } from '../../src/media/codecs';

describe('codec labels', () => {
  it('names common HLS video and audio codecs', () => {
    expect(describeCodecs('avc1.64001f', 'mp4a.40.2')).toEqual({ video: 'H.264', audio: 'AAC' });
    expect(describeCodecs('hvc1.2.4.L120.B0', 'ec-3')).toEqual({ video: 'H.265', audio: 'E-AC-3' });
    expect(describeCodecs('av01.0.08M.08', 'opus')).toEqual({ video: 'AV1', audio: 'Opus' });
    expect(describeCodecs('vp09.00.10.08', 'vorbis')).toEqual({ video: 'VP9', audio: 'Vorbis' });
    expect(describeCodecs('xvid', 'mp4a.6b')).toEqual({ video: 'MPEG-4', audio: 'MP3' });
    expect(describeCodecs('mpeg2', 'dts')).toEqual({ video: 'MPEG-2', audio: 'DTS' });
    expect(describeCodecs('h264', 'truehd')).toEqual({ video: 'H.264', audio: 'TrueHD' });
  });

  it('handles missing and unknown codecs', () => {
    expect(describeCodecs(undefined, undefined)).toEqual({ video: undefined, audio: undefined });
    expect(describeCodecs('', '')).toEqual({ video: undefined, audio: undefined });
    expect(describeCodecs('xyz.1', 'abc')).toEqual({ video: 'XYZ', audio: 'ABC' });
  });
});
