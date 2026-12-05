/**
 * Local validation of the MKV → fMP4 MSE path against REAL media.
 *
 * 1. Remuxes a real public MP4 (H.264 High + AAC-LC, with B-frames) into a
 *    structurally faithful Matroska file: BlockGroups + ReferenceBlock for
 *    non-sync frames, Xiph-laced audio, multiple clusters, unknown-size Segment.
 *    Block timecodes carry PTS (as real Matroska muxers do), blocks are written
 *    in decode order.
 * 2. Feeds the MKV bytes through MkvDemuxer in 512 KB chunks (like the torrent
 *    feeder) and collects the init + media segments.
 * 3. Validates the fMP4 with mp4box.js: parse errors, track/codec/timescale,
 *    sample counts, DTS monotonicity, PTS recovery vs the source MP4, durations,
 *    sync flags, sample data integrity (data_offset), and the MSE fragment
 *    invariant (no decode-time overlap / regression between fragments).
 *
 * Run: node tests/integration/mkv-real-validate.mjs [file.mkv ...]
 * With no args it remuxes D:/test/webos/mkv-samples/sintel.mp4 and also checks
 * any *.mkv passed on the command line.
 */
import { createFile, DataStream } from 'mp4box';
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..', '..');
const SAMPLES = 'D:/test/webos/mkv-samples';

