import { describe, expect, it, vi } from 'vitest';
import {
  exportPngSnapshotDataUrl,
  type SnapshotPlatformDeps,
} from '../../src/platform/snapshot';

const SAMPLE_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';

describe('exportPngSnapshotDataUrl (Android Filesystem + Share & Web download)', () => {
  it('writes to cache and opens native Share sheet on Android, returning ok ONLY after share resolves', async () => {
    const writeCachePng = vi.fn<SnapshotPlatformDeps['writeCachePng']>(
      async (filename: string) => ({
        uri: `file:///data/user/0/com.cozyroom.diorama/cache/${filename}`,
      }),
    );
    const shareFile = vi.fn<SnapshotPlatformDeps['shareFile']>(
      async () => undefined,
    );
    const downloadWebDataUrl = vi.fn<SnapshotPlatformDeps['downloadWebDataUrl']>(
      async () => true,
    );

    const deps: SnapshotPlatformDeps = {
      isNativePlatform: () => true,
      writeCachePng,
      shareFile,
      downloadWebDataUrl,
    };

    const res = await exportPngSnapshotDataUrl(
      SAMPLE_PNG_DATA_URL,
      'Cozy Attic Nook',
      deps,
    );

    expect(res.ok).toBe(true);
    expect(res.mode).toBe('native_share');
    expect(writeCachePng).toHaveBeenCalledTimes(1);
    expect(shareFile).toHaveBeenCalledTimes(1);
    expect(shareFile.mock.calls[0]?.[0]?.files[0]).toMatch(
      /^file:\/\/\/.*cozy-room-cozy-attic-nook-\d+\.png$/,
    );
    expect(downloadWebDataUrl).not.toHaveBeenCalled();
  });

  it('returns ok:false and cancelled:true when the user cancels the Android Share sheet', async () => {
    const deps: SnapshotPlatformDeps = {
      isNativePlatform: () => true,
      writeCachePng: async (filename) => ({ uri: `file:///cache/${filename}` }),
      shareFile: async () => {
        throw new Error('Share canceled');
      },
      downloadWebDataUrl: async () => true,
    };

    const res = await exportPngSnapshotDataUrl(
      SAMPLE_PNG_DATA_URL,
      'Cozy Attic Nook',
      deps,
    );
    expect(res.ok).toBe(false);
    expect(res.cancelled).toBe(true);
  });

  it('returns ok:false when Filesystem.writeFile fails on Android (never fakes success via web download)', async () => {
    const downloadWebDataUrl = vi.fn(async () => true);
    const deps: SnapshotPlatformDeps = {
      isNativePlatform: () => true,
      writeCachePng: async () => {
        throw new Error('Disk full');
      },
      shareFile: async () => undefined,
      downloadWebDataUrl,
    };

    const res = await exportPngSnapshotDataUrl(
      SAMPLE_PNG_DATA_URL,
      'Cozy Attic Nook',
      deps,
    );
    expect(res.ok).toBe(false);
    expect(res.cancelled).toBeUndefined();
    expect(downloadWebDataUrl).not.toHaveBeenCalled();
  });

  it('uses web download on non-native browsers and rejects malformed data URLs', async () => {
    const downloadWebDataUrl = vi.fn(async () => true);
    const deps: SnapshotPlatformDeps = {
      isNativePlatform: () => false,
      writeCachePng: async () => ({ uri: '' }),
      shareFile: async () => undefined,
      downloadWebDataUrl,
    };

    const bad = await exportPngSnapshotDataUrl('not-a-png', 'Attic', deps);
    expect(bad.ok).toBe(false);

    const ok = await exportPngSnapshotDataUrl(
      SAMPLE_PNG_DATA_URL,
      'Botanical Sunroom',
      deps,
    );
    expect(ok.ok).toBe(true);
    expect(ok.mode).toBe('web_download');
    expect(downloadWebDataUrl).toHaveBeenCalledTimes(1);
  });
});
