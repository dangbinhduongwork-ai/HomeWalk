import type { Point2D } from '../schema/house-file';
import type { Tool } from './editor-ui';

export type ShortcutHandlers = {
  signal: AbortSignal;
  root: HTMLElement;
  surface: HTMLElement;
  gridStep: () => number;
  hasLevel: () => boolean;
  canSelectAll: () => boolean;
  hasSelection: () => boolean;
  isFurnitureSelection: () => boolean;
  hasClipboard: () => boolean;
  hasMoveScope: () => boolean;
  isDragging: () => boolean;
  isBoxOrPan: () => boolean;
  toolForKey: (key: string) => Tool | undefined;
  onShiftDown: () => void;
  onShiftUp: () => void;
  onSpaceDown: () => void;
  onSpaceUp: () => void;
  onSelectAll: () => void;
  onCopy: (cut: boolean) => void;
  onPaste: () => void;
  onHistory: (action: 'undo' | 'redo') => void;
  onDuplicate: () => void;
  onNudge: (step: Point2D) => void;
  onEscape: () => void;
  onDelete: () => void;
  onChooseTool: (tool: Tool) => void;
  onBlur: () => void;
};

export function bindEditorShortcuts(handlers: ShortcutHandlers): void {
  const { signal, root, surface } = handlers;
  document.addEventListener(
    'keydown',
    (event) => {
      const panel = root.closest('[role=tabpanel]');
      const target = event.target;
      if (
        (panel instanceof HTMLElement && panel.hidden) ||
        document.querySelector('dialog[open]') ||
        (target instanceof Element && target.closest('#editor-live'))
      )
        return;
      if (
        target instanceof Element &&
        target.closest('input, select, textarea, [contenteditable=true]')
      )
        return;
      const key = event.key.toLowerCase();
      if (event.key === 'Shift') handlers.onShiftDown();
      if (handlers.isDragging() && key !== 'escape') return;
      if (event.ctrlKey || event.metaKey) {
        if (key === 'a' && handlers.canSelectAll()) {
          event.preventDefault();
          handlers.onSelectAll();
        } else if (
          (key === 'c' || key === 'x') &&
          handlers.isFurnitureSelection()
        ) {
          event.preventDefault();
          handlers.onCopy(key === 'x');
        } else if (
          key === 'v' &&
          handlers.hasClipboard() &&
          handlers.hasLevel()
        ) {
          event.preventDefault();
          handlers.onPaste();
        } else if (key === 'z' || key === 'y') {
          event.preventDefault();
          handlers.onHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
        } else if (key === 'd' && handlers.hasSelection()) {
          event.preventDefault();
          handlers.onDuplicate();
        }
        return;
      }
      if (event.altKey) return;
      if (
        (handlers.isFurnitureSelection() || handlers.hasMoveScope()) &&
        target === surface
      ) {
        const gridStep = handlers.gridStep();
        const steps: Record<string, Point2D> = {
          arrowleft: [-gridStep, 0],
          arrowright: [gridStep, 0],
          arrowup: [0, -gridStep],
          arrowdown: [0, gridStep],
        };
        const step = steps[key];
        if (step) {
          event.preventDefault();
          handlers.onNudge(step);
          return;
        }
      }
      if (
        event.code === 'Space' &&
        !(target instanceof Element && target.closest('button, summary, a'))
      ) {
        event.preventDefault();
        handlers.onSpaceDown();
      } else if (key === 'escape') {
        handlers.onEscape();
      } else if (key === 'delete' && handlers.hasSelection()) {
        event.preventDefault();
        handlers.onDelete();
      } else if (!event.repeat && handlers.hasLevel()) {
        const next = handlers.toolForKey(key);
        if (next) {
          event.preventDefault();
          handlers.onChooseTool(next);
        }
      }
    },
    { signal },
  );

  document.addEventListener(
    'keyup',
    (event) => {
      if (event.code === 'Space') handlers.onSpaceUp();
      else if (event.key === 'Shift') handlers.onShiftUp();
    },
    { signal },
  );

  window.addEventListener('blur', () => handlers.onBlur(), { signal });
}
