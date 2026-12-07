import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { access, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, extname, join } from 'node:path';

const home = () => homedir();

const staticBrowserCandidates = (): string[] => [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  join(home(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  join(home(), 'Applications/Chromium.app/Contents/MacOS/Chromium'),
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/snap/bin/chromium',
  '/var/lib/flatpak/exports/bin/com.google.Chrome',
  '/var/lib/flatpak/exports/bin/org.chromium.Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ...(process.env['LOCALAPPDATA']
    ? [
        join(process.env['LOCALAPPDATA'], 'Google\\Chrome\\Application\\chrome.exe'),
        join(process.env['LOCALAPPDATA'], 'Chromium\\Application\\chrome.exe'),
        join(process.env['LOCALAPPDATA'], 'Microsoft\\Edge\\Application\\msedge.exe'),
      ]
    : []),
];

const pathBinaries = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'msedge'];

function isExecutableFileSync(filePath: string): boolean {
  try {
    if (!statSync(filePath).isFile()) return false;
    accessSync(filePath, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function expandCandidateNames(binary: string): string[] {
  if (process.platform !== 'win32' || extname(binary)) return [binary];
  const rawExts = (process.env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .map((ext) => ext.trim().toLowerCase())
    .filter(Boolean);
  return [...rawExts.map((ext) => `${binary}${ext}`), binary];
}

/** Resolve a command name on PATH (or a supplied PATH string) to its executable path, or undefined when absent. */
export function resolveOnPath(binary: string, pathEnv = process.env['PATH'] ?? ''): string | undefined {
  const dirs = pathEnv.split(delimiter).map((dir) => dir.trim()).filter(Boolean);
  const names = expandCandidateNames(binary);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name);
      if (isExecutableFileSync(candidate)) return candidate;
    }
  }
  return undefined;
}

function fallbackToolCandidates(binary: string): string[] {
  const nodeDir = dirname(process.execPath);
  if (binary === 'npx') {
    return process.platform === 'win32'
      ? [
          join(nodeDir, 'npx.cmd'),
          join(nodeDir, 'npx.exe'),
          'C:\\Program Files\\nodejs\\npx.cmd',
          ...(process.env['LOCALAPPDATA'] ? [join(process.env['LOCALAPPDATA'], 'Programs\\nodejs\\npx.cmd')] : []),
          join(home(), 'scoop\\shims\\npx.cmd'),
        ]
      : [
          join(nodeDir, 'npx'),
          '/opt/homebrew/bin/npx',
          '/usr/local/bin/npx',
          '/home/linuxbrew/.linuxbrew/bin/npx',
          '/usr/bin/npx',
        ];
  }
  if (binary === 'brew') {
    return ['/opt/homebrew/bin/brew', '/usr/local/bin/brew', '/home/linuxbrew/.linuxbrew/bin/brew'];
  }
  if (binary === 'winget') {
    return process.env['LOCALAPPDATA']
      ? [join(process.env['LOCALAPPDATA'], 'Microsoft\\WindowsApps\\winget.exe')]
      : [];
  }
  if (binary === 'scoop') {
    return [join(home(), 'scoop\\shims\\scoop.cmd'), join(home(), 'scoop\\shims\\scoop')];
  }
  if (binary === 'choco') {
    return ['C:\\ProgramData\\chocolatey\\bin\\choco.exe'];
  }
  if (['apt-get', 'dnf', 'pacman', 'apk', 'sudo'].includes(binary)) {
    return [`/usr/bin/${binary}`, `/bin/${binary}`, `/usr/sbin/${binary}`];
  }
  return [];
}

/**
 * Resolve a CLI tool or package-manager binary across PATH and well-known system/user-space directories
 * so GUI / MCP hosts with a minimal PATH still locate `npx`, `brew`, and system package managers.
 */
export function resolveToolBinary(
  binary: string,
  options: { pathEnv?: string; includeFallbacks?: boolean } = {},
): string | undefined {
  const fromPath = resolveOnPath(binary, options.pathEnv);
  if (fromPath) return fromPath;
  if (options.includeFallbacks === false) return undefined;
  for (const candidate of fallbackToolCandidates(binary)) {
    if (isExecutableFileSync(candidate)) return candidate;
  }
  return undefined;
}

async function exists(path: string | undefined): Promise<boolean> {
  return Boolean(path && (await access(path).then(() => true, () => false)));
}

/** Discover Chromium binaries installed in Playwright's user cache (`npx playwright install chromium`). */
async function playwrightChromiumCandidates(): Promise<string[]> {
  const roots = [
    process.env['PLAYWRIGHT_BROWSERS_PATH'],
    process.platform === 'darwin'
      ? join(home(), 'Library/Caches/ms-playwright')
      : process.platform === 'win32'
        ? join(process.env['LOCALAPPDATA'] ?? join(home(), 'AppData/Local'), 'ms-playwright')
        : join(home(), '.cache/ms-playwright'),
  ].filter((item): item is string => Boolean(item));

  const found: string[] = [];
  for (const root of roots) {
    const entries = await readdir(root).catch(() => [] as string[]);
    const dirs = entries
      .filter((name) => name.startsWith('chromium-'))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const dir of dirs) {
      const base = join(root, dir);
      const rels =
        process.platform === 'darwin'
          ? [
              'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
              'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
              'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
            ]
          : process.platform === 'win32'
            ? ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']
            : ['chrome-linux64/chrome', 'chrome-linux/chrome'];
      for (const rel of rels) found.push(join(base, rel));
    }
  }
  return found;
}