// ─── bundle the TS demuxer for Node ─────────────────────────────────────────
const tmp = mkdtempSync(join(tmpdir(), 'mkv-validate-'));
const bundlePath = join(tmp, 'mkv-demux.bundle.mjs');
await build({
  entryPoints: [join(appRoot, 'src/media/mkv-demux.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundlePath,
  logLevel: 'silent',
});
const { MkvDemuxer } = await import(pathToFileURL(bundlePath).href);

// ─── EBML writer ────────────────────────────────────────────────────────────
function sizeVint(value) {
  for (let len = 1; len <= 8; len++) {
    const max = 2 ** (7 * len) - 1;
    if (value < max) {
      const out = new Array(len).fill(0);
      let v = value + 2 ** (7 * len); // length marker in the first byte
      for (let i = len - 1; i >= 0; i--) {
        out[i] = v & 0xff;
        v = Math.floor(v / 256);
      }
      return out;
    }
  }
  throw new Error('size too large');
}
function elem(id, data) {
  return [...id, ...sizeVint(data.length), ...data];
}
function uintBytes(value) {
  if (value === 0) return [0];
  const out = [];
  let v = value;
  while (v > 0) {
    out.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return out;
}
function float64Bytes(value) {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(value, 0);
  return [...b];
}
function strBytes(s) {
  return [...Buffer.from(s, 'latin1')];
}
function sintBytes(v) {
  if (v >= -128 && v <= 127) return [v & 0xff];
  const b = Buffer.alloc(2);
  b.writeInt16BE(v, 0);
  return [...b];
}

// ─── MP4 → MKV remux ────────────────────────────────────────────────────────
function boxBytes(box) {
  const ds = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
  box.write(ds);
  return new Uint8Array(ds.buffer);
}

function extractAvcC(file, trackId) {
  const trak = file.getTrackById(trackId);
  const entry = trak.mdia.minf.stbl.stsd.entries[0];
  const bytes = boxBytes(entry.avcC);
  return bytes.subarray(8); // strip box header → AVCDecoderConfigurationRecord
}
function extractAsc(file, trackId) {
  const trak = file.getTrackById(trackId);
  const entry = trak.mdia.minf.stbl.stsd.entries[0];
  const esds = boxBytes(entry.esds);
  // walk descriptors to DecSpecificInfo (tag 5)
  let pos = 12; // box header 8 + fullbox 4
  function findTag(p, end, want) {
    while (p < end) {
      const tag = esds[p++];
      let len = 0;
      for (;;) {
        const b = esds[p++];
        len = (len << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      if (tag === want) return { start: p, len };
      // descend into container tags 3 (ES) and 4 (DecoderConfig)
      if (tag === 3) {
        const r = findTag(p + 3, p + len, want);
        if (r) return r;
      } else if (tag === 4) {
        const r = findTag(p + 13, p + len, want);
        if (r) return r;
      }
      p += len;
    }
    return null;
  }
  const dsi = findTag(pos, esds.length, 5);
  if (!dsi) throw new Error('no DecSpecificInfo in esds');
  return esds.subarray(dsi.start, dsi.start + dsi.len);
}

function loadMp4(path) {
  return new Promise((resolve, reject) => {
    const b = readFileSync(path);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    ab.fileStart = 0;
    const file = createFile();
    file.onError = (m, msg) => reject(new Error(`${m}: ${msg}`));
    file.onReady = (info) => {
      const vt = info.videoTracks[0];
      const at = info.audioTracks[0];
      const out = { video: null, audio: null, avcC: null, asc: null, info };
      const want = [];
      if (vt) {
        out.avcC = extractAvcC(file, vt.id);
        out.videoTrack = vt;
        file.setExtractionOptions(vt.id, 'v', { nbSamples: 1e9 });
        want.push(vt.id);
      }
      if (at) {
        out.asc = extractAsc(file, at.id);
        out.audioTrack = at;
        file.setExtractionOptions(at.id, 'a', { nbSamples: 1e9 });
        want.push(at.id);
      }
      const vs = [];
      const as = [];
      file.onSamples = (id, user, samples) => {
        if (user === 'v') vs.push(...samples);
        else as.push(...samples);
      };
      file.start();
      file.flush();
      out.video = vs;
      out.audio = as;
      resolve(out);
    };
    file.appendBuffer(ab);
  });
}

/** Remux extracted MP4 samples into a real-structure Matroska byte stream. */
function remuxToMkv(mp4) {
  const vt = mp4.videoTrack;
  const at = mp4.audioTrack;
  const vTimescale = vt.timescale;
  const aTimescale = at ? at.timescale : 48000;
  const SCALE = 1_000_000; // 1 ms
  const vDefaultNs = Math.round((vt.movie_duration / vt.nb_samples / vt.movie_timescale) * 1e9);
  const width = vt.video?.width || vt.track_width || 1280;
  const height = vt.video?.height || vt.track_height || 720;

  // Build block list in decode order with PTS-based timecodes (ms).
  const blocks = [];
  for (const s of mp4.video) {
    const ptsMs = Math.round((s.cts / vTimescale) * 1000);
    const dtsMs = Math.round((s.dts / vTimescale) * 1000);
    blocks.push({
      track: 1, kind: 'video', ptsMs, dtsMs, key: s.is_sync,
      durMs: Math.round((s.duration / vTimescale) * 1000),
      frames: [s.data], lacing: 0,
    });
  }
  if (at) {
    // Xiph-laced audio: group 8 AAC frames per block (exercises lacing split).
    const GROUP = 8;
    for (let i = 0; i < mp4.audio.length; i += GROUP) {
      const group = mp4.audio.slice(i, i + GROUP);
      const ptsMs = Math.round((group[0].dts / aTimescale) * 1000);
      blocks.push({
        track: 2, kind: 'audio', ptsMs, dtsMs: ptsMs, key: true,
        durMs: Math.round((group.length * 1024 / aTimescale) * 1000),
        frames: group.map((s) => s.data), lacing: 1,
      });
    }
  }
  blocks.sort((a, b) => a.dtsMs - b.dtsMs || a.track - b.track);

  const durationMs = Math.max(...blocks.map((b) => b.ptsMs + b.durMs));

  // EBML header (ids verified against a real Lavf-muxed MKV).
  const ebmlFinal = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)), // EBMLVersion
    ...elem([0x42, 0xf7], uintBytes(1)), // EBMLReadVersion
    ...elem([0x42, 0xf2], uintBytes(4)), // EBMLMaxIDLength
    ...elem([0x42, 0xf3], uintBytes(8)), // EBMLMaxSizeLength
    ...elem([0x42, 0x82], strBytes('matroska')), // DocType
    ...elem([0x42, 0x87], uintBytes(4)), // DocTypeVersion
    ...elem([0x42, 0x85], uintBytes(2)), // DocTypeReadVersion
  ]);

  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(SCALE)),
    ...elem([0x4d, 0x80], strBytes('validate-remux')), // MuxingApp
    ...elem([0x57, 0x41], strBytes('validate-remux')), // WritingApp
    ...elem([0x44, 0x89], float64Bytes(durationMs)), // Duration in scale units
  ]);

  const videoEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)),
    ...elem([0x73, 0xc5], uintBytes(1)), // TrackUID
    ...elem([0x83], uintBytes(1)), // video
    ...elem([0x86], strBytes('V_MPEG4/ISO/AVC')),
    ...elem([0x63, 0xa2], [...mp4.avcC]),
    ...elem([0x23, 0xe3, 0x83], uintBytes(vDefaultNs)),
    ...elem([0xe0], [
      ...elem([0xb0], uintBytes(width)),
      ...elem([0xba], uintBytes(height)),
    ]),
  ]);
  const trackEntries = [videoEntry];
  if (at) {
    trackEntries.push(elem([0xae], [
      ...elem([0xd7], uintBytes(2)),
      ...elem([0x73, 0xc5], uintBytes(2)),
      ...elem([0x83], uintBytes(2)), // audio
      ...elem([0x86], strBytes('A_AAC')),
      ...elem([0x63, 0xa2], [...mp4.asc]),
      ...elem([0x23, 0xe3, 0x83], uintBytes(Math.round((1024 / aTimescale) * 1e9))),
      ...elem([0xe1], [
        ...elem([0xb5], float64Bytes(aTimescale)),
        ...elem([0x9f], uintBytes(2)),
      ]),
    ]));
  }
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], trackEntries.flat());

  // Clusters: new cluster at each video keyframe once >= 1000 ms elapsed.
  const clusters = [];
  let cur = null;
  let prevVideoDtsMs = 0;
  for (const b of blocks) {
    if (!cur || (b.kind === 'video' && b.key && b.ptsMs - cur.timecode >= 1000) || b.ptsMs - cur.timecode > 30000) {
      cur = { timecode: b.ptsMs, children: [] };
      clusters.push(cur);
    }
    const rel = b.ptsMs - cur.timecode;
    const relBytes = [(rel >> 8) & 0xff, rel & 0xff];
    const trackV = sizeVint(b.track);
    if (b.kind === 'video' && b.key) {
      const body = [...trackV, ...relBytes, 0x80, ...b.frames[0]];
      cur.children.push(elem([0xa3], body));
    } else if (b.kind === 'video') {
      const delta = b.dtsMs - prevVideoDtsMs || -1;
      const block = elem([0xa1], [...trackV, ...relBytes, 0x00, ...b.frames[0]]);
      const ref = elem([0xfb], sintBytes(-Math.abs(delta || 1)));
      const dur = elem([0x9b], uintBytes(b.durMs || Math.round(vDefaultNs / 1e6)));
      cur.children.push(elem([0xa0], [...block, ...ref, ...dur]));
    } else {
      // Xiph lacing
      const n = b.frames.length;
      const sizes = [];
      for (let i = 0; i < n - 1; i++) {
        let s = b.frames[i].length;
        while (s >= 255) { sizes.push(255); s -= 255; }
        sizes.push(s);
      }
      const flags = 0x80 | (1 << 1); // keyframe + Xiph lacing
      const body = [...trackV, ...relBytes, flags, n - 1, ...sizes];
      for (const f of b.frames) body.push(...f);
      cur.children.push(elem([0xa3], body));
    }
    if (b.kind === 'video') prevVideoDtsMs = b.dtsMs;
  }
  const clusterBytes = clusters.map((c) =>
    elem([0x1f, 0x43, 0xb6, 0x75], [
      ...elem([0xe7], uintBytes(c.timecode)),
      ...c.children.flat(),
    ]),
  );

  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...info, ...tracks, ...clusterBytes.flat()];
  return { bytes: new Uint8Array([...ebmlFinal, ...segment]), durationMs, blocks, clusters: clusters.length };
}

