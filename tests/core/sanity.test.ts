import { describe, expect, it } from 'vitest';
import {
  CORE_ENGINE_READY,
  CORE_SCHEMAS_READY,
  CORE_TOOLS_READY,
} from '../../src/core';

describe('core scaffold sanity check', () => {
  it('loads pure core module placeholders cleanly', () => {
    expect(CORE_SCHEMAS_READY).toBe(true);
    expect(CORE_ENGINE_READY).toBe(true);
    expect(CORE_TOOLS_READY).toBe(true);
  });
});
