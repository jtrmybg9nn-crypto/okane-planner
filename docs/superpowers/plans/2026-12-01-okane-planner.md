# お金の計画アプリ（okane-planner）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iPhone のホーム画面に置いて使う、端末内だけで完結する家計の計画・記録アプリ（PWA）を作る。

**Architecture:** 計算はすべて `src/domain/` の純粋関数にまとめ、Vitest で単体テストする。保存は IndexedDB（`idb`）で行い、起動時に全データをメモリに読み込む。UI は Preact と signals で書く。ビルド結果は静的ファイルだけになり、無料の静的ホスティング（GitHub Pages）から HTTPS で配信する。

**Tech Stack:** Node.js 24 LTS、TypeScript 5、Vite 6、Preact 10（`@preact/preset-vite`、`@preact/signals`）、idb 8、vite-plugin-pwa、Vitest 3、jsdom、fake-indexeddb、@testing-library/preact。

**Spec:** `docs/superpowers/specs/2026-12-01-okane-planner-design.md`（以下「設計書」。節番号は設計書の番号）

## Global Constraints

- 表示言語は日本語。金額は日本円の**整数のみ**。表示は `¥12,345`、マイナスは `−¥1,200`（U+2212 の「−」を使う）。
- 外部への通信は、アプリ本体の読み込み以外に**一切行わない**。解析ツール、CDN フォント、外部 API はどれも使わない。
- 日付はすべて**端末のローカル時刻**で扱う。`YYYY-MM-DD`（ISODate）と `YYYY-MM`（YM）の文字列で持つ。`toISOString()` で日付を作ってはいけない（UTC にずれるため）。
- 月の区切りはカレンダー月。年度は4月始まり（2027-03 は 2026 年度）。
- 端数処理：積み立ては切り上げ（設計書 7.2）、繰り越しは均等割りで端数を最初の月に入れる（7.4）、目標の「毎月あと○円」は切り上げ（7.5）。
- 超過や不足は色と数字だけで示す。警告ダイアログ、責めるような言葉、絵文字は使わない（設計書 4）。
- 振り返りやバックアップの案内は、記録の操作をさえぎらない（モーダルにしない）。
- 初期値：仕送り 80,000円／2ヶ月、月の目安 40,000円、見通し2年（1〜5年で切り替え）。
- 初期カテゴリ（この順）：食費・日用品・書籍・衣服・移動・交流・交際・その他・使途不明。「使途不明」は削除できず、ホームのカテゴリボタンには出さない。
- バックアップ JSON には `app: "okane-planner"` と `version: 1` を入れる。

## Review Focus

1. **深夜0時〜9時の日付**：日本時間で日付が変わった直後に記録すると、UTC では前日になる。記録日は端末のローカル日付であるべき。→ Task 1 の `todayLocal` のテスト。
2. **何期ぶんも振り返りをためた場合**：数ヶ月アプリを開かず、終わった計画期が2つ以上たまっていても、古い順に1つずつ振り返れること。繰り越しは、それぞれの期の「次の期」に入ること。→ Task 4 の `pendingReviews` と `adjustmentsFromChoice` のテスト。
3. **壊れたファイルや別のアプリのファイルからの復元**：読み込みに失敗したとき、今あるデータが1件も消えないこと。→ Task 7 のテスト。
4. **出発日より前の日付の記録**：出発点より前の日付は残高計算に入らないので、入力の時点で選べないようにする（日付の下限は出発日）。→ Task 5 の残高テストと Task 9 の UI テスト。
5. **0円・極端な金額の入力**：0円ではカテゴリを押しても保存されないこと。テンキーの入力は 9,999,999 円で止まること。→ Task 8 のテスト。

---

## ファイル構成

```
okane-planner/
  package.json  tsconfig.json  vite.config.ts  index.html
  public/icon-192.png  public/icon-512.png  public/apple-touch-icon.png
  src/
    main.tsx                    起動、persist() 要求、App のマウント
    domain/                     計算（純粋関数。UI と DB に依存しない）
      types.ts                  データ型
      month.ts                  YM と ISODate の操作
      money.ts                  切り上げ、均等割り、円表示
      sinkingFund.ts            積み立て・自由に使える額（7.2）
      plan.ts                   月の計画・未配分・今月あと使える額・コピー操作（7.3）
      periods.ts                計画期と未実施の振り返り（7.4）
      review.ts                 振り返りの集計と繰り越し（7.4）
      balance.ts                実際の残高（7.6）
      forecast.ts               残高見通し（7.6）
      goal.ts                   長期目標の判定（7.5）
      reconcile.ts              残高合わせ（7.8）
      defaults.ts               初期カテゴリ・初期設定
    db/
      db.ts                     IndexedDB の開き方と読み書き
      backup.ts                 バックアップの書き出しと読み込み
    state/
      store.ts                  signals によるアプリ状態と操作
    ui/
      App.tsx  TabBar.tsx  Banner.tsx  Sheet.tsx  styles.css
      onboarding/Onboarding.tsx
      home/HomeScreen.tsx  home/Keypad.tsx
      month/MonthScreen.tsx  month/TxnEditSheet.tsx  month/ReconcileSheet.tsx  month/IncomeSheet.tsx
      plan/PlanScreen.tsx  plan/AllocationTable.tsx  plan/MonthEditor.tsx
      plan/PlannedExpenses.tsx  plan/GoalEditor.tsx  plan/ReviewScreen.tsx  plan/ReviewHistory.tsx
      forecast/ForecastScreen.tsx  forecast/BalanceChart.tsx
      settings/SettingsScreen.tsx
  tests/                        src と同じ構成で *.test.ts(x)
  .github/workflows/deploy.yml
  README.md                     iPhone への入れ方とバックアップの手順
```

## データ型（Task 2 で `src/domain/types.ts` に定義。全タスク共通）

```ts
export type YM = string;      // "2027-04"
export type ISODate = string; // "2027-04-15"

export interface Category { id: string; name: string; order: number; system?: 'unknown' }

export interface Txn {
  id: string;
  date: ISODate;
  kind: 'expense' | 'income';
  amount: number;              // 円。expense は支出額（使途不明のみ負もありうる）、income は正
  categoryId?: string;         // ② 日常支出のとき
  plannedExpenseId?: string;   // ① 予定出費の支払いのとき（categoryId なし）
  method: 'cash' | 'paypay';
  memo?: string;
  source: 'manual' | 'reconcile' | 'allowance';
}

export interface FundSegment { from: YM; to?: YM; monthly: number } // to なし＝無期限

export type Schedule =
  | { type: 'recurring'; intervalMonths: number; firstDueDate: ISODate }
  | { type: 'once'; dueDate: ISODate };

export interface PlannedExpense { id: string; name: string; amount: number; schedule: Schedule; fund: FundSegment[] }

export interface IncomeSettings { amount: number; intervalMonths: number; nextDate: ISODate }

export interface Settings {
  startBalance: number; startDate: ISODate; monthlyTarget: number;
  income: IncomeSettings; forecastYears: number; lastBackupAt?: string;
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
```

