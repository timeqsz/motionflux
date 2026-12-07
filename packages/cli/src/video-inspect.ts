import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureFrames, ffmpegPath, findBrowser, probeVideo, toolVersion, type VideoFormat } from './capture.js';
import { readVideoBreakdown, videoBreakdownPlan, type VideoBreakdown } from './breakdown.js';
import { panelHeight } from '../../renderer-browser/src/breakdown.js';

export interface SceneCut {
  timeSec: number;
  score: number;
}

export interface VideoInspectionReport {
  source: string;
  codec: string;
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  cuts: SceneCut[];
  shots: Array<{ index: number; fromSec: number; toSec: number; durationSec: number }>;
  contactSheet: string;
  breakdownTemplate: string;
  inspectionJson: string;
}

function parseFrameRate(raw: string | undefined): number {
  if (!raw) return 30;
  const parts = raw.split('/').map(Number);
  if (parts.length === 2 && parts[0]! > 0 && parts[1]! > 0) {
    return Math.round((parts[0]! / parts[1]!) * 1000) / 1000;
  }
  const single = Number(raw);
  return Number.isFinite(single) && single > 0 ? single : 30;
}

export function parseScdetLog(stderrLog: string): SceneCut[] {
  const cuts: SceneCut[] = [];
  for (const line of stderrLog.split('\n')) {
    const m = line.match(/lavfi\.scd\.score:\s*([\d.]+).*?lavfi\.scd\.time:\s*([\d.]+)/u);
    if (m) {
      const score = Math.round(Number(m[1]) * 100) / 100;
      const timeSec = Math.round(Number(m[2]) * 1000) / 1000;
      if (Number.isFinite(timeSec) && timeSec > 0.05) {
        cuts.push({ timeSec, score });
      }
    }
  }
  return cuts;
}

/**
 * Probe a reference video locally via ffprobe + FFmpeg `scdet` scene-cut detection,
 * render a contact sheet for multimodal visual inspection, and scaffold a valid
 * `breakdown.template.json` ready for `motion.mjs breakdown`.
 */
