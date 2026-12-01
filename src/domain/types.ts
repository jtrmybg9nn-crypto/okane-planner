export type YM = string;      // "2027-04"
export type ISODate = string; // "2027-04-15"

export interface Category { id: string; name: string; order: number; system?: 'unknown' | 'other' }

export interface Txn {
  id: string;
  date: ISODate;
  kind: 'expense' | 'income';
  amount: number;              // 円。expense は支出額（使途不明のみ負もありうる）、income は正
  categoryId?: string;         // ② 日常支出のとき
  plannedExpenseId?: string;   // ① 予定出費の支払いのとき（categoryId なし）
  method: 'cash' | 'paypay';
  memo?: string;
  forMonth?: YM;               // 予定出費の支払いが、どの回の分か（PaySheet で記録したとき）
  source: 'manual' | 'reconcile' | 'allowance';
}

export interface FundSegment { from: YM; to?: YM; monthly: number } // to なし＝無期限

export type Schedule =
  | { type: 'recurring'; intervalMonths: number; firstDueDate: ISODate }
  | { type: 'once'; dueDate: ISODate };

export interface PlannedExpense { id: string; name: string; amount: number; schedule: Schedule; fund: FundSegment[]; archivedFrom?: YM }

export interface IncomeSettings { amount: number; intervalMonths: number; nextDate: ISODate }

export interface Settings {
  startBalance: number; startDate: ISODate; monthlyTarget: number;
  income: IncomeSettings; forecastYears: number; lastBackupAt?: string;
  /** Dated 月の目安, ascending by `from`. Absent: monthlyTarget applies to every month. */
  targetHistory?: { from: YM; amount: number }[];
}

export interface MonthPlan { month: YM; total?: number; allocations: Record<string, number> }

export interface Adjustment { id: string; sourcePeriodStart: YM; month: YM; amount: number } // +繰越 / −取り戻し

export interface Period { start: YM; end: YM }

export type ReviewChoice = 'save' | 'carry' | 'accept' | 'recover';

export interface ReviewResult {
  planTotal: number; actualTotal: number; diff: number; // diff = planTotal − actualTotal（正＝余り）
  income: number; expense: number; openingBalance: number; closingBalance: number;
  byCategory: { categoryId: string; plan?: number; actual: number; rate?: number }[];
  unknownTotal: number;
  planned: { plannedExpenseId: string; name: string; dueMonth: YM; planned: number; paid: number }[];
}

export interface Review { period: Period; createdAt: string; result: ReviewResult; choice: ReviewChoice; memo?: string }

export interface Goal { month: YM; targetBalance: number }

export interface AppData {
  settings: Settings | null; categories: Category[]; txns: Txn[];
  plannedExpenses: PlannedExpense[]; monthPlans: MonthPlan[];
  adjustments: Adjustment[]; reviews: Review[]; goal: Goal | null;
}

export interface PlanContext {
  settings: Settings; plannedExpenses: PlannedExpense[];
  monthPlans: MonthPlan[]; adjustments: Adjustment[];
}