---

### Task 0: 開発環境の準備（Node.js）

このMacには Node.js がない。Homebrew もない。

- [ ] **Step 1:** 本人の許可を得てから、nodejs.org の Node.js 24 LTS（macOS 用 .pkg）を本人にインストールしてもらう。インストーラは管理者パスワードを求めるので、本人が操作する。
- [ ] **Step 2:** 確認する。Run: `node -v && npm -v`　Expected: `v24.` で始まるバージョンと npm のバージョンが表示される。

### Task 1: プロジェクトの土台と日付・金額の道具

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/domain/month.ts`, `src/domain/money.ts`
- Test: `tests/domain/month.test.ts`, `tests/domain/money.test.ts`

**Interfaces:**
- Produces（month.ts）：`ymOf(d: ISODate): YM`、`addMonths(ym: YM, n: number): YM`、`monthsBetween(a: YM, b: YM): number`（b − a）、`monthRange(from: YM, to: YM): YM[]`（両端含む。to < from なら []）、`fiscalYearOf(ym: YM): number`、`fiscalMonths(fy: number): YM[]`、`todayLocal(now?: Date): ISODate`、`endOfMonthDate(ym: YM): ISODate`
- Produces（money.ts）：`ceilDiv(a: number, b: number): number`、`splitEvenly(amount: number, n: number): number[]`、`formatYen(n: number): string`

- [ ] **Step 1: 土台を作る。** `package.json`（`"type": "module"`、scripts：`dev`=`vite`、`build`=`tsc --noEmit && vite build`、`test`=`vitest run`）。依存：`preact`、`@preact/signals`、`idb`。開発依存：`vite`、`@preact/preset-vite`、`vite-plugin-pwa`、`typescript`、`vitest`、`jsdom`、`fake-indexeddb`、`@testing-library/preact`。`vite.config.ts` は `base: './'`、`test.environment: 'jsdom'`。`tsconfig.json` は `strict: true`、`jsx: react-jsx`、`jsxImportSource: preact`。`.gitignore` に `node_modules`、`dist` を入れる。`npm install` を実行する。
- [ ] **Step 2: 失敗するテストを書く**

```ts
// tests/domain/month.test.ts
expect(addMonths('2026-12', 1)).toBe('2027-01');
expect(addMonths('2027-01', -1)).toBe('2026-12');
expect(monthsBetween('2027-04', '2027-08')).toBe(4);
expect(monthRange('2027-04', '2027-06')).toEqual(['2027-04', '2027-05', '2027-06']);
expect(monthRange('2027-06', '2027-04')).toEqual([]);
expect(fiscalYearOf('2027-03')).toBe(2026);
expect(fiscalYearOf('2027-04')).toBe(2027);
expect(fiscalMonths(2026)[0]).toBe('2026-04');
expect(fiscalMonths(2026)[11]).toBe('2027-03');
expect(endOfMonthDate('2028-02')).toBe('2028-02-29');
// Review Focus 1：JST 0:30 はその日の日付
test('todayLocal はローカル日付', () => {
  process.env.TZ = 'Asia/Tokyo';
  expect(todayLocal(new Date('2026-11-30T15:30:00Z'))).toBe('2026-12-01');
});
// tests/domain/money.test.ts
expect(ceilDiv(10000, 3)).toBe(3334);
expect(splitEvenly(3001, 2)).toEqual([1501, 1500]);
expect(splitEvenly(-3001, 2)).toEqual([-1501, -1500]);
expect(splitEvenly(0, 2)).toEqual([0, 0]);
expect(formatYen(12345)).toBe('¥12,345');
expect(formatYen(-1200)).toBe('−¥1,200');
```

TZ はテストファイルの先頭か `vitest` の設定（`env: { TZ: 'Asia/Tokyo' }`）で固定する。

- [ ] **Step 3: 失敗を確認する。** Run: `npx vitest run tests/domain`　Expected: FAIL（モジュールが見つからない）
- [ ] **Step 4: `month.ts` と `money.ts` を実装する。** `splitEvenly` は `base = Math.trunc(amount / n)`、残り `amount − base·n` を先頭の要素に足す。
- [ ] **Step 5: 成功を確認する。** Run: `npx vitest run tests/domain`　Expected: PASS
- [ ] **Step 6: コミットする。** `git add -A && git commit -m "chore: scaffold project; add month and money helpers"`

### Task 2: データ型・初期値・積み立て（設計書 7.2）

**Files:**
- Create: `src/domain/types.ts`（上の「データ型」をそのまま）、`src/domain/defaults.ts`、`src/domain/sinkingFund.ts`
- Test: `tests/domain/sinkingFund.test.ts`

**Interfaces:**
- Consumes：Task 1 の month・money
- Produces（defaults.ts）：`defaultCategories(): Category[]`（Global Constraints の順。使途不明は `system: 'unknown'`）、`defaultSettings(startBalance: number, startDate: ISODate, nextDate: ISODate): Settings`、`newId(): string`（`crypto.randomUUID()`）
- Produces（sinkingFund.ts）：
  - `createFund(amount: number, schedule: Schedule, registeredMonth: YM): FundSegment[]`
  - `rescheduleFund(pe: PlannedExpense, next: { amount: number; schedule: Schedule }, editMonth: YM): FundSegment[]`
  - `contributionFor(pe: PlannedExpense, month: YM): number`
  - `sinkingTotal(pes: PlannedExpense[], month: YM): number`
  - `dueMonths(pe: PlannedExpense, from: YM, to: YM): YM[]`
  - `freeAmount(settings: Settings, pes: PlannedExpense[], month: YM): number`（＝ monthlyTarget − sinkingTotal）

積み立ての規則：
- recurring：`[{ from: registeredMonth, monthly: ceilDiv(amount, intervalMonths) }]`（`to` はなし）
- once：`[{ from: registeredMonth, to: ymOf(dueDate), monthly: ceilDiv(amount, n) }]`。n は登録月から支払い月まで、両端を含む月数。n ≤ 0 なら `[]`。
- `rescheduleFund`：
  - editMonth より前の区間を editMonth − 1 で打ち切る。区間がまるごと editMonth 以降にあるなら捨てる。
  - once の場合：残り ＝ 新しい金額 − 打ち切った区間で積み立てた合計。残りを editMonth から新しい支払い月まで、両端を含めて切り上げで割り、新しい区間として足す。支払い月が editMonth より前なら足さない。
  - recurring の場合：editMonth から新しい金額で、`to` なしの区間を足す。

- [ ] **Step 1: 失敗するテストを書く**

```ts
const once = (amount: number, due: ISODate, reg: YM): PlannedExpense =>
  ({ id: 'x', name: '合宿', amount, schedule: { type: 'once', dueDate: due }, fund: createFund(amount, { type: 'once', dueDate: due }, reg) });
