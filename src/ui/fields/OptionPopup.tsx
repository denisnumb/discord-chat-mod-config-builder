import { useLayoutEffect, useState, type KeyboardEventHandler, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { SelectOption } from './Select';

interface Props<V extends string | number> {
  anchor: RefObject<HTMLElement>;
  id: string;
  labelId: string;
  options: SelectOption<V>[];
  active: number;
  selected?: V;
  onHighlight: (index: number) => void;
  onPick: (index: number) => void;
  onKeyDown?: KeyboardEventHandler<HTMLUListElement>;
  focusList?: boolean;
}

export function OptionPopup<V extends string | number>({ anchor, id, labelId, options, active, selected,
    onHighlight, onPick, onKeyDown, focusList }: Props<V>) {
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number; up: boolean } | null>(null);
  useLayoutEffect(() => {
    const element = anchor.current;
    if (!element) return;
    const place = () => {
      const rect = element.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const up = below < 260 && rect.top > below;
      setPosition({
        left: rect.left,
        top: up ? rect.top : rect.bottom,
        width: rect.width,
        maxHeight: Math.min(320, Math.max(0, (up ? rect.top : below) - 12)),
        up,
      });
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(element);
    if (element.parentElement) observer?.observe(element.parentElement);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  useLayoutEffect(() => {
    if (focusList) list?.focus({ preventScroll: true });
  }, [list, focusList]);

  useLayoutEffect(() => {
    const option = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!list || !option) return;
    const visible = list.getBoundingClientRect();
    const row = option.getBoundingClientRect();
    if (row.top < visible.top) list.scrollTop += row.top - visible.top;
    else if (row.bottom > visible.bottom) list.scrollTop += row.bottom - visible.bottom;
  }, [active, list]);

  let lastGroup: string | undefined;
  if (!position) return null;
  return createPortal(
    <ul ref={setList} id={id} role="listbox" tabIndex={focusList ? -1 : undefined}
      className="select-pop" aria-labelledby={labelId}
      aria-activedescendant={focusList && active >= 0 ? `${id}-${active}` : undefined} onKeyDown={onKeyDown}
      style={{ left: position.left, top: position.up ? undefined : position.top + 4,
        bottom: position.up ? window.innerHeight - position.top + 4 : undefined,
        minWidth: position.width, maxHeight: position.maxHeight }}>
      {options.map((option, index) => {
        const heading = option.group !== lastGroup ? option.group : undefined;
        lastGroup = option.group;
        return [
          heading !== undefined && <li key={`group-${index}`} role="presentation" className="select-group">{heading}</li>,
          <li key={option.value} id={`${id}-${index}`} data-index={index} role="option" aria-selected={option.value === selected || (!focusList && index === active)}
            className={`select-opt${index === active ? ' is-active' : ''}${option.value === selected ? ' is-selected' : ''}`}
            onMouseEnter={() => onHighlight(index)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(index)}>
            {option.label}
          </li>,
        ];
      })}
    </ul>,
    document.body,
  );
}