// ─── demuxer run ────────────────────────────────────────────────────────────
function runDemuxer(bytes, chunkSize = 512 * 1024) {
  return new Promise((resolve, reject) => {
    const demuxer = new MkvDemuxer();
    const segments = [];
    let info = null;
    const errors = [];
    demuxer.onError = (r) => errors.push(r);
    demuxer.onReady = (i) => { info = i; };
    demuxer.onSegment = (s) => segments.push(s);
    demuxer.setFileSize(bytes.length);
    for (let off = 0; off < bytes.length; off += chunkSize) {
      const slice = bytes.slice(off, Math.min(off + chunkSize, bytes.length));
      const buf = slice.buffer;
      buf.fileStart = off;
      demuxer.appendBuffer(buf, off + chunkSize >= bytes.length);
    }
    demuxer.flush();
    if (!info) reject(new Error(`demuxer never ready; errors=${errors.join(',')}`));
    else resolve({ info, segments, errors });
  });
}

// ─── fMP4 validation with mp4box ────────────────────────────────────────────
function parseFmp4(init, segments) {
  return new Promise((resolve, reject) => {
    const file = createFile();
    const out = { tracks: [], samples: {}, errors: [] };
    let offset = 0;
    file.onError = (m, msg) => { out.errors.push(`${m}: ${msg}`); };
    file.onReady = (info) => {
      out.info = info;
      for (const t of [...info.videoTracks, ...info.audioTracks]) {
        out.tracks.push({ id: t.id, codec: t.codec, timescale: t.timescale, kind: info.videoTracks.includes(t) ? 'video' : 'audio' });
        out.samples[t.id] = [];
        file.setExtractionOptions(t.id, t.id, { nbSamples: 1e9 });
      }
      file.onSamples = (id, _u, samples) => {
        for (const s of samples) {
          out.samples[id].push({ dts: s.dts, cts: s.cts, duration: s.duration, is_sync: s.is_sync, size: s.size, data: s.data });
        }
      };
      file.start();
      for (const seg of segments) {
        const buf = seg;
        buf.fileStart = offset;
        offset += seg.byteLength;
        file.appendBuffer(buf);
      }
      file.flush();
      resolve(out);
    };
    const initBuf = init;
    initBuf.fileStart = 0;
    offset = init.byteLength;
    file.appendBuffer(initBuf);
  });
}