const pe = once(50000, '2027-08-20', '2027-04');
expect(contributionFor(pe, '2027-03')).toBe(0);
expect(contributionFor(pe, '2027-04')).toBe(10000);
expect(contributionFor(pe, '2027-08')).toBe(10000);
expect(contributionFor(pe, '2027-09')).toBe(0);
expect(contributionFor(once(10000, '2027-06-01', '2027-04'), '2027-05')).toBe(3334);
// 繰り返し
const pass: PlannedExpense = { id: 'p', name: '定期券', amount: 30000,
  schedule: { type: 'recurring', intervalMonths: 6, firstDueDate: '2027-04-01' }, fund: [] };
pass.fund = createFund(30000, pass.schedule, '2026-12');
expect(contributionFor(pass, '2030-01')).toBe(5000);
expect(dueMonths(pass, '2027-01', '2028-04')).toEqual(['2027-04', '2027-10', '2028-04']);
// 割り直し：6月に 60,000円へ変更 → 4・5月で 20,000 積み立て済み、残り 40,000 を 6〜8月の3ヶ月で割る
const edited = { ...pe, amount: 60000, fund: rescheduleFund(pe, { amount: 60000, schedule: pe.schedule }, '2027-06') };
expect(contributionFor(edited, '2027-05')).toBe(10000);
expect(contributionFor(edited, '2027-06')).toBe(13334);
// 登録月に変更 → 区間を置きかえる
expect(rescheduleFund(pe, { amount: 40000, schedule: pe.schedule }, '2027-04')).toEqual([{ from: '2027-04', to: '2027-08', monthly: 8000 }]);
// 支払い月を変更月より前にした → それ以降は積み立てない
const moved = rescheduleFund(pe, { amount: 50000, schedule: { type: 'once', dueDate: '2027-05-10' } }, '2027-06');
expect(moved.every(s => s.to! < '2027-06')).toBe(true);
// 自由に使える額
expect(freeAmount(defaultSettings(0, '2026-12-01', '2026-12-25'), [pass], '2027-01')).toBe(35000);
expect(defaultCategories().map(c => c.name)).toEqual(['食費','日用品','書籍','衣服','移動','交流','交際','その他','使途不明']);
```

- [ ] **Step 2: 失敗を確認する。** Run: `npx vitest run tests/domain/sinkingFund.test.ts`　Expected: FAIL
- [ ] **Step 3: `types.ts`、`defaults.ts`、`sinkingFund.ts` を実装する。**
- [ ] **Step 4: 成功を確認する。** 同じコマンドで PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(domain): sinking funds and free amount"`

### Task 3: 月の計画（設計書 7.3）

**Files:**
- Create: `src/domain/plan.ts`
- Test: `tests/domain/plan.test.ts`

**Interfaces:**
- Consumes：`freeAmount`、型
- Produces：
  - `basePlanTotal(ctx: PlanContext, month: YM): number`（`MonthPlan.total ?? freeAmount`）
  - `adjustmentFor(ctx: PlanContext, month: YM): number`
  - `planTotal(ctx: PlanContext, month: YM): number`（base ＋ adjustment）
  - `allocationsFor(ctx: PlanContext, month: YM): Record<string, number>`
  - `unallocated(ctx: PlanContext, month: YM): number`（planTotal − 内訳の合計）
  - `overFree(ctx: PlanContext, month: YM): number`（max(0, basePlanTotal − freeAmount)。繰り越しは含めない）
  - `dailyTxns(txns: Txn[], month: YM): Txn[]`（kind=expense かつ plannedExpenseId なし）
  - `dailySpent(txns: Txn[], month: YM): number`
  - `spentByCategory(txns: Txn[], month: YM): Record<string, number>`
  - `remainingThisMonth(ctx: PlanContext, txns: Txn[], month: YM): number`（planTotal − dailySpent）
  - `copyMonthForward(plans: MonthPlan[], from: YM): MonthPlan[]`（from の total と内訳を、同じ年度の残りの月に上書きコピーした新しい配列）
  - `copyFiscalYear(plans: MonthPlan[], fromFy: number, toFy: number): MonthPlan[]`

- [ ] **Step 1: 失敗するテストを書く**

```ts
// settings：目安 40,000、予定出費なし。2027-04 は total 30,000・内訳 { 食費: 15000, 交際: 5000 }
// adjustments：2027-04 に +1,500
expect(basePlanTotal(ctx, '2027-04')).toBe(30000);
expect(planTotal(ctx, '2027-04')).toBe(31500);
expect(unallocated(ctx, '2027-04')).toBe(11500);
expect(planTotal(ctx, '2027-05')).toBe(40000);        // 計画なしの月は自由に使える額
expect(overFree({ ...ctx, monthPlans: [{ month: '2027-06', total: 45000, allocations: {} }] }, '2027-06')).toBe(5000);
// 支出：食費 650、予定出費の支払い 30,000（数えない）、使途不明 −200（実際の残高のほうが多かった）
expect(dailySpent(txns, '2027-04')).toBe(450);
expect(remainingThisMonth(ctx, txns, '2027-04')).toBe(31050);
expect(spentByCategory(txns, '2027-04')).toEqual({ food: 650, unknown: -200 });
expect(copyMonthForward(ctx.monthPlans, '2027-04').filter(p => p.total === 30000).map(p => p.month))
  .toEqual(fiscalMonths(2027));
expect(copyFiscalYear(ctx.monthPlans, 2027, 2028).find(p => p.month === '2028-04')?.total).toBe(30000);
```

