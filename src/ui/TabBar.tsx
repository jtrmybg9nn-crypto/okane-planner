export const TABS = ['ホーム', '今月', '計画', '見通し', '設定'] as const;
export type TabName = (typeof TABS)[number];

export function TabBar({ active, onSelect }: { active: TabName; onSelect: (t: TabName) => void }) {
  return (
    <nav class="tabbar" role="tablist" aria-label="メニュー">
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={t === active}
          class={t === active ? 'tab active' : 'tab'}
          onClick={() => onSelect(t)}
        >
          {t}
        </button>
      ))}
    </nav>
  );
}
