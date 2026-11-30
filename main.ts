// TIDEFALL -- an island that the tide buries and then gives back. Handed in for make.fun's Make Minecraft
// bounty: build a voxel sandbox with one twist. The twist here is the sea itself. The island's dome rises out
// of the water at low tide and the whole place drowns at high tide, so every pearl you dig up has to come up
// before the water returns.
//
// What this program hands in
// --------------------------
// game/        the whole playable game as plain static files: index.html and its ES modules, one vendored
//              copy of three.js under game/vendor/, no build step, no network request at runtime. A desktop
//              browser opens game/index.html offline.
// screenshots/ four JPEG renders in name order -- low tide (cover), high tide, title screen, win screen.
// dossier.json the makefun/dossier/v1 summary the judge reads, built by vendor/makefun-game.ts from the very
//              files that were just copied, under the scorer's own caps.
//
// It copies those two folders from beside this file into MAKEFUN_OUTPUT_DIR (or /output in the grader's
// container) and writes the dossier there. Same seed, same bytes, every run.
//
//   node serve.ts            then open http://localhost:8080 to play locally
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts    to hand in without the grader's container

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
} from './vendor/makefun-game.ts';

const TITLE = 'TIDEFALL';
const sourceDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the dossier's bytes; the rest exist
// so a local run refuses what the scorer would refuse: more than 4 screenshots or one over 256 KiB, more than
// 993 entries under game/ or 48 MiB of game files, a game path over 1000 bytes, an index.html over 1 MiB.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy game/ and screenshots/ (when it exists) beside the dossier, and make the output directory first. */
function stageEntry(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(sourceDir, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(sourceDir, 'screenshots'))) {
    cpSync(join(sourceDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
}

/** Build the dossier from what is on disk under outDir and write it. A refusal is reported and exits 1. */
function writeDossier(): void {
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, CAPS));
    const staged = countFiles(join(outDir, 'game')) + countFiles(join(outDir, 'screenshots'));
    console.log(`${TITLE}: ${staged} files copied to ${outDir}, dossier.json written`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at its first refusal, so list every one it would make, then its own words. The
    // grader keeps a run's output, which is why this is meant to be read from a local run before submitting.
    console.error(refusalReport(outDir, 'game', CAPS, err));
    process.exitCode = 1;
  }
}

/** How many plain files a tree holds: game/ plus screenshots/, for the run's log line. */
function countFiles(root: string): number {
  let n = 0;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    n += entry.isDirectory() ? countFiles(join(root, entry.name)) : 1;
  }
  return n;
}

stageEntry();
writeDossier();

// ---- dossier refusals: the same walk in every make.fun kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at
 * the first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another
 * rule a file breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only
 * directory listings and each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const tree = join(dir, root);
  const cap = (suffix: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${suffix}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const readDir = (path: string, shown: string): Dirent[] => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // game/ this time, walked the way buildDossier walks it: every file, directory and link an entry, every file's
  // bytes summed, and the top-level directories each counted so a count refusal can name the busiest ones.
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(tree)) {
    found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const overlong: string[] = [];
    const perTop = new Map<string, number>();
    let entries = 0;
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      const shown = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of readDir(rel === '' ? tree : join(tree, rel), shown)) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) {
          overlong.push(`dossier cap: ${root}/${path} is a path of ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`);
        }
        entries++;
        const info = lstatSync(join(tree, path));
        if (info.isDirectory()) {
          directories.push(path);
          pending.push(path);
        } else if (info.isFile()) {
          files.push({ path, bytes: info.size });
        } else {
          found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        }
        if (rel !== '') {
          const top = path.split('/')[0]!;
          perTop.set(top, (perTop.get(top) ?? 0) + 1);
        }
      }
    }
    found.push(...overlong.slice(0, 5));
    if (overlong.length > 5) {
      found.push(`dossier cap: ... and ${fmt(overlong.length - 5)} more paths under ${root}/ over ${fmt(maxPathBytes)} bytes`);
    }
    if (entries > maxEntries) {
      const busiest = [...perTop]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${root}/${top}/ (${fmt(count)})`);
      found.push(
        `dossier cap: ${root}/ has ${fmt(entries)} files and directories (max ${fmt(maxEntries)})${
          busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''
        }`,
      );
    }
    const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
    if (totalBytes > maxTreeBytes) {
      const largest = [...files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((file) => `${root}/${file.path} (${fmt(file.bytes)} bytes)`);
      found.push(
        `dossier cap: ${root}/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)}); the largest: ${largest.join(', ')}`,
      );
    }
    const page = files.find((file) => file.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (page === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (page.bytes > INDEX_HTML_MAX_BYTES) {
      found.push(`dossier cap: ${root}/index.html is ${fmt(page.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  // screenshots/: its plain files, dot-files skipped, in name order, as buildDossier reads them for the cover.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = readDir(shotsDir, 'screenshots/')
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) {
      found.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
    }
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!head.equals(PNG) && !isJpeg) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** A count with English thousands separators, so a refusal reads the same on every machine. */
function fmt(value: number): string {
  return value.toLocaleString('en-US');
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
