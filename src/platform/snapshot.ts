import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Layer-safe snapshot bridge allowing `src/ui/` Photo Mode to request a crisp PNG
 * postcard capture from `src/renderer/` without violating AGENTS.md import boundaries.
 */

export type CanvasSnapshotCapturer = () => HTMLCanvasElement | null;

let activeCapturer: CanvasSnapshotCapturer | null = null;

export function registerCanvasSnapshotCapturer(
  capturer: CanvasSnapshotCapturer | null,
): void {
  activeCapturer = capturer;
}

export interface SnapshotResult {
  readonly ok: boolean;
  readonly cancelled?: boolean;
  readonly mode?: 'native_share' | 'web_download';
  readonly filename?: string;
}

export interface SnapshotPlatformDeps {
  readonly isNativePlatform: () => boolean;
  readonly writeCachePng: (
    filename: string,
    base64Data: string,
  ) => Promise<{ readonly uri: string }>;
  readonly shareFile: (options: {
    readonly title: string;
    readonly files: readonly string[];
    readonly dialogTitle: string;
  }) => Promise<void>;
  readonly downloadWebDataUrl: (
    dataUrl: string,
    filename: string,
  ) => Promise<boolean>;
}

function isShareCancelError(error: unknown): boolean {
  if (!error) return false;
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof error === 'object' && 'message' in error
          ? String((error as { message: unknown }).message)
          : '';
  return /cancel/i.test(msg);
}

const DEFAULT_SNAPSHOT_DEPS: SnapshotPlatformDeps = {
  isNativePlatform: () => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  },
  writeCachePng: async (filename, base64Data) => {
    const res = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });
    return { uri: res.uri };
  },
  shareFile: async ({ title, files, dialogTitle }) => {
    await Share.share({
      title,
      files: [...files],
      dialogTitle,
    });
  },
  downloadWebDataUrl: async (dataUrl, filename) => {
    if (typeof document === 'undefined') {
      return false;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  },
};

function renderCompositePngDataUrl(options: {
  readonly backdropGradient: string;
}): string | null {
  if (typeof document === 'undefined' || !activeCapturer) {
    return null;
  }

  const webglCanvas = activeCapturer();
  if (!webglCanvas || webglCanvas.width === 0 || webglCanvas.height === 0) {
    return null;
  }

  const out = document.createElement('canvas');
  out.width = webglCanvas.width;
  out.height = webglCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) {
    return null;
  }

  try {
    const hexStops = options.backdropGradient.match(/#[0-9a-fA-F]{6}/g) ?? [
      '#F1E6D2',
    ];
    if (hexStops.length >= 2) {
      const cx = out.width * 0.5;
      const cy = out.height * 0.35;
      const radius = Math.hypot(out.width, out.height) * 0.65;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      hexStops.forEach((hex, idx) => {
        grad.addColorStop(idx / (hexStops.length - 1), hex);
      });
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = hexStops[0] ?? '#F1E6D2';
    }
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(webglCanvas, 0, 0, out.width, out.height);

    const dataUrl = out.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  } finally {
    out.width = 0;
    out.height = 0;
  }
}

export function buildSnapshotFilename(roomName: string, stampMs?: number): string {
  const slug = roomName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const suffix = stampMs !== undefined ? `-${stampMs}` : '';
  return `cozy-room-${slug || 'snapshot'}${suffix}.png`;
}

/**
 * Pure async exporter that takes an encoded PNG data URL and delivers it via
 * native Android `@capacitor/filesystem` + `@capacitor/share` on mobile devices,
 * or a browser file download on web. Reports `{ ok: true }` ONLY after the
 * underlying export/share operation actually resolves.
 */
export async function exportPngSnapshotDataUrl(
  dataUrl: string,
  roomName: string,
  deps: SnapshotPlatformDeps = DEFAULT_SNAPSHOT_DEPS,
): Promise<SnapshotResult> {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    return { ok: false };
  }
  const base64Data = dataUrl.slice(prefix.length);
  if (base64Data.length === 0) {
    return { ok: false };
  }

  const filename = buildSnapshotFilename(roomName, Date.now());

  if (deps.isNativePlatform()) {
    try {
      const { uri } = await deps.writeCachePng(filename, base64Data);
      if (!uri) {
        return { ok: false };
      }
      await deps.shareFile({
        title: `${roomName} — Cozy Room`,
        files: [uri],
        dialogTitle: 'Save or share your Cozy Room photo',
      });
      return { ok: true, mode: 'native_share', filename };
    } catch (error) {
      if (isShareCancelError(error)) {
        return { ok: false, cancelled: true, filename };
      }
      return { ok: false };
    }
  }

  try {
    const downloaded = await deps.downloadWebDataUrl(dataUrl, filename);
    if (!downloaded) {
      return { ok: false };
    }
    return { ok: true, mode: 'web_download', filename };
  } catch {
    return { ok: false };
  }
}

/**
 * Captures the live 3D diorama composited over a mood-matched radial studio
 * backdrop and exports it natively on Android (`Filesystem` + `Share`) or via
 * browser download on desktop web.
 */
export async function captureCozySnapshot(
  options: {
    readonly roomName: string;
    readonly backdropGradient: string;
  },
  deps: SnapshotPlatformDeps = DEFAULT_SNAPSHOT_DEPS,
): Promise<SnapshotResult> {
  const dataUrl = renderCompositePngDataUrl({
    backdropGradient: options.backdropGradient,
  });
  if (!dataUrl) {
    return { ok: false };
  }
  return exportPngSnapshotDataUrl(dataUrl, options.roomName, deps);
}