/** Locate an installed Chromium-family browser across explicit flags, env vars, OS paths, PATH and Playwright cache. */
export async function discoverBrowser(explicit?: string): Promise<string | undefined> {
  if (explicit) return (await exists(explicit)) ? explicit : undefined;
  if (process.env['MOTIONFLUX_BROWSER_PATH'] && (await exists(process.env['MOTIONFLUX_BROWSER_PATH']))) {
    return process.env['MOTIONFLUX_BROWSER_PATH'];
  }
  for (const candidate of staticBrowserCandidates()) {
    if (await exists(candidate)) return candidate;
  }
  for (const bin of pathBinaries) {
    const resolved = resolveOnPath(bin);
    if (resolved && (await exists(resolved))) return resolved;
  }
  for (const pw of await playwrightChromiumCandidates()) {
    if (await exists(pw)) return pw;
  }
  return undefined;
}

/** Locate an installed ffmpeg executable across env vars, PATH, Homebrew, Linux, and Windows package dirs. */
export function discoverFfmpegSync(explicit?: string): string {
  const custom = explicit ?? process.env['MOTIONFLUX_FFMPEG_PATH'];
  if (custom) return custom;
  const onPath = resolveOnPath('ffmpeg');
  if (onPath && existsSync(onPath)) return onPath;
  const candidates = [
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/usr/bin/ffmpeg',
    '/snap/bin/ffmpeg',
    'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
    join(home(), 'scoop\\shims\\ffmpeg.exe'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return 'ffmpeg';
}

export type PackageManager = 'brew' | 'apt' | 'dnf' | 'pacman' | 'apk' | 'winget' | 'scoop' | 'choco' | 'playwright';

/** Detect available system and user-space package managers on the current host. */
export function detectPackageManagers(options: { pathEnv?: string; includeFallbacks?: boolean } = {}): PackageManager[] {
  const checks: [PackageManager, string][] =
    process.platform === 'darwin'
      ? [
          ['brew', 'brew'],
          ['playwright', 'npx'],
        ]
      : process.platform === 'win32'
        ? [
            ['winget', 'winget'],
            ['scoop', 'scoop'],
            ['choco', 'choco'],
            ['playwright', 'npx'],
          ]
        : [
            ['apt', 'apt-get'],
            ['dnf', 'dnf'],
            ['pacman', 'pacman'],
            ['apk', 'apk'],
            ['brew', 'brew'],
            ['playwright', 'npx'],
          ];
  return checks.filter(([, bin]) => Boolean(resolveToolBinary(bin, options))).map(([id]) => id);
}

export interface InstallStep {
  component: 'browser' | 'ffmpeg';
  manager: PackageManager;
  command: string;
  argv: [string, ...string[]];
  requiresPrivilege?: boolean;
}

function withPrivilege(argv: [string, ...string[]]): { argv: [string, ...string[]]; requiresPrivilege: boolean } {
  if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) {
    return { argv, requiresPrivilege: false };
  }
  return { argv: ['sudo', '-n', ...argv], requiresPrivilege: true };
}

/** Build deterministic installation commands for missing `browser` and/or `ffmpeg` components. */
export function buildInstallPlan(
  missing: readonly ('browser' | 'ffmpeg')[],
  availableManagers: readonly PackageManager[],
  preferredManager = 'auto',
): { steps: InstallStep[]; blocked: { component: 'browser' | 'ffmpeg'; reason: string }[] } {
  const validManagers = ['auto', 'brew', 'apt', 'dnf', 'pacman', 'apk', 'winget', 'scoop', 'choco', 'playwright'];
  if (!validManagers.includes(preferredManager)) {
    throw new Error(`USAGE: --manager must be one of ${validManagers.join(', ')}; got "${preferredManager}".`);
  }

  const pick = (...choices: PackageManager[]): PackageManager | undefined => {
    if (preferredManager !== 'auto') {
      const explicit = preferredManager as PackageManager;
      return choices.includes(explicit) && availableManagers.includes(explicit) ? explicit : undefined;
    }
    return choices.find((m) => availableManagers.includes(m));
  };

  const steps: InstallStep[] = [];
  const blocked: { component: 'browser' | 'ffmpeg'; reason: string }[] = [];

  for (const component of missing) {
    if (component === 'browser') {
      // Prefer user-space Playwright Chromium on Unix when auto-selecting so installation succeeds without sudo.
      const mgr =
        process.platform === 'win32'
          ? pick('winget', 'scoop', 'choco', 'playwright')
          : pick('playwright', 'brew', 'apt', 'dnf', 'pacman', 'apk');
      if (!mgr) {
        blocked.push({
          component,
          reason:
            preferredManager === 'auto'
              ? 'No supported installer (npx, brew, apt-get, dnf, pacman, apk, winget, scoop, choco) was found on PATH.'
              : `Manager "${preferredManager}" is either not installed or cannot install ${component}.`,
        });
        continue;
      }
      const spec: { argv: [string, ...string[]]; requiresPrivilege?: boolean } =
        mgr === 'playwright'
          ? { argv: ['npx', '-y', 'playwright', 'install', 'chromium'] }
          : mgr === 'brew'
            ? { argv: ['brew', 'install', '--cask', 'chromium'] }
            : mgr === 'winget'
              ? { argv: ['winget', 'install', '--id', 'Google.Chrome', '-e', '--accept-source-agreements', '--accept-package-agreements'] }
              : mgr === 'scoop'
                ? { argv: ['scoop', 'install', 'chromium'] }
                : mgr === 'choco'
                  ? { argv: ['choco', 'install', 'googlechrome', '-y'] }
                  : mgr === 'apt'
                    ? withPrivilege(['apt-get', 'install', '-y', 'chromium'])
                    : mgr === 'dnf'
                      ? withPrivilege(['dnf', 'install', '-y', 'chromium'])
                      : mgr === 'pacman'
                        ? withPrivilege(['pacman', '-S', '--noconfirm', 'chromium'])
                        : withPrivilege(['apk', 'add', 'chromium']);
      steps.push({
        component,
        manager: mgr,
        command: spec.argv.join(' '),
        argv: spec.argv,
        ...(spec.requiresPrivilege ? { requiresPrivilege: true } : {}),
      });
    } else if (component === 'ffmpeg') {
      const mgr = pick('brew', 'winget', 'scoop', 'choco', 'apt', 'dnf', 'pacman', 'apk');
      if (!mgr) {
        blocked.push({
          component,
          reason:
            preferredManager === 'playwright'
              ? 'Playwright only installs browsers; use --manager auto or a system package manager (brew, apt, winget, etc.) for ffmpeg.'
              : preferredManager === 'auto'
                ? 'No system package manager (brew, apt-get, dnf, pacman, apk, winget, scoop, choco) was found on PATH to install ffmpeg.'
                : `Manager "${preferredManager}" is not available on PATH.`,
        });
        continue;
      }
      const spec: { argv: [string, ...string[]]; requiresPrivilege?: boolean } =
        mgr === 'brew'
          ? { argv: ['brew', 'install', 'ffmpeg'] }
          : mgr === 'winget'
            ? { argv: ['winget', 'install', '--id', 'Gyan.FFmpeg', '-e', '--accept-source-agreements', '--accept-package-agreements'] }
            : mgr === 'scoop'
              ? { argv: ['scoop', 'install', 'ffmpeg'] }
              : mgr === 'choco'
                ? { argv: ['choco', 'install', 'ffmpeg', '-y'] }
                : mgr === 'apt'
                  ? withPrivilege(['apt-get', 'install', '-y', 'ffmpeg'])
                  : mgr === 'dnf'
                    ? withPrivilege(['dnf', 'install', '-y', 'ffmpeg'])
                    : mgr === 'pacman'
                      ? withPrivilege(['pacman', '-S', '--noconfirm', 'ffmpeg'])
                      : withPrivilege(['apk', 'add', 'ffmpeg']);
      steps.push({
        component,
        manager: mgr,
        command: spec.argv.join(' '),
        argv: spec.argv,
        ...(spec.requiresPrivilege ? { requiresPrivilege: true } : {}),
      });
    }
  }

  return { steps, blocked };
}

function buildSpawnEnv(extraDirs: string[]): NodeJS.ProcessEnv {
  const current = (process.env['PATH'] ?? '').split(delimiter).filter(Boolean);
  const additions = [
    dirname(process.execPath),
    ...extraDirs,
    ...(process.platform === 'win32'
      ? ['C:\\Program Files\\nodejs', 'C:\\ProgramData\\chocolatey\\bin', join(home(), 'scoop\\shims')]
      : ['/opt/homebrew/bin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin', '/usr/bin', '/bin']),
  ];
  for (const dir of additions) {
    if (dir && !current.includes(dir) && existsSync(dir)) current.push(dir);
  }
  return { ...process.env, PATH: current.join(delimiter) };
}

export async function runInstallStep(step: InstallStep): Promise<{ ok: boolean; code: number | null; output: string }> {
  const [cmd, ...rest] = step.argv;
  const resolvedCmd = resolveToolBinary(cmd) ?? cmd;
  let resolvedRest = rest;
  const extraDirs = [dirname(resolvedCmd)];
  if (cmd === 'sudo' && rest[0] === '-n' && rest[1]) {
    const sub = resolveToolBinary(rest[1]);
    if (sub) {
      resolvedRest = ['-n', sub, ...rest.slice(2)];
      extraDirs.push(dirname(sub));
    }
  }
  const env = buildSpawnEnv(extraDirs);
  return new Promise((done) => {
    const child = spawn(resolvedCmd, resolvedRest, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
      ...(process.platform === 'win32' && /\.(cmd|bat)$/iu.test(resolvedCmd) ? { shell: true } : {}),
    });
    let log = '';
    child.stdout.on('data', (chunk: Buffer) => {
      log += chunk;
    });
    child.stderr.on('data', (chunk: Buffer) => {
      log += chunk;
    });
    child.once('error', (err) => done({ ok: false, code: null, output: err.message }));
    child.once('close', (code) => {
      const tail = log.trim().split(/\r?\n/u).slice(-8).join('\n');
      done({ ok: code === 0, code, output: tail });
    });
  });
}