export async function inspectReferenceVideo(
  videoPath: string,
  options: {
    outDir: string;
    tiles?: number;
    threshold?: number;
  },
): Promise<VideoInspectionReport> {
  const absVideo = resolve(videoPath);
  await stat(absVideo).catch(() => {
    throw new Error(`SOURCE_MISSING: Video file does not exist at ${absVideo}.`);
  });

  const ffmpeg = ffmpegPath();
  if (!toolVersion(ffmpeg)) {
    throw new Error('FFMPEG_MISSING: ffmpeg was not found. Run `node scripts/motion.mjs setup --target ffmpeg --apply` or set MOTIONFLUX_FFMPEG_PATH.');
  }
  const ffprobe = ffmpeg.replace(/ffmpeg(\.exe)?$/u, 'ffprobe$1');

  const probed = spawnSync(
    ffprobe,
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,r_frame_rate,avg_frame_rate:format=duration',
      '-of',
      'json',
      absVideo,
    ],
    { encoding: 'utf8' },
  );
  if (probed.status !== 0) {
    throw new Error(`SOURCE_UNREADABLE: ffprobe could not read ${absVideo}.`);
  }
  const meta = JSON.parse(probed.stdout) as {
    streams?: Array<{ codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string }>;
    format?: { duration?: string };
  };
  const stream = meta.streams?.[0];
  const durationSeconds = Math.round(Number(meta.format?.duration ?? 0) * 1000) / 1000;
  if (!stream || !(durationSeconds > 0)) {
    throw new Error(`SOURCE_UNREADABLE: ${absVideo} has no readable video stream or duration.`);
  }
  const width = stream.width ?? 1920;
  const height = stream.height ?? 1080;
  const fps = parseFrameRate(stream.avg_frame_rate || stream.r_frame_rate);
  const codec = stream.codec_name ?? 'unknown';

  const threshold = options.threshold ?? 12;
  const scdetRun = spawnSync(
    ffmpeg,
    ['-hide_banner', '-i', absVideo, '-vf', `scdet=s=1:t=${threshold}`, '-an', '-f', 'null', '-'],
    { encoding: 'utf8' },
  );
  const cuts = parseScdetLog(`${scdetRun.stdout ?? ''}\n${scdetRun.stderr ?? ''}`);

  const boundaries = [0, ...cuts.map((c) => c.timeSec).filter((t) => t > 0.15 && t < durationSeconds - 0.15), durationSeconds];
  const shots = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const fromSec = Math.round(boundaries[i]! * 100) / 100;
    const toSec = Math.round(boundaries[i + 1]! * 100) / 100;
    if (toSec > fromSec) {
      shots.push({
        index: shots.length + 1,
        fromSec,
        toSec,
        durationSec: Math.round((toSec - fromSec) * 100) / 100,
      });
    }
  }

  const outDir = resolve(options.outDir);
  await mkdir(outDir, { recursive: true });

  const totalTiles = Math.max(4, Math.min(24, Math.round(options.tiles ?? 9)));
  const cols = 3;
  const rows = Math.ceil(totalTiles / cols);
  const sampleFps = Math.max(0.2, totalTiles / Math.max(0.5, durationSeconds));
  const contactSheet = join(outDir, 'source-sheet.png');
  const sheetRun = spawnSync(
    ffmpeg,
    [
      '-y',
      '-v',
      'error',
      '-i',
      absVideo,
      '-vf',
      `fps=${sampleFps.toFixed(4)},scale=480:-1,tile=${cols}x${rows}`,
      '-update',
      '1',
      '-frames:v',
      '1',
      contactSheet,
    ],
    { encoding: 'utf8' },
  );
  if (sheetRun.status !== 0) {
    throw new Error(`CONTACT_SHEET_FAILED: ffmpeg could not render contact sheet. ${sheetRun.stderr?.trim() ?? ''}`);
  }

  const clipEnd = Math.round(Math.min(durationSeconds, 12) * 100) / 100;
  const relVideo = relative(outDir, absVideo).replace(/\\/gu, '/');
  const firstShotEnd = Math.min(clipEnd, shots[0]?.toSec ?? clipEnd);
  const template: VideoBreakdown = {
    title: `${basename(absVideo)} — Motion Study`,
    source: {
      video: relVideo,
      from: 0,
      to: clipEnd,
    },
    tracks: [
      {
        atom: 'prop.move',
        name: 'primary-subject',
        spans: [[0, Math.max(0.2, Math.round(firstShotEnd * 0.6 * 100) / 100)]],
      },
      {
        atom: 'timing.spring',
        name: 'settle-curve',
        spans: [[0, Math.max(0.2, Math.round(firstShotEnd * 0.6 * 100) / 100)]],
      },
    ],
  };

  const breakdownTemplate = join(outDir, 'breakdown.template.json');
  await writeFile(breakdownTemplate, `${JSON.stringify(template, null, 2)}\n`);

  const inspectionJson = join(outDir, 'inspection.json');
  const report: VideoInspectionReport = {
    source: absVideo,
    codec,
    width,
    height,
    fps,
    durationSeconds,
    cuts,
    shots,
    contactSheet,
    breakdownTemplate,
    inspectionJson,
  };
  await writeFile(inspectionJson, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

export interface RenderVideoBreakdownOptions {
  outPath: string;
  browser?: string;
  title?: string;
  width?: number;
  fps?: number;
  resourceRoot?: string;
}

/**
 * Render a reference video clip with its synchronized atom timeline stacked underneath.
 * The browser draws only the timeline panel (`scripts/resources/breakdown-panel.js`);
 * FFmpeg trims/scales the source video, stacks both streams, and encodes `.gif`, `.mp4`, or `.webm`.
 */
export async function renderVideoBreakdownFile(
  file: string,
  options: RenderVideoBreakdownOptions,
): Promise<Record<string, unknown>> {
  const breakdown = readVideoBreakdown(JSON.parse(await readFile(file, 'utf8')));
  if (options.title) breakdown.title = options.title;
  const format = extname(options.outPath ?? '').slice(1).toLowerCase() as VideoFormat;
  if (!options.outPath || !['gif', 'mp4', 'webm'].includes(format)) {
    throw new Error('USAGE: breakdown writes --out <file>.gif, .mp4 or .webm.');
  }
  const fps = options.fps ?? (format === 'gif' ? 25 : 30);
  if (!(fps >= 1 && fps <= 60)) throw new Error('USAGE: --fps must be 1–60.');
  if (format === 'gif' && !Number.isInteger(100 / fps)) {
    throw new Error('USAGE: GIF frame delays are whole hundredths of a second; use --fps 10, 20, 25 or 50.');
  }
  if (!toolVersion(ffmpegPath())) {
    throw new Error('FFMPEG_MISSING: ffmpeg was not found. Install it or set MOTIONFLUX_FFMPEG_PATH.');
  }
  const video = resolve(dirname(file), breakdown.source.video);
  await stat(video).catch(() => {
    throw new Error(`SOURCE_MISSING: ${video} does not exist. source.video is relative to the breakdown file.`);
  });
  const probe = ffmpegPath().replace(/ffmpeg(\.exe)?$/u, 'ffprobe$1');
  const probed = spawnSync(
    probe,
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', video],
    { encoding: 'utf8' },
  );
  if (probed.status !== 0) throw new Error(`SOURCE_UNREADABLE: ffprobe could not read ${video}.`);
  const meta = JSON.parse(probed.stdout) as { streams: { width: number; height: number }[]; format: { duration: string } };
  const source = meta.streams[0];
  const length = Number(meta.format.duration);
  if (!source) throw new Error(`SOURCE_UNREADABLE: ${video} has no video stream.`);
  if (breakdown.source.to > length + 0.05) {
    throw new Error(`USAGE: source.to ${breakdown.source.to} s is past the end of the video (${length.toFixed(2)} s).`);
  }
  const even = (value: number) => Math.round(value / 2) * 2;
  const width = even(options.width ?? Math.min(format === 'gif' ? 640 : 960, source.width));
  if (width < 160 || width > 3840) throw new Error('USAGE: --width must be 160–3840 px.');
  const pictureHeight = even((source.height * width) / source.width);
  const seconds = breakdown.source.to - breakdown.source.from;
  const count = Math.max(1, Math.floor(seconds * fps + 1e-9));
  const plan = videoBreakdownPlan(breakdown, { width, fps, frames: count });
  const panel = panelHeight(plan) + (panelHeight(plan) % 2);
  const browser = await findBrowser(options.browser);
  if (!browser) {
    throw new Error(
      'BROWSER_MISSING: breakdown draws the timeline in a Chrome, Chromium or Edge you already have. None was found; pass --browser <path> or set MOTIONFLUX_BROWSER_PATH.',
    );
  }
  const resRoot = options.resourceRoot ?? join(dirname(fileURLToPath(import.meta.url)), 'resources');
  const work = await mkdtemp(join(tmpdir(), 'motionflux-breakdown-'));
  const out = resolve(options.outPath);
  try {
    const script = await readFile(join(resRoot, 'breakdown-panel.js'), 'utf8');
    const page = join(work, 'panel.html');
    await writeFile(
      page,
      `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0f1114"><canvas></canvas><script id="plan-data" type="application/json">${JSON.stringify(plan).replace(/</gu, '\\u003c')}</script><script>${script.replace(/<\/script/giu, '<\\/script')}</script>`,
    );
    await mkdir(join(work, 'panel'));
    await captureFrames(
      page,
      Array.from({ length: count }, (_, i) => i),
      browser,
      false,
      (frame, png) => writeFile(join(work, 'panel', `${String(frame).padStart(6, '0')}.png`), png),
    );
    await mkdir(dirname(out), { recursive: true });
    const stack = `[0:v]fps=${fps},scale=${width}:${pictureHeight}:flags=lanczos,setsar=1[clip];[clip][1:v]vstack=inputs=2`;
    const encode =
      format === 'gif'
        ? ['-filter_complex', `${stack},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`, '-loop', '0']
        : format === 'mp4'
          ? ['-filter_complex', `${stack},format=yuv420p`, '-c:v', 'libx264', '-crf', '18', '-movflags', '+faststart']
          : ['-filter_complex', `${stack},format=yuv420p`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '28'];
    const result = await new Promise<{ code: number | null; log: string }>((done) => {
      const child = spawn(
        ffmpegPath(),
        [
          '-y',
          '-v',
          'error',
          '-ss',
          String(breakdown.source.from),
          '-t',
          String(seconds),
          '-i',
          video,
          '-framerate',
          String(fps),
          '-i',
          join(work, 'panel', '%06d.png'),
          ...encode,
          '-an',
          '-frames:v',
          String(count),
          out,
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let log = '';
      child.stderr.on('data', (chunk: Buffer) => {
        log += chunk;
      });
      child.once('close', (code) => done({ code, log }));
    });
    if (result.code !== 0) {
      throw new Error(`ENCODE_FAILED: ffmpeg exited with code ${result.code}. ${result.log.trim().split('\n').slice(-3).join(' ')}`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  const written = probeVideo(out);
  const height = pictureHeight + panel;
  return {
    path: out,
    type: format === 'gif' ? 'image/gif' : `video/${format}`,
    bytes: (await stat(out)).size,
    fps,
    source: { video, from: breakdown.source.from, to: breakdown.source.to, width: source.width, height: source.height },
    expected: { frames: count, durationSeconds: count / fps, width, height },
    written: written ?? 'ffprobe not available; the file was not read back',
    verified: Boolean(
      written &&
        written.frames === count &&
        written.width === width &&
        written.height === height &&
        Math.abs(written.durationSeconds - count / fps) <= 1 / fps + 0.01,
    ),
    tracks: plan.tracks.map((track) => ({
      atom: track.symbol,
      name: track.name,
      seconds: track.blocks.map(({ from, to }) => [
        Math.round((breakdown.source.from + from / fps) * 100) / 100,
        Math.round((breakdown.source.from + to / fps) * 100) / 100,
      ]),
      blocks: track.blocks.map(({ name, from, to }) => ({
        name,
        seconds: [
          Math.round((breakdown.source.from + from / fps) * 100) / 100,
          Math.round((breakdown.source.from + to / fps) * 100) / 100,
        ],
      })),
    })),
    audio: false,
    videoDelivered: true,
    browser,
  };
}