/** Walk moof boxes manually: per-track tfdt sequence + decode-time spans. */
function fragmentStats(segments) {
  const perTrack = {};
  for (const seg of segments) {
    const u8 = new Uint8Array(seg);
    const dv = new DataView(seg);
    let pos = 0;
    while (pos + 8 <= u8.length) {
      const size = dv.getUint32(pos);
      const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
      if (size < 8) break;
      if (type === 'moof') {
        // find traf → tfhd track id, tfdt base, trun durations
        let p = pos + 8;
        const end = pos + size;
        let trackId = 0, base = 0, durSum = 0, count = 0, dataOffset = null, trunPos = -1;
        while (p + 8 <= end) {
          const sz = dv.getUint32(p);
          const ty = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
          if (sz < 8) break;
          if (ty === 'traf') {
            let q = p + 8;
            const te = p + sz;
            while (q + 8 <= te) {
              const qz = dv.getUint32(q);
              const qt = String.fromCharCode(u8[q + 4], u8[q + 5], u8[q + 6], u8[q + 7]);
              if (qz < 8) break;
              if (qt === 'tfhd') trackId = dv.getUint32(q + 12);
              else if (qt === 'tfdt') {
                const ver = u8[q + 8];
                base = ver === 1 ? Number(dv.getBigUint64(q + 12)) : dv.getUint32(q + 12);
              } else if (qt === 'trun') {
                const flags = dv.getUint32(q + 8) & 0xffffff;
                count = dv.getUint32(q + 12);
                let r = q + 16;
                if (flags & 0x000001) { dataOffset = dv.getInt32(r); r += 4; }
                trunPos = q;
                const hasDur = flags & 0x000100, hasSize = flags & 0x000200, hasFlags = flags & 0x000400, hasCts = flags & 0x000800;
                for (let i = 0; i < count; i++) {
                  if (hasDur) { durSum += dv.getUint32(r); r += 4; }
                  if (hasSize) r += 4;
                  if (hasFlags) r += 4;
                  if (hasCts) r += 4;
                }
              }
              q += qz;
            }
          }
          p += sz;
        }
        if (trackId) {
          const list = (perTrack[trackId] ||= []);
          list.push({ base, durSum, count, dataOffset, moofSize: size, segSize: u8.length });
        }
      }
      pos += size;
    }
  }
  return perTrack;
}