- [ ] **Step 2: 失敗を確認する。** Run: `npx vitest run tests/domain/plan.test.ts`　Expected: FAIL
- [ ] **Step 3: `plan.ts` を実装する。**
- [ ] **Step 4: 成功を確認する。** PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(domain): monthly plan, unallocated, remaining"`

### Task 4: 計画期と振り返り（設計書 7.4）

**Files:**
- Create: `src/domain/periods.ts`、`src/domain/review.ts`
- Test: `tests/domain/periods.test.ts`、`tests/domain/review.test.ts`

**Interfaces:**
- Consumes：plan.ts、sinkingFund.ts の `dueMonths`、Task 5 の `balanceAtEndOf`（このタスクでは引数として受け取る）
- Produces（periods.ts）：
  - `periodOf(income: IncomeSettings, month: YM): Period`。基準月 A ＝ `ymOf(income.nextDate)`、間隔 k。start ＝ A + k·floor(monthsBetween(A, month) / k)、end ＝ start + k − 1。負の数でも floor が正しくはたらくこと。
  - `nextPeriod(p: Period): Period`
  - `pendingReviews(income: IncomeSettings, startDate: ISODate, reviews: Review[], today: ISODate): Period[]`。対象は、出発日の月を含む期から、今日の月の直前に終わった期まで。保存済みの振り返りの `period.start` と一致するものは除く。古い順に返す。
- Produces（review.ts）：
  - `computeReview(args: { ctx: PlanContext; txns: Txn[]; categories: Category[]; period: Period; balanceAtEndOf: (m: YM) => number }): ReviewResult`
  - `adjustmentsFromChoice(period: Period, diff: number, choice: ReviewChoice): Omit<Adjustment, 'id'>[]`。`carry` かつ diff > 0、または `recover` かつ diff < 0 のときだけ、`splitEvenly(diff, 月数)` を `nextPeriod(period)` の各月に割り当てる。それ以外は `[]`。

`computeReview` の中身：
- planTotal、actualTotal は期間内の各月の合計。
- income、expense は期間内のすべての取引の合計（予定出費の支払いを含む）。
- openingBalance ＝ balanceAtEndOf(start − 1)、closingBalance ＝ balanceAtEndOf(end)。
- byCategory は全カテゴリぶん。期間中にどこかの月で内訳があるカテゴリだけ plan を持つ。rate ＝ actual / plan（plan > 0 のとき）。
- planned は期間中に支払い月がある予定出費。paid はその予定に結びついた期間内の支払いの合計。

- [ ] **Step 1: 失敗するテストを書く**

```ts
const income = { amount: 80000, intervalMonths: 2, nextDate: '2026-12-25' };
expect(periodOf(income, '2027-01')).toEqual({ start: '2026-12', end: '2027-01' });
expect(periodOf(income, '2026-11')).toEqual({ start: '2026-10', end: '2026-11' });
expect(nextPeriod({ start: '2026-12', end: '2027-01' })).toEqual({ start: '2027-02', end: '2027-03' });
// Review Focus 2：開かずに2期が終わった → 古い順に2つ
expect(pendingReviews(income, '2026-12-01', [], '2027-04-03'))
  .toEqual([{ start: '2026-12', end: '2027-01' }, { start: '2027-02', end: '2027-03' }]);
expect(pendingReviews(income, '2026-12-01', [{ period: { start: '2026-12', end: '2027-01' } } as Review], '2027-04-03'))
  .toEqual([{ start: '2027-02', end: '2027-03' }]);
expect(pendingReviews(income, '2026-12-01', [], '2027-01-31')).toEqual([]); // 期の途中
// 繰り越し・取り戻し
expect(adjustmentsFromChoice({ start: '2026-12', end: '2027-01' }, 3001, 'carry'))
  .toEqual([{ sourcePeriodStart: '2026-12', month: '2027-02', amount: 1501 }, { sourcePeriodStart: '2026-12', month: '2027-03', amount: 1500 }]);
expect(adjustmentsFromChoice({ start: '2026-12', end: '2027-01' }, -4000, 'recover').map(a => a.amount)).toEqual([-2000, -2000]);
expect(adjustmentsFromChoice({ start: '2026-12', end: '2027-01' }, 3001, 'save')).toEqual([]);
expect(adjustmentsFromChoice({ start: '2026-12', end: '2027-01' }, -4000, 'carry')).toEqual([]);
// computeReview：12〜1月、計画 60,000（12月・1月とも total 30,000。12月だけ 食費 15,000 の内訳）
// 支出：食費 31,500、交際 8,000、使途不明 1,200、予定出費「定期券」の支払い 30,000（1月払い予定・金額 30,000）
// → actualTotal 40,700、diff 19,300、食費 rate ≈ 2.1（plan 15,000）、交際は plan なし、unknownTotal 1,200
// → planned = [{ name: '定期券', dueMonth: '2027-01', planned: 30000, paid: 30000 }]
```

- [ ] **Step 2: 失敗を確認する。** Run: `npx vitest run tests/domain/periods.test.ts tests/domain/review.test.ts`　Expected: FAIL
- [ ] **Step 3: `periods.ts` と `review.ts` を実装する。**
- [ ] **Step 4: 成功を確認する。** PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(domain): planning periods and reviews"`

### Task 5: 残高・見通し・長期目標（設計書 7.5・7.6）

**Files:**
- Create: `src/domain/balance.ts`、`src/domain/forecast.ts`、`src/domain/goal.ts`
- Test: `tests/domain/balance.test.ts`、`tests/domain/forecast.test.ts`、`tests/domain/goal.test.ts`

**Interfaces:**
- Produces（balance.ts）：
  - `balanceAtEndOf(settings: Settings, txns: Txn[], month: YM): number`（出発点 ＋ 収入 − 支出。対象は出発日以上、月末以下の日付の取引）
  - `currentBalance(settings: Settings, txns: Txn[]): number`（出発日以上のすべての取引）
  - `allowanceReceived(txns: Txn[], month: YM): boolean`（source=allowance の収入がその月にある）
  - `isAllowanceMonth(income: IncomeSettings, month: YM): boolean`（ymOf(nextDate) 以降で、間隔に合う月）
- Produces（forecast.ts）：
  - `forecastMonths(years: number, goal: Goal | null, today: ISODate): number`（max(12·years, 今月から目標月までの月数 ＋ 1)）
  - `forecast(args: { data: AppData & { settings: Settings }; today: ISODate; months: number }): ForecastRow[]`
  - `interface ForecastRow { month: YM; kind: 'actual' | 'current' | 'plan'; balance: number; income: number; spending: number; plannedPayments: { name: string; amount: number }[]; periodStart: boolean }`
