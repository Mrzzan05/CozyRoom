import {
  applySurfaceStrokeSegment,
  type ActionResult,
  type RoomSessionState,
  type SurfaceStrokeSegmentInput,
} from '../engine';

export type SurfaceToolStrokeInput = SurfaceStrokeSegmentInput;

/**
 * Applies a surface-level UV brush stroke for `mop_sponge` (`dirt_stain`) or
 * `paint_roller` (`wall_paint`) across all intersecting zones on `input.surfaceId`.
 */
export function applySurfaceToolStroke(
  state: RoomSessionState,
  input: SurfaceToolStrokeInput,
): ActionResult {
  return applySurfaceStrokeSegment(state, input);
}
