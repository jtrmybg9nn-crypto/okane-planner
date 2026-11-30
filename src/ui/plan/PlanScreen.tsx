import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { AllocationTable } from './AllocationTable';
import { GoalEditor } from './GoalEditor';
import { PlannedExpenses } from './PlannedExpenses';

type View = '配分' | '予定出費' | '目標' | '振り返り';
const VIEWS: View[] = ['配分', '予定出費', '目標', '振り返り'];

function Soon({ name }: { name: string }) {
  return (
    <section>
      <h2 class="section-title">{name}</h2>
      <p class="muted">準備中</p>
    </section>
  );
}

// View -> content mapping. Later tasks replace the placeholders here.
const VIEW_CONTENT: Record<View, () => ComponentChildren> = {
  配分: () => <AllocationTable />,
  予定出費: () => <PlannedExpenses />,
  目標: () => <GoalEditor />,
  振り返り: () => <Soon name="振り返り" />,
};

export function PlanScreen() {
  const [view, setView] = useState<View>('配分');
  return (
    <section class="screen plan-screen">
      <h1 class="screen-title">計画</h1>
      <div class="seg plan-seg">
        {VIEWS.map((v) => (
          <button key={v} type="button" class={`seg-btn${v === view ? ' active' : ''}`} onClick={() => setView(v)}>{v}</button>
        ))}
      </div>
      {VIEW_CONTENT[view]()}
    </section>
  );
}
