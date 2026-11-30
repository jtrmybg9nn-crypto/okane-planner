import type { ComponentChildren } from 'preact';

interface BannerProps {
  tone: 'info';
  action?: { label: string; onClick: () => void };
  onClose?: () => void;
  children: ComponentChildren;
}

export function Banner({ tone, action, onClose, children }: BannerProps) {
  return (
    <div class={`banner banner-${tone}`} role="status">
      <span class="banner-text">{children}</span>
      {action && (
        <button type="button" class="banner-action" onClick={action.onClick}>{action.label}</button>
      )}
      {onClose && (
        <button type="button" class="banner-close" aria-label="閉じる" onClick={onClose}>×</button>
      )}
    </div>
  );
}
