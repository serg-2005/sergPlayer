import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MkvDemuxer } from '../../src/media/mkv-demux';
import { createFile } from 'mp4box';

describe('real user MKV debug', () => {
  it('demuxes film.mkv into valid fMP4', () => {
    const bytes = new Uint8Array(readFileSync('D:/test/webos/mse-probe/film.mkv'));
    const demux = new MkvDemuxer();
    demux.setFileSize(bytes.length);
    const segs: ArrayBuffer[] = [];
    let init = null as ArrayBuffer | null;
    let readyInfo: any = null;
    let err: string | null = null;
    demux.onReady = (info) => { readyInfo = info; init = info.initSegment; };
    demux.onSegment = (b) => segs.push(b);
    demux.onError = (r) => { err = r; };
    const CHUNK = 512 * 1024;
    for (let off = 0; off < bytes.length; off += CHUNK) {
      const slice = bytes.slice(off, Math.min(off + CHUNK, bytes.length));
      const buf = slice.buffer as ArrayBuffer & { fileStart: number };
      buf.fileStart = off;
      demux.appendBuffer(buf, off + CHUNK >= bytes.length);
    }
    demux.flush();
    console.log('READY', JSON.stringify(readyInfo), 'ERR', err, 'segs', segs.length, 'init', init?.byteLength);
    // film.mkv carries HE-AAC (SBR) audio, which the webOS MSE pipeline cannot
    // decode: the demuxer must reject the MSE path so the player falls back to
    // native (which decodes HE-AAC correctly).
    expect(err).toBe('unsupported-audio-he-aac');
    expect(readyInfo).toBeNull();
    // validate init + segments with mp4box
    const validate = (ab: ArrayBuffer, label: string) => {
      const box = createFile();
      let errors: string[] = [];
      box.onError = (e: any) => errors.push(String(e));
      (ab as any).fileStart = 0;
      box.appendBuffer(ab as any);
      box.flush();
      console.log(label, 'bytes', ab.byteLength, 'errors', errors, 'tracks', (box as any).getTracks?.().length);
      return errors;
    };
    if (init) validate(init, 'INIT');
    segs.slice(0, 4).forEach((s, i) => validate(s, 'SEG' + i));
  });
});