function checkFragmentInvariants(stats, label) {
  const problems = [];
  for (const [id, frags] of Object.entries(stats)) {
    for (let i = 0; i < frags.length; i++) {
      const f = frags[i];
      // data_offset must point at mdat payload: moofSize + 8
      if (f.dataOffset !== f.moofSize + 8) {
        problems.push(`track ${id} frag ${i}: data_offset ${f.dataOffset} != moof+8 ${f.moofSize + 8}`);
      }
      if (i > 0) {
        const prev = frags[i - 1];
        const prevEnd = prev.base + prev.durSum;
        if (f.base < prev.base) problems.push(`track ${id} frag ${i}: tfdt regression ${prev.base} → ${f.base}`);
        if (f.base < prevEnd) problems.push(`track ${id} frag ${i}: decode-time OVERLAP prevEnd=${prevEnd} nextBase=${f.base} (delta ${prevEnd - f.base})`);
        if (f.base > prevEnd + 1) problems.push(`track ${id} frag ${i}: decode-time GAP prevEnd=${prevEnd} nextBase=${f.base}`);
      }
    }
  }
  if (problems.length) {
    console.log(`  [${label}] fragment invariant problems (${problems.length}):`);
    for (const p of problems.slice(0, 12)) console.log('    -', p);
  } else {
    console.log(`  [${label}] fragment invariants OK (data_offset, tfdt monotonic, no overlap/gap)`);
  }
  return problems;
}

// ─── main ───────────────────────────────────────────────────────────────────
const failures = [];

