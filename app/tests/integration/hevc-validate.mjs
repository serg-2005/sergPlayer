/**
 * HEVC (H.265) MKV → fMP4 validation. Remuxes a real public H.265 MP4 into a
 * Matroska file (V_MPEGH/ISO/HEVC, CodecPrivate = hvcC, BlockGroups for non-sync
 * frames), runs MkvDemuxer, and round-trips the fMP4 through mp4box.js.
 * Run: node tests/integration/hevc-validate.mjs
 */
import { createFile, DataStream } from 'mp4box';
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..', '..');
const SAMPLES = 'D:/test/webos/mkv-samples';

const tmp = mkdtempSync(join(tmpdir(), 'hevc-'));
const bundlePath = join(tmp, 'mkv-demux.bundle.mjs');
await build({ entryPoints: [join(appRoot, 'src/media/mkv-demux.ts')], bundle: true, format: 'esm', platform: 'node', outfile: bundlePath, logLevel: 'silent' });
const { MkvDemuxer } = await import(pathToFileURL(bundlePath).href);

function sizeVint(value) {
  for (let len = 1; len <= 8; len++) {
    if (value < 2 ** (7 * len) - 1) {
      const out = new Array(len).fill(0);
      let v = value + 2 ** (7 * len);
      for (let i = len - 1; i >= 0; i--) { out[i] = v & 0xff; v = Math.floor(v / 256); }
      return out;
    }
  }
  throw new Error('size too large');
}
const elem = (id, data) => [...id, ...sizeVint(data.length), ...data];
function uintBytes(value) { if (value === 0) return [0]; const out = []; let v = value; while (v > 0) { out.unshift(v & 0xff); v = Math.floor(v / 256); } return out; }
function float64(v) { const b = Buffer.alloc(8); b.writeDoubleBE(v, 0); return [...b]; }
const strBytes = (s) => [...Buffer.from(s, 'latin1')];
function boxBytes(box) { const ds = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); box.write(ds); return new Uint8Array(ds.buffer); }

function loadMp4(path) {
  return new Promise((resolve, reject) => {
    const b = readFileSync(path);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); ab.fileStart = 0;
    const file = createFile();
    file.onError = (m, msg) => reject(new Error(`${m}: ${msg}`));
    file.onReady = (info) => {
      const vt = info.videoTracks[0];
      const trak = file.getTrackById(vt.id);
      const entry = trak.mdia.minf.stbl.stsd.entries[0];
      const hvcC = boxBytes(entry.hvcC).subarray(8);
      const vs = [];
      file.setExtractionOptions(vt.id, 'v', { nbSamples: 1e9 });
      file.onSamples = (id, u, samples) => vs.push(...samples);
      file.start(); file.flush();
      resolve({ vt, hvcC, vs, mp4Codec: vt.codec });
    };
    file.appendBuffer(ab);
  });
}

function remuxHevcMkv(mp4) {
  const vt = mp4.vt;
  const SCALE = 1_000_000;
  const vDefaultNs = Math.round((vt.movie_duration / vt.nb_samples / vt.movie_timescale) * 1e9);
  const width = vt.video?.width || vt.track_width || 1280;
  const height = vt.video?.height || vt.track_height || 720;
  const blocks = mp4.vs.map((s) => ({
    ptsMs: Math.round((s.cts / vt.timescale) * 1000),
    dtsMs: Math.round((s.dts / vt.timescale) * 1000),
    key: s.is_sync, durMs: Math.round((s.duration / vt.timescale) * 1000), data: s.data,
  }));
  blocks.sort((a, b) => a.dtsMs - b.dtsMs);
  const durationMs = Math.max(...blocks.map((b) => b.ptsMs + b.durMs));
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)), ...elem([0x42, 0xf7], uintBytes(1)),
    ...elem([0x42, 0xf2], uintBytes(4)), ...elem([0x42, 0xf3], uintBytes(8)),
    ...elem([0x42, 0x82], strBytes('matroska')), ...elem([0x42, 0x87], uintBytes(4)), ...elem([0x42, 0x85], uintBytes(2)),
  ]);
  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(SCALE)), ...elem([0x44, 0x89], float64(durationMs)),
  ]);
  const videoEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)), ...elem([0x83], uintBytes(1)),
    ...elem([0x86], strBytes('V_MPEGH/ISO/HEVC')), ...elem([0x63, 0xa2], [...mp4.hvcC]),
    ...elem([0x23, 0xe3, 0x83], uintBytes(vDefaultNs)),
    ...elem([0xe0], [...elem([0xb0], uintBytes(width)), ...elem([0xba], uintBytes(height))]),
  ]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], videoEntry);
  const clusters = [];
  let cur = null; let prevDts = 0;
  for (const b of blocks) {
    if (!cur || (b.key && b.ptsMs - cur.timecode >= 1000) || b.ptsMs - cur.timecode > 30000) { cur = { timecode: b.ptsMs, children: [] }; clusters.push(cur); }
    const rel = b.ptsMs - cur.timecode;
    const relBytes = [(rel >> 8) & 0xff, rel & 0xff];
    const trackV = sizeVint(1);
    if (b.key) {
      cur.children.push(elem([0xa3], [...trackV, ...relBytes, 0x80, ...b.data]));
    } else {
      const block = elem([0xa1], [...trackV, ...relBytes, 0x00, ...b.data]);
      const ref = elem([0xfb], [0xff]);
      const dur = elem([0x9b], uintBytes(b.durMs || 1));
      cur.children.push(elem([0xa0], [...block, ...ref, ...dur]));
    }
    prevDts = b.dtsMs;
  }
  void prevDts;
  const clusterBytes = clusters.map((c) => elem([0x1f, 0x43, 0xb6, 0x75], [...elem([0xe7], uintBytes(c.timecode)), ...c.children.flat()]));
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...info, ...tracks, ...clusterBytes.flat()];
  return new Uint8Array([...ebml, ...segment]);
}

