/**
 * Replaces [start, end) of a text field like typing would: through the browser's editing command,
 * so the change lands in the native undo stack (Ctrl+Z) and fires a normal input event (React onChange).
 * Returns false when the browser can't do that (e.g. tests' jsdom) - the caller then sets the value itself.
 */
export function replaceUndoable(el: HTMLInputElement | HTMLTextAreaElement, start: number, end: number, text: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  const before = el.value;
  try {
    el.focus();
    el.setSelectionRange(start, end);
    const ok = document.execCommand('insertText', false, text);
    // some browsers report success without changing anything
    return ok && el.value !== before;
  } catch {
    return false;
  }
}