async function validateMkv(label, bytes, source) {
  console.log(`\n=== ${label} (${bytes.length} bytes) ===`);
  const { info, segments, errors } = await runDemuxer(bytes);
  console.log(`  ready: codecs=${info.codecs} duration=${info.duration?.toFixed(2)}s segments=${segments.length} demuxErrors=${errors.length}`);
  if (errors.length) failures.push(`${label}: demux errors ${errors.join(',')}`);
  const parsed = await parseFmp4(info.initSegment, segments);
  if (parsed.errors.length) {
    console.log('  mp4box ERRORS:', parsed.errors.slice(0, 5));
    failures.push(`${label}: mp4box errors: ${parsed.errors[0]}`);
  } else {
    console.log('  mp4box parse OK; tracks:', parsed.tracks.map((t) => `${t.kind}:${t.codec}@${t.timescale}`).join(' '));
  }
  const stats = fragmentStats(segments);
  const fragProblems = checkFragmentInvariants(stats, label);
  if (fragProblems.length) failures.push(`${label}: ${fragProblems.length} fragment invariant problems (first: ${fragProblems[0]})`);

  for (const t of parsed.tracks) {
    const samples = parsed.samples[t.id] || [];
    console.log(`  track ${t.id} (${t.kind}): ${samples.length} samples`);
    // DTS monotonicity
    let regress = 0;
    for (let i = 1; i < samples.length; i++) if (samples[i].dts <= samples[i - 1].dts) regress++;
    if (regress) {
      console.log(`    DTS non-monotonic at ${regress} samples`);
      failures.push(`${label}: track ${t.id} DTS non-monotonic (${regress})`);
    }
    let badDur = samples.filter((s) => s.duration <= 0).length;
    if (badDur) failures.push(`${label}: track ${t.id} ${badDur} samples with duration<=0`);
    if (source) {
      const src = t.kind === 'video' ? source.video : source.audio;
      const srcTs = t.kind === 'video' ? source.videoTrack.timescale : source.audioTrack.timescale;
      if (src.length !== samples.length) {
        console.log(`    sample count mismatch: got ${samples.length}, source ${src.length}`);
        failures.push(`${label}: track ${t.id} sample count ${samples.length} != ${src.length}`);
      }
      // PTS recovery: compare cts (in track timescale) to source cts rescaled.
      // Matroska stores ms-rounded timecodes, so allow a 2 ms grid tolerance.
      // DTS lives on its own axis (shifted by the first PTS); remove the constant
      // shift before comparing, then require the residual to stay within grid.
      const tol = (t.timescale / 1000) * 2 + 1;
      let ptsErr = 0, maxPtsErr = 0, dtsErr = 0, maxDtsErr = 0;
      const n = Math.min(src.length, samples.length);
      const shifts = [];
      for (let i = 0; i < n; i++) shifts.push(samples[i].dts - (src[i].dts / srcTs) * t.timescale);
      shifts.sort((a, b) => a - b);
      const shift = shifts.length ? shifts[Math.floor(shifts.length / 2)] : 0;
      for (let i = 0; i < n; i++) {
        const expPts = (src[i].cts / srcTs) * t.timescale;
        const expDts = (src[i].dts / srcTs) * t.timescale + shift;
        const pe = Math.abs(samples[i].cts - expPts);
        const de = Math.abs(samples[i].dts - expDts);
        if (pe > tol) ptsErr++;
        if (de > tol) dtsErr++;
        maxPtsErr = Math.max(maxPtsErr, pe);
        maxDtsErr = Math.max(maxDtsErr, de);
      }
      console.log(`    PTS err>${tol.toFixed(0)} ticks: ${ptsErr}/${n} (max ${maxPtsErr.toFixed(0)}); DTS err (shift ${shift.toFixed(0)}): ${dtsErr}/${n} (max ${maxDtsErr.toFixed(0)})`);
      if (ptsErr) failures.push(`${label}: track ${t.id} PTS wrong on ${ptsErr} samples (max ${maxPtsErr.toFixed(0)} ticks)`);
      if (dtsErr) failures.push(`${label}: track ${t.id} DTS wrong on ${dtsErr} samples (max ${maxDtsErr.toFixed(0)} ticks)`);
      // data integrity: first sample bytes must equal source (verifies data_offset)
      if (samples[0] && src[0]) {
        const a = samples[0].data, b = src[0].data;
        const same = a.length === b.length && a.every((v, i) => v === b[i]);
        if (!same) failures.push(`${label}: track ${t.id} first sample data mismatch (data_offset bug?)`);
        else console.log('    first sample data integrity OK');
      }
      // sync flag pattern
      let syncMismatch = 0;
      for (let i = 0; i < n; i++) if (!!samples[i].is_sync !== !!src[i].is_sync) syncMismatch++;
      if (syncMismatch) failures.push(`${label}: track ${t.id} sync flags wrong on ${syncMismatch} samples`);
    }
  }
  return parsed;
}

// 1) Remux sintel.mp4 → MKV and validate against the source samples.
const mp4 = await loadMp4(join(SAMPLES, 'sintel.mp4'));
console.log(`source: video ${mp4.video.length} samples (${mp4.video.filter((s) => s.cts !== s.dts).length} B-frames), audio ${mp4.audio.length} samples`);
const remux = remuxToMkv(mp4);
const remuxPath = join(SAMPLES, 'sintel-remux.mkv');
writeFileSync(remuxPath, remux.bytes);
console.log(`remuxed MKV: ${remux.bytes.length} bytes, ${remux.clusters} clusters, ${remux.durationMs} ms → ${remuxPath}`);
await validateMkv('sintel-remux.mkv (B-frames + Xiph lacing + BlockGroups)', remux.bytes, mp4);

// 2) Any real MKV files passed as args (or the downloaded filesamples one).
const extra = process.argv.slice(2);
if (!extra.length) extra.push(join(SAMPLES, 'filesamples.mkv'));
for (const path of extra) {
  try {
    const bytes = new Uint8Array(readFileSync(path));
    await validateMkv(path.split(/[\\/]/).pop(), bytes, null);
  } catch (e) {
    console.log(`  skipped ${path}: ${e.message}`);
  }
}

console.log('\n────────────────────────────────────────');
if (failures.length) {
  console.log(`FAILURES (${failures.length}):`);
  for (const f of failures) console.log('  ✗', f);
  process.exit(1);
} else {
  console.log('ALL CHECKS PASSED');
}