- Produces（goal.ts）：
  - `evaluateGoal(goal: Goal, rows: ForecastRow[], today: ISODate): { status: 'ahead'; surplus: number } | { status: 'short'; shortfall: number; perMonth: number } | { status: 'out-of-range' }`。perMonth ＝ ceilDiv(shortfall, monthsBetween(今月, goal.month) ＋ 1)。

見通しの各行の決め方（設計書 9 で作り手に任された「今月の扱い」をここで決める）：
- **過去の月**（出発月以上、今月より前）：kind=actual。balance ＝ balanceAtEndOf。income、spending はその月の実績。
- **今月**：kind=current。balance ＝ currentBalance ＋（仕送り月かつ未受け取りなら仕送り額）− max(0, remainingThisMonth) −（今月が支払い月で、まだ支払いの記録がない予定出費の金額）。
- **将来の月**：kind=plan。balance ＝ 前の月の balance ＋（仕送り月なら仕送り額）− planTotal −（その月が支払い月の予定出費の金額）。
- periodStart ＝ その月が periodOf の start と一致する。
- 行は出発月（または今月から見通し期間内）から並べる。表示は今月以降が中心だが、過去の月も残す。

- [ ] **Step 1: 失敗するテストを書く**

```ts
// Review Focus 4：出発日より前の取引は残高に入らない
// settings：出発点 50,000（2026-12-01）、仕送り 80,000、次回 2026-12-25、間隔2、目安 40,000、予定出費なし
// txns：2026-11-30 の支出 999（無視される）、2026-12-03 の食費 650
expect(currentBalance(settings, txns)).toBe(49350);
expect(isAllowanceMonth(settings.income, '2027-02')).toBe(true);
expect(isAllowanceMonth(settings.income, '2027-03')).toBe(false);
// 見通し：today = 2026-12-10、3ヶ月
const rows = forecast({ data, today: '2026-12-10', months: 3 });
expect(rows.map(r => [r.month, r.kind, r.balance])).toEqual([
  ['2026-12', 'current', 49350 + 80000 - (40000 - 650)],   // 90,000
  ['2027-01', 'plan', 90000 - 40000],                       // 50,000
  ['2027-02', 'plan', 50000 + 80000 - 40000],               // 90,000
]);
// 予定出費 30,000 が 2027-01 払い（積み立て中）なら、1月の行から 30,000 が引かれ、plannedPayments に入る
expect(forecastMonths(2, { month: '2030-03', targetBalance: 0 }, '2026-12-10')).toBe(40);
// 目標（2026-12〜2027-02 は3ヶ月）
expect(evaluateGoal({ month: '2027-02', targetBalance: 100000 }, rows, '2026-12-10'))
  .toEqual({ status: 'short', shortfall: 10000, perMonth: 3334 });
expect(evaluateGoal({ month: '2027-02', targetBalance: 80000 }, rows, '2026-12-10'))
  .toEqual({ status: 'ahead', surplus: 10000 });
expect(evaluateGoal({ month: '2031-01', targetBalance: 1 }, rows, '2026-12-10')).toEqual({ status: 'out-of-range' });
```

- [ ] **Step 2: 失敗を確認する。** Run: `npx vitest run tests/domain/balance.test.ts tests/domain/forecast.test.ts tests/domain/goal.test.ts`　Expected: FAIL
- [ ] **Step 3: 3つのファイルを実装する。**
- [ ] **Step 4: 成功を確認する。** PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(domain): balance, forecast, long-term goal"`

### Task 6: 残高合わせ（設計書 7.8）

**Files:**
- Create: `src/domain/reconcile.ts`
- Test: `tests/domain/reconcile.test.ts`

**Interfaces:**
- Produces：`reconcile(args: { recorded: number; actual: { cash: number; bank: number; paypay: number }; unknownCategoryId: string; today: ISODate }): { txn: Omit<Txn, 'id'> | null; message: string }`
  - txn：kind=expense、amount ＝ recorded − 実際の合計、categoryId ＝ 使途不明、method='cash'、source='reconcile'、date=today。差が 0 なら null。
  - message の文言はこのとおりにする：差が負なら `記録との差 −1,200円を使途不明として記録しました`、正なら `記録との差 +1,200円を使途不明として記録しました`、0 なら `記録と実際の残高は一致しています`。符号は実際の合計 − 記録。

- [ ] **Step 1: 失敗するテストを書く**

