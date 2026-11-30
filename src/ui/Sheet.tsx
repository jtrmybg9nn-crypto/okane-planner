import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}

export function Sheet({ open, title, onClose, children }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div class="sheet-backdrop" data-testid="sheet-backdrop" onClick={onClose}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <h2 class="sheet-title">{title}</h2>
          <button type="button" class="sheet-close" onClick={onClose}>閉じる</button>
        </div>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}
