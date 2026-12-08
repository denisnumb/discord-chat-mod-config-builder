import { useRef, useState, type KeyboardEvent } from 'react';
import { COMMON_COMMANDS } from '../../core';
import { OptionPopup } from './OptionPopup';

export function useCommandSuggestions(id: string, value: string, onPick: (command: string) => void,
    { enabled = true, excluded }: { enabled?: boolean; excluded?: string[] } = {}) {
  const anchor = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = id + '-commands';
  const query = value.trim().replace(/^\/+/, '').toLowerCase();
  const commands = enabled ? COMMON_COMMANDS.filter((command) => command.startsWith(query) && !excluded?.includes(command)) : [];
  const visible = open && commands.length > 0;
  const show = () => { setOpen(true); setActive(-1); };
  const hide = () => { setOpen(false); setActive(-1); };
  const pick = (command: string) => {
    hide();
    onPick(command);
  };

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return false;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!commands.length) return false;
        setOpen(true);
        setActive(event.key === 'ArrowDown' ? Math.min(active + 1, commands.length - 1) : active <= 0 ? commands.length - 1 : active - 1);
        break;
      case 'Escape':
        if (!visible) return false;
        hide();
        break;
      case 'Enter':
        if (!visible || active < 0 || !commands[active]) return false;
        pick(commands[active]);
        break;
      default:
        return false;
    }
    event.preventDefault();
    return true;
  };

  return {
    show,
    hide,
    handleKey,
    input: {
      ref: anchor,
      role: enabled ? 'combobox' : undefined,
      'aria-autocomplete': enabled ? 'list' as const : undefined,
      'aria-expanded': enabled ? visible : undefined,
      'aria-controls': visible ? listId : undefined,
      'aria-activedescendant': visible && active >= 0 ? `${listId}-${active}` : undefined,
      onFocus: show,
      onClick: show,
    },
    popup: visible && <OptionPopup anchor={anchor} id={listId} labelId={id}
      options={commands.map((command) => ({ value: command, label: command }))}
      active={active} onHighlight={setActive} onPick={(index) => pick(commands[index])} />,
  };
}