```ts
const r = reconcile({ recorded: 49350, actual: { cash: 8150, bank: 40000, paypay: 0 }, unknownCategoryId: 'u', today: '2026-12-20' });
expect(r.txn).toMatchObject({ kind: 'expense', amount: 1200, categoryId: 'u', source: 'reconcile', date: '2026-12-20' });
expect(r.message).toBe('記録との差 −1,200円を使途不明として記録しました');
const up = reconcile({ recorded: 49350, actual: { cash: 10550, bank: 40000, paypay: 0 }, unknownCategoryId: 'u', today: '2026-12-20' });
expect(up.txn?.amount).toBe(-1200);
expect(up.message).toBe('記録との差 +1,200円を使途不明として記録しました');
expect(reconcile({ recorded: 100, actual: { cash: 100, bank: 0, paypay: 0 }, unknownCategoryId: 'u', today: '2026-12-20' }).txn).toBeNull();
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → 成功を確認。Run: `npx vitest run tests/domain/reconcile.test.ts`
- [ ] **Step 5: コミットする。** `git commit -m "feat(domain): balance reconciliation"`

### Task 7: 保存とバックアップ（設計書 7.10）

**Files:**
- Create: `src/db/db.ts`、`src/db/backup.ts`
- Test: `tests/db/db.test.ts`、`tests/db/backup.test.ts`（先頭で `import 'fake-indexeddb/auto'`）

**Interfaces:**
- Produces（db.ts）：
  - `openAppDb(name = 'okane-planner'): Promise<AppDb>`。ストアは settings、goal（どちらもキー `'main'` の1件）、categories、txns、plannedExpenses、adjustments（キーは id）、monthPlans（キーは month）、reviews（キーは `period.start`）。
  - `loadAll(db: AppDb): Promise<AppData>`
  - `putItem(db: AppDb, store: StoreName, value: unknown): Promise<void>`
  - `deleteItem(db: AppDb, store: StoreName, key: string): Promise<void>`
  - `replaceAll(db: AppDb, data: AppData): Promise<void>`。1つのトランザクションで全ストアを消して書き直す。
- Produces（backup.ts）：
  - `exportBackup(data: AppData, now: Date): string`。中身は `{ app: 'okane-planner', version: 1, exportedAt, data }`。
  - `parseBackup(text: string): AppData`。JSON でない、app が違う、version が 1 でない、必須の配列がない、のどれかなら `BackupError` を投げる。メッセージは `このファイルは okane-planner のバックアップではありません` または `このバックアップの形式には対応していません`。
  - `backupFileName(now: Date): string` → `okane-planner-backup-2026-12-01.json`（ローカル日付）

- [ ] **Step 1: 失敗するテストを書く**

```ts
// db：putItem → loadAll で同じものが返る。replaceAll のあとは古い txn が残らない。
// backup：exportBackup → parseBackup で元と同じ AppData に戻る
expect(() => parseBackup('not json')).toThrow('このファイルは okane-planner のバックアップではありません');
expect(() => parseBackup(JSON.stringify({ app: 'other', version: 1, data: {} }))).toThrow(BackupError);
expect(() => parseBackup(JSON.stringify({ app: 'okane-planner', version: 2, data: {} }))).toThrow('このバックアップの形式には対応していません');
// Review Focus 3：読み込みに失敗しても DB は変わらない
test('壊れたファイルでは既存データが消えない', async () => {
  const db = await openAppDb('t3'); await putItem(db, 'txns', sampleTxn);
  await expect(restoreFromText(db, '{"app":"okane-planner","version":1}')).rejects.toThrow();
  expect((await loadAll(db)).txns).toHaveLength(1);
});
```

`restoreFromText(db: AppDb, text: string): Promise<AppData>` も backup.ts に置く。`parseBackup` が通ってから `replaceAll` を呼ぶ。

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → 成功を確認。Run: `npx vitest run tests/db`
- [ ] **Step 5: コミットする。** `git commit -m "feat(db): IndexedDB storage and JSON backup"`

### Task 8: アプリの骨組み・はじめての設定・ホーム（記録）画面

**Files:**
- Create: `src/state/store.ts`、`src/main.tsx`、`src/ui/App.tsx`、`src/ui/TabBar.tsx`、`src/ui/Banner.tsx`、`src/ui/Sheet.tsx`、`src/ui/styles.css`、`src/ui/onboarding/Onboarding.tsx`、`src/ui/home/HomeScreen.tsx`、`src/ui/home/Keypad.tsx`、`public/` のアイコン3つ
- Modify: `vite.config.ts`（vite-plugin-pwa：`registerType: 'autoUpdate'`、manifest は `name: 'お金の計画'`、`short_name: 'お金'`、`display: 'standalone'`、`lang: 'ja'`、`start_url: './'`。すべてのアセットをプリキャッシュする）、`index.html`（`apple-mobile-web-app-capable`、`apple-touch-icon`、`viewport-fit=cover`）
- Test: `tests/ui/home.test.tsx`、`tests/ui/onboarding.test.tsx`

**Interfaces:**
- Consumes：domain 全部、db
- Produces（store.ts）：signal `data: Signal<AppData>`、computed `ctx: ReadonlySignal<PlanContext | null>`、signal `today: Signal<ISODate>`（画面が表示に戻ったら `todayLocal()` で更新）、`initStore(db: AppDb): Promise<void>`。操作はどれも DB に書いてから signal を更新する：
  - `completeOnboarding(input: { startBalance: number; nextDate: ISODate; amount: number; intervalMonths: number }): Promise<void>`
  - `addTxn(t: Omit<Txn, 'id'>): Promise<Txn>`、`updateTxn(t: Txn)`、`deleteTxn(id: string)`
  - `receiveAllowance(): Promise<void>`（仕送りの収入を記録し、nextDate を間隔ぶん進める）
  - `savePlannedExpense(pe: { id?: string; name: string; amount: number; schedule: Schedule }): Promise<void>`（新規なら `createFund`、変更なら今月で `rescheduleFund`）、`deletePlannedExpense(id: string)`
  - `saveMonthPlan(p: MonthPlan)`、`setMonthPlans(plans: MonthPlan[])`
  - `saveReview(r: Review, adjustments: Omit<Adjustment, 'id'>[])`
  - `saveGoal(g: Goal | null)`、`saveSettings(s: Settings)`、`saveCategories(cs: Category[])`
  - `doReconcile(actual: { cash: number; bank: number; paypay: number }): Promise<string>`（メッセージを返す）
  - `markBackedUp(now: Date)`、`restore(text: string)`
- Produces（UI）：`<App>` は settings が null なら `<Onboarding>`、それ以外はタブ「ホーム｜今月｜計画｜見通し｜設定」。`<Banner tone="info" action={...}>` はホーム上部の控えめな案内。`<Sheet>` は下から出るパネル。

ホーム画面（設計書 7.9 の図のとおり）：
- 上部：「今月あと使える額」を大きく表示し、その下に「（今月の計画 ¥30,000）」。マイナスのときは数字の色だけを変える。
- テンキー：`7 8 9 / 4 5 6 / 1 2 3 / 0 00 ⌫`。最大 9,999,999。
- 現金／PayPay の切り替え。アプリを開くたびに初期値の「現金」に戻る。
- カテゴリボタン：使途不明以外を order 順に並べる。押すと、その日付・その支払い方法で保存し、テンキーを 0 に戻す。下部に `食費 ¥650 を記録しました［取り消す］` を4秒間表示する。
- 「詳細」ボタン：メモと日付の欄を開く（日付の下限は出発日、上限は今日）。
- アプリ起動時に `navigator.storage.persist()` を1回だけ要求する（main.tsx）。

はじめての設定：いまの手元のお金の合計、次に仕送りが入る日、仕送りの金額（初期値 80,000）、間隔（初期値 2ヶ月）を入力する。月の目安は金額 ÷ 間隔を初期値とし、あとで設定から変えられる。出発日は今日。保存すると、初期カテゴリと設定が DB に入る。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
// fake-indexeddb ＋ @testing-library/preact。今日は 2026-12-10 に固定する
test('はじめての設定のあとホームが出る', async () => { /* 50000・2026-12-25 を入力 → 「今月あと使える額」と ¥40,000 が見える */ });
test('6・5・0 と押して食費を押すと記録される', async () => {
  // → data.txns に { amount: 650, categoryId: 食費, method: 'cash', date: '2026-12-10', source: 'manual' }
  // → 表示が ¥39,350 になり、「食費 ¥650 を記録しました」が出る
});
test('取り消すを押すと記録が消える', async () => {});
// Review Focus 5
test('0円ではカテゴリを押しても保存されない', async () => {});
test('8桁目は入力されない', async () => { /* 9999999 のあとに 9 を押しても ¥9,999,999 のまま */ });
test('使途不明のボタンは出ない', async () => {});
```

