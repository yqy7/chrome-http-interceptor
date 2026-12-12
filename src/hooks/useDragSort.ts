import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type RefObject,
} from 'react';
import type { DropPosition } from '@/core/rules/reorder';

interface UseDragSortOptions<T> {
  getId: (item: T) => string;
  onReorder: (
    sourceId: string,
    targetId: string,
    position: DropPosition,
  ) => void;
  /** Scrollable list container used for edge auto-scrolling while dragging. */
  containerRef?: RefObject<HTMLElement | null>;
}

interface OverState {
  id: string;
  position: DropPosition;
}

/**
 * Shared native HTML5 drag-to-reorder behaviour for the Options sidebar and
 * the Popup rule list.
 *
 * Attach `getHandleProps(item)` to the drag handle, `getItemProps(item)` to the
 * row that can receive a drop, and `containerProps` to the scroll container.
 */
export function useDragSort<T>({
  getId,
  onReorder,
  containerRef,
}: UseDragSortOptions<T>) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [over, setOver] = useState<OverState | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const overRef = useRef<OverState | null>(null);

  const reset = useCallback(() => {
    draggingIdRef.current = null;
    overRef.current = null;
    setDraggingId(null);
    setOver(null);
  }, []);

  const updateOver = useCallback((next: OverState | null) => {
    const prev = overRef.current;
    if (prev === next) return;
    if (prev && next && prev.id === next.id && prev.position === next.position) {
      return;
    }
    overRef.current = next;
    setOver(next);
  }, []);

  const getHandleProps = useCallback(
    (item: T) => {
      const id = getId(item);
      return {
        draggable: true,
        onClick: (event: MouseEvent<HTMLElement>) => {
          event.stopPropagation();
        },
        onDragStart: (event: DragEvent<HTMLElement>) => {
          event.stopPropagation();
          event.dataTransfer.effectAllowed = 'move';
          try {
            event.dataTransfer.setData('text/plain', id);
          } catch {
            // Some browsers restrict DataTransfer access; drag still works.
          }
          draggingIdRef.current = id;
          setDraggingId(id);
          updateOver(null);
        },
        onDragEnd: () => {
          reset();
        },
      };
    },
    [getId, reset, updateOver],
  );

  const getItemProps = useCallback(
    (item: T) => {
      const id = getId(item);
      return {
        onDragOver: (event: DragEvent<HTMLElement>) => {
          if (!draggingIdRef.current) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';

          if (id === draggingIdRef.current) {
            updateOver(null);
            return;
          }

          const rect = event.currentTarget.getBoundingClientRect();
          const position: DropPosition =
            event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
          updateOver({ id, position });
        },
        onDrop: (event: DragEvent<HTMLElement>) => {
          event.preventDefault();
          event.stopPropagation();
          const sourceId = draggingIdRef.current;
          if (sourceId && sourceId !== id) {
            const rect = event.currentTarget.getBoundingClientRect();
            const position: DropPosition =
              event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
            onReorder(sourceId, id, position);
          }
          reset();
        },
      };
    },
    [getId, onReorder, reset, updateOver],
  );

  const handleContainerDragOver = useCallback(
    (event: DragEvent<HTMLElement>) => {
      if (!draggingIdRef.current) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';

      const container = containerRef?.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const edge = Math.min(48, rect.height / 4);
      if (event.clientY < rect.top + edge) {
        container.scrollTop -= 12;
      } else if (event.clientY > rect.bottom - edge) {
        container.scrollTop += 12;
      }
    },
    [containerRef],
  );

  const handleContainerDragLeave = useCallback(
    (event: DragEvent<HTMLElement>) => {
      const related = event.relatedTarget as Node | null;
      if (related && event.currentTarget.contains(related)) return;
      reset();
    },
    [reset],
  );

  const handleContainerDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      reset();
    },
    [reset],
  );

  const containerProps = {
    onDragOver: handleContainerDragOver,
    onDragLeave: handleContainerDragLeave,
    onDrop: handleContainerDrop,
  };

  return {
    draggingId,
    overId: over?.id ?? null,
    dropPosition: over?.position ?? ('before' as DropPosition),
    isDragging: draggingId !== null,
    getHandleProps,
    getItemProps,
    containerProps,
  };
}
