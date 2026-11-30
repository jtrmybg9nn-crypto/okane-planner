import type { ComponentChildren } from 'preact';
import { AllocationTable } from './AllocationTable';
import { GoalEditor } from './GoalEditor';
import { PlannedExpenses } from './PlannedExpenses';
import { ReviewView } from './ReviewView';
import { planView, type PlanView } from '../nav';

const VIEWS: PlanView[] = ['配分', '予定出費', '目標', '振り返り'];

// View -> content mapping.
const VIEW_CONTENT: Record<PlanView, () => ComponentChildren> = {
  配分: () => <AllocationTable />,
  予定出費: () => <PlannedExpenses />,
  目標: () => <GoalEditor />,
  振り返り: () => <ReviewView />,
};

export function PlanScreen() {
  const view = planView.value;
  return (
    <section class="screen plan-screen">
      <h1 class="screen-title">計画</h1>
      <div class="seg plan-seg">
        {VIEWS.map((v) => (
          <button key={v} type="button" class={`seg-btn${v === view ? ' active' : ''}`} onClick={() => planView.value = v}>{v}</button>
        ))}
      </div>
      {VIEW_CONTENT[view]()}
    </section>
  );
}