- [ ] **Step 2: 失敗を確認する。** Run: `npx vitest run tests/ui`　Expected: FAIL
- [ ] **Step 3: store・main・App・TabBar・Banner・Sheet・Onboarding・HomeScreen・Keypad と PWA の設定を実装する。** スタイルは `styles.css` 1枚にまとめる。親指で押しやすいように、ボタンの高さは 52px 以上にする。セーフエリアに対応し、ライトとダークの両方を用意する。
- [ ] **Step 4: 成功を確認する。** Run: `npm test && npm run build`　Expected: すべて PASS し、`dist/` に `manifest.webmanifest` と `sw.js` ができる
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): app shell, onboarding, quick-entry home"`

### Task 9: 今月の画面（記録の一覧・修正・収入・残高合わせ）

**Files:**
- Create: `src/ui/month/MonthScreen.tsx`、`TxnEditSheet.tsx`、`ReconcileSheet.tsx`、`IncomeSheet.tsx`
- Test: `tests/ui/month.test.tsx`

**Interfaces:**
- Consumes：store の `updateTxn`、`deleteTxn`、`addTxn`、`doReconcile`、`receiveAllowance`。domain の `spentByCategory`、`allocationsFor`、`unallocated`、`remainingThisMonth`

内容：
- 上部：今月の計画、使った額、あと使える額、未配分の残り。
- カテゴリ別：使った額。内訳があるカテゴリは「あと ○円」と細い進み具合のバーを出す。超過したら数字の色を変える。
- 記録の一覧（新しい順）：タップすると TxnEditSheet が開き、金額・カテゴリ・支払い方法・日付・メモを直したり削除したりできる。日付の下限は出発日。
- 「収入を記録」ボタン → IncomeSheet（金額・日付・メモ。source=manual）。
- 「残高を合わせる」ボタン → ReconcileSheet（現金・口座・PayPay の3つの欄と合計。確定すると Task 6 のメッセージを表示する）。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
test('記録の金額を直すと、あと使える額が変わる', async () => {});
test('削除すると一覧から消える', async () => {});
test('残高合わせで差が出ると使途不明が記録され、メッセージが出る', async () => {
  // 記録上 49,350、現金 8,150・口座 40,000 → 「記録との差 −1,200円を使途不明として記録しました」
});
// Review Focus 4
test('日付は出発日より前を選べない', async () => { /* input[type=date] の min が出発日 */ });
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → `npx vitest run tests/ui/month.test.tsx` が PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): month view, edits, income, reconciliation"`

### Task 10: 計画画面（年間配分表・予定出費・長期目標）

**Files:**
- Create: `src/ui/plan/PlanScreen.tsx`、`AllocationTable.tsx`、`MonthEditor.tsx`、`PlannedExpenses.tsx`、`GoalEditor.tsx`
- Test: `tests/ui/plan.test.tsx`

**Interfaces:**
- Consumes：store の `saveMonthPlan`、`setMonthPlans`、`savePlannedExpense`、`deletePlannedExpense`、`addTxn`、`saveGoal`。domain の `basePlanTotal`、`planTotal`、`adjustmentFor`、`overFree`、`freeAmount`、`copyMonthForward`、`copyFiscalYear`、`dueMonths`、`contributionFor`

PlanScreen は上部の切り替えで「配分｜予定出費｜目標｜振り返り」を表示する（振り返りは Task 11）。

- **AllocationTable**：年度の切り替え（＜ 2026年度 ＞）。行はカテゴリ＋「未配分」「合計」、列は4月〜3月の表で、横スクロールできる。列をタップすると MonthEditor が開く。繰り越しがある月は、合計の下に `繰越 +3,000` または `取り戻し −2,000` と表示する。`overFree > 0` の月は合計の下に `自由に使える額を ¥5,000 超えています` と表示する。前年度に計画があり、表示中の年度に計画がなければ「前年度の配分をコピー」ボタンを出す。
- **MonthEditor**（Sheet）：月の計画合計（初期値は自由に使える額。「自由に使える額 ¥35,000」を併記）、カテゴリごとの内訳の欄（空欄＝内訳なし）、未配分の表示、「保存」、「この配分を3月までコピー」。
- **PlannedExpenses**：一覧（名前、金額、次の支払い月、今月の積み立て額）。追加・編集フォーム：名前、金額、種類（繰り返し／一度きり）、繰り返しなら間隔（月）と最初の支払い日、一度きりなら支払い日。各行の「支払った」ボタンを押すと、金額を変えられる確認の Sheet が開き、plannedExpenseId 付きの支出として記録する。
- **GoalEditor**：目標の年月と目標残高。保存・削除。保存したら `evaluateGoal` の結果を、設計書 7.5 の文言のとおりに表示する：`このペースなら目標を ¥10,000 上回る見込み`／`¥10,000 足りない見込み。毎月あと ¥3,334 減らせば届きます`／見通しの範囲外なら `見通しの期間を目標の日付まで延ばして計算します`（範囲外にならないよう、forecastMonths で延ばしているので通常は出ない）。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
test('月の合計と食費の内訳を入れると未配分が出る', async () => { /* 30,000・食費 15,000 → 未配分 ¥15,000 */ });
test('この配分を3月までコピーすると以降の月も同じになる', async () => {});
test('一度きりの予定出費を登録すると今月の自由に使える額が減る', async () => {
  // 2026-12 に 2027-02-15 払いの 30,000 を登録 → 積み立て 10,000、自由に使える額 ¥30,000
});
test('支払ったを押すと予定出費の支払いとして記録され、今月あと使える額は変わらない', async () => {});
test('目標が足りないと毎月の削減額が出る', async () => {});
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → `npx vitest run tests/ui/plan.test.tsx` が PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): annual allocation, planned expenses, goal"`

### Task 11: 振り返り画面とホームの案内

**Files:**
- Create: `src/ui/plan/ReviewScreen.tsx`、`src/ui/plan/ReviewHistory.tsx`
- Modify: `src/ui/home/HomeScreen.tsx`（案内）、`src/ui/plan/PlanScreen.tsx`（振り返りタブ）
- Test: `tests/ui/review.test.tsx`

