import {
  flushPendingStrokeIfAny,
  type ActionResult,
  type RoomSessionState,
} from '../engine';
import {
  HexColorSchema,
  type HexColor,
  type LightingMood,
  type ToolId,
} from '../schemas';

/**
 * Switches the active interactive tool and emits `tool_changed` if changed.
 */
export function selectTool(
  state: RoomSessionState,
  toolId: ToolId,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  if (settled.activeTool === toolId) {
    return { state: settled, changed: false, events: [] };
  }

  return {
    state: {
      ...settled,
      activeTool: toolId,
    },
    changed: true,
    events: [
      {
        type: 'tool_changed',
        from: settled.activeTool,
        to: toolId,
      },
    ],
  };
}

/**
 * Switches the active wall paint color swatch for `paint_roller` without polluting Undo history.
 */
export function setActivePaintColor(
  state: RoomSessionState,
  color: HexColor,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  const parsed = HexColorSchema.safeParse(color);
  if (!parsed.success) {
    return {
      state: settled,
      changed: false,
      events: [],
      error: {
        code: 'INVALID_PAINT_COLOR',
        message: `Invalid paint swatch color "${color}".`,
      },
    };
  }

  if (settled.activePaintColor === parsed.data) {
    return { state: settled, changed: false, events: [] };
  }

  return {
    state: {
      ...settled,
      activePaintColor: parsed.data,
    },
    changed: true,
    events: [
      {
        type: 'paint_color_changed',
        from: settled.activePaintColor,
        to: parsed.data,
      },
    ],
  };
}

/**
 * Switches the active room lighting mood preset (`morning`, `golden_hour`, `rainy_night`)
 * without polluting Undo/Redo history and emits `mood_changed`.
 */
export function setLightingMood(
  state: RoomSessionState,
  mood: LightingMood,
): ActionResult {
  const settled = flushPendingStrokeIfAny(state);
  if (settled.activeMood === mood) {
    return { state: settled, changed: false, events: [] };
  }

  return {
    state: {
      ...settled,
      activeMood: mood,
    },
    changed: true,
    events: [
      {
        type: 'mood_changed',
        from: settled.activeMood,
        to: mood,
      },
    ],
  };
}

export * from './removalTools';
export * from './handTool';
export * from './surfaceTools';