function runDemuxer(bytes) {
  return new Promise((resolve, reject) => {
    const d = new MkvDemuxer(); const segments = []; let info = null; const errors = [];
    d.onError = (r) => errors.push(r); d.onReady = (i) => { info = i; }; d.onSegment = (s) => segments.push(s);
    d.setFileSize(bytes.length);
    const CH = 512 * 1024;
    for (let off = 0; off < bytes.length; off += CH) {
      const sl = bytes.slice(off, Math.min(off + CH, bytes.length));
      const buf = sl.buffer; buf.fileStart = off;
      d.appendBuffer(buf, off + CH >= bytes.length);
    }
    d.flush();
    if (!info) reject(new Error('never ready: ' + errors.join(',')));
    else resolve({ info, segments, errors });
  });
}

function parseFmp4(init, segments) {
  return new Promise((resolve, reject) => {
    const file = createFile(); const out = { tracks: [], samples: {}, errors: [] }; let offset = 0;
    file.onError = (m, msg) => out.errors.push(`${m}: ${msg}`);
    file.onReady = (info) => {
      for (const t of [...info.videoTracks, ...info.audioTracks]) {
        out.tracks.push({ id: t.id, codec: t.codec, timescale: t.timescale });
        out.samples[t.id] = []; file.setExtractionOptions(t.id, t.id, { nbSamples: 1e9 });
      }
      file.onSamples = (id, u, ss) => { for (const s of ss) out.samples[id].push({ dts: s.dts, cts: s.cts, duration: s.duration, is_sync: s.is_sync, size: s.size }); };
      file.start();
      for (const seg of segments) { const buf = seg; buf.fileStart = offset; offset += seg.byteLength; file.appendBuffer(buf); }
      file.flush(); resolve(out);
    };
    const ib = init; ib.fileStart = 0; offset = init.byteLength; file.appendBuffer(ib);
  });
}

const failures = [];
const mp4 = await loadMp4(join(SAMPLES, 'bbb_h265.mp4'));
console.log(`source H.265: ${mp4.vs.length} samples, mp4box codec ${mp4.mp4Codec}, hvcC ${mp4.hvcC.length} bytes`);
const mkv = remuxHevcMkv(mp4);
writeFileSync(join(SAMPLES, 'bbb-hevc-remux.mkv'), mkv);
console.log(`remuxed HEVC MKV: ${mkv.length} bytes`);
const { info, segments, errors } = await runDemuxer(mkv);
console.log(`ready: codecs=${info.codecs} segments=${segments.length} demuxErrors=${errors.length}`);
// codec string should match mp4box's (hvc1 vs hev1 prefix aside)
const expected = mp4.mp4Codec.replace(/^hev1/, 'hvc1');
if (info.codecs !== expected) { console.log(`  codec mismatch: got ${info.codecs}, expected ${expected}`); failures.push(`codec ${info.codecs} != ${expected}`); }
else console.log(`  codec string OK: ${info.codecs}`);
if (errors.length) failures.push('demux errors: ' + errors.join(','));
const parsed = await parseFmp4(info.initSegment, segments);
if (parsed.errors.length) { console.log('  mp4box ERRORS:', parsed.errors.slice(0, 3)); failures.push('mp4box: ' + parsed.errors[0]); }
else console.log('  mp4box parse OK; tracks:', parsed.tracks.map((t) => `${t.codec}@${t.timescale}`).join(' '));
for (const t of parsed.tracks) {
  const s = parsed.samples[t.id] || [];
  let reg = 0; for (let i = 1; i < s.length; i++) if (s[i].dts <= s[i - 1].dts) reg++;
  console.log(`  track ${t.id}: ${s.length} samples, DTS regressions ${reg}, sync ${s.filter((x) => x.is_sync).length}`);
  if (s.length !== mp4.vs.length) failures.push(`sample count ${s.length} != ${mp4.vs.length}`);
  if (reg) failures.push(`DTS regressions ${reg}`);
}
console.log('\n' + (failures.length ? 'FAILURES:\n' + failures.map((f) => '  ✗ ' + f).join('\n') : 'HEVC VALIDATION PASSED'));
process.exit(failures.length ? 1 : 0);