**Interfaces:**
- Consumes：`pendingReviews`、`computeReview`、`adjustmentsFromChoice`、`balanceAtEndOf`、`evaluateGoal`、`forecast`、store の `saveReview`、`receiveAllowance`

- **ホームの案内**（上から順に、該当するものだけ。どれも閉じるボタン付きで、記録はさえぎらない）：
  1. 未実施の振り返りがあるとき：`12〜1月の振り返りができます（先に残高を合わせておくと正確になります）［振り返る］`。たまっていても、案内は一番古い期の1つだけ。
  2. 仕送り月で、今日が nextDate 以降で、まだ受け取っていないとき：`仕送り ¥80,000 を受け取りましたか？［受け取った］`
  3. lastBackupAt がない、または30日以上前で、出発日から30日以上たっているとき：`前回のバックアップから30日以上たっています［バックアップ］`（設定画面へ移動する）
- **ReviewScreen**：設計書 7.4 の図のとおり。期間全体（計画、実績、差額、収入、支出、期首と期末の残高）、カテゴリ別（計画、実績、達成率。内訳なしのカテゴリは実績だけ）、使途不明、予定出費（予定額と支払額）、長期目標の見込み。diff > 0 なら「貯金に回す／次の期に繰り越す」、diff < 0 なら「そのまま受け入れる／次の期で取り戻す」を選ぶ（初期値は前者）。diff = 0 なら選択はなく、choice は `save`。メモ欄、「確定」ボタン、確定後に出る「次の期の計画を確認する」ボタン（MonthEditor で次の期の最初の月を開く）。
- **ReviewHistory**：保存済みの振り返りを新しい順に並べる。開くと、**保存した期間（period）を使って、今のデータで `computeReview` をやり直して**表示する。こうすると、過去の月の計画や記録を直した結果も反映される（設計書 7.3）。期間の区切りは保存したものを使うので、仕送りの設定を変えても過去の期は変わらない（設計書 9）。選んだ扱いとメモは保存したものを表示する。
- 繰り越しの金額は確定した時点で固定する。あとで計画を直しても、Adjustment は変えない。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
test('期が終わるとホームに振り返りの案内が出て、後回しにしても記録できる', async () => {});
test('余りを繰り越すと次の期の計画合計が増える', async () => { /* 余り 3,001 → 2月 +1,501、3月 +1,500 */ });
test('2期たまっていると、1つ確定したあと次の期の案内が出る', async () => {});
test('確定したあとで過去の月の計画を直すと、履歴の数字も変わる', async () => {});
test('仕送りを受け取ったを押すと収入が記録され、次回の日付が2ヶ月進む', async () => {});
test('バックアップの案内は30日たつまで出ない', async () => {});
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → `npx vitest run tests/ui/review.test.tsx` が PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): period review, history, home banners"`

### Task 12: 見通し画面

**Files:**
- Create: `src/ui/forecast/ForecastScreen.tsx`、`src/ui/forecast/BalanceChart.tsx`
- Test: `tests/ui/forecast.test.tsx`

**Interfaces:**
- Consumes：`forecast`、`forecastMonths`、`evaluateGoal`、store の `saveSettings`（forecastYears の保存）

内容：
- 期間の切り替え（1・2・3・4・5年。初期値は settings.forecastYears）。
- BalanceChart：外部ライブラリを使わず、インライン SVG の折れ線で描く。実績（今月まで）は実線、計画は破線。0円の線、計画期の区切りに薄い縦線、目標を点で描く。残高がマイナスになる月は、線の色を変える。幅は画面いっぱいで、縦は 200px 前後。
- 長期目標の見込み（Task 10 と同じ文言）。
- 月ごとの表：月、残高、収入、支出、予定出費の名前と金額。計画期の始まりの月には印を付ける。今月の行を強調する。
- 最初に開いたときは今月の行までスクロールする。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
test('2年を選ぶと24行出る', async () => {});
test('目標日が5年より先なら目標月まで行が出る', async () => {});
test('予定出費の月に名前と金額が出る', async () => {});
test('残高がマイナスになる月の数字は警告色になる', async () => { /* class で確認 */ });
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → `npx vitest run tests/ui/forecast.test.tsx` が PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): balance forecast chart and table"`

### Task 13: 設定画面・公開の準備・説明書

**Files:**
- Create: `src/ui/settings/SettingsScreen.tsx`、`.github/workflows/deploy.yml`、`README.md`
- Test: `tests/ui/settings.test.tsx`

**Interfaces:**
- Consumes：store の `saveSettings`、`saveCategories`、`markBackedUp`、`restore`。backup の `exportBackup`、`backupFileName`

内容：
- 出発点（残高と日付）、仕送り（金額・間隔・次の日付）、月の目安。
- カテゴリ：追加、名前の変更、上下での並べ替え、削除。使途不明は削除ボタンを出さない。記録があるカテゴリを削除しようとしたときは、`このカテゴリの記録 12件は「その他」に移ります` と表示し、確認してから移す。
- バックアップ：「書き出す」ボタン。`navigator.canShare({ files })` が使えれば共有シートを開き、使えなければ `<a download>` でダウンロードする。成功したら `markBackedUp`。前回の書き出し日時も表示する。
- 復元：ファイルを選ぶ → `今のデータはすべてバックアップの内容に置きかわります` と確認する → `restore`。失敗したら BackupError のメッセージを表示する（データは変わらない）。
- `deploy.yml`：main への push で `npm ci && npm test && npm run build` を実行し、`dist/` を GitHub Pages にデプロイする（`actions/upload-pages-artifact`、`actions/deploy-pages`）。
- `README.md`：iPhone の Safari で URL を開き、共有から「ホーム画面に追加」する手順。ホーム画面のアイコンを消すとデータも消えること。月に1回はバックアップを書き出すこと。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
test('使途不明には削除ボタンがない', async () => {});
test('記録のあるカテゴリを削除すると記録はその他に移る', async () => {});
test('書き出すと lastBackupAt が更新される', async () => {});
test('別のアプリのファイルを選ぶとエラーが出てデータは変わらない', async () => {});
```

- [ ] **Step 2〜4:** 失敗を確認 → 実装 → `npm test && npm run build` が PASS
- [ ] **Step 5: コミットする。** `git commit -m "feat(ui): settings, backup/restore; deploy workflow and README"`
- [ ] **Step 6: 公開は本人の許可を得てから行う。** GitHub のリポジトリ作成と push は、本人のアカウントで外部に公開する操作になる。ここで止めて本人に確認する。公開すると URL は誰でも開けるが、データは各端末の中にしかない。そのことも本人に伝える。
