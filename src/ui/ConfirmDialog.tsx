import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useT } from './useT';

interface Request {
  message: string;
  title?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

const useConfirm = create<{ req: Request | null }>(() => ({ req: null }));

/** Styled replacement of window.confirm(): resolves true on "OK", false on cancel/Escape/backdrop. */
export function confirmDialog(message: string, opts: { title?: string; confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirm.getState().req?.resolve(false);
    useConfirm.setState({ req: { message, ...opts, resolve } });
  });
}

export function ConfirmHost() {
  const t = useT();
  const req = useConfirm((s) => s.req);
  const ref = useRef<HTMLDialogElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (req && !d.open) {
      d.showModal();
      okRef.current?.focus();
    }
    if (!req && d.open) d.close();
  }, [req]);

  const finish = (ok: boolean) => {
    req?.resolve(ok);
    useConfirm.setState({ req: null });
  };

  return (
    <dialog ref={ref} className="modal modal-confirm" role="alertdialog" aria-label={req?.title ?? t('confirm.title')}
      onCancel={(e) => { e.preventDefault(); finish(false); }}
      onClick={(e) => e.target === ref.current && finish(false)}>
      {req && (
        <div className="modal-body">
          <h2>{req.title ?? t('confirm.title')}</h2>
          <p className="confirm-text">{req.message}</p>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => finish(false)}>{t('confirm.cancel')}</button>
            <button ref={okRef} type="button" className={`btn ${req.danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={() => finish(true)}>
              {req.confirmLabel ?? t('confirm.ok')}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
