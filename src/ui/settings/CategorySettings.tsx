import { useRef, useState } from 'preact/hooks';
import { data, deleteCategory, saveCategories } from '../../state/store';
import { newId } from '../../domain/defaults';
import type { Category } from '../../domain/types';
import { Sheet } from '../Sheet';
import { SAVE_ERROR } from '../month/fields';

function CategorySheet({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const trimmed = name.trim();

  const run = async (fn: () => Promise<void>, failure: string) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await fn();
      onClose();
    } catch {
      setError(failure);
    } finally {
      busy.current = false;
    }
  };

  const save = () => {
    if (!trimmed) return;
    const all = data.value.categories;
    if (all.some((c) => c.id !== category?.id && c.name === trimmed)) {
      setError('同じ名前のカテゴリがあります');
      return;
    }
    void run(
      () => saveCategories([
        category
          ? { ...category, name: trimmed }
          : { id: newId(), name: trimmed, order: Math.max(-1, ...all.map((c) => c.order)) + 1 },
      ]),
      SAVE_ERROR,
    );
  };

  const count = category ? data.value.txns.filter((t) => t.categoryId === category.id).length : 0;
  const hasAllocation = category
    ? data.value.monthPlans.some((p) => category.id in p.allocations)
    : false;
  const deletable = category !== null && !category.system;

  return (
    <Sheet open title={category ? 'カテゴリを編集' : 'カテゴリを追加'} onClose={onClose}>
      <label class="field">
        <span>名前</span>
        <input
          type="text" value={name}
          onInput={(e) => { setName(e.currentTarget.value); setError(null); }}
        />
      </label>
      {confirming && (
        <>
          {count > 0 && <p class="notice">このカテゴリの記録 {count}件は「その他」に移ります</p>}
          {hasAllocation && <p class="notice">配分表のこのカテゴリの内訳は未配分に戻ります</p>}
        </>
      )}
      {error && <p class="error" role="alert">{error}</p>}
      {confirming ? (
        <div class="row">
          <button
            type="button" class="btn danger"
            onClick={() => void run(async () => { await deleteCategory(category!.id); }, '削除できませんでした')}
          >
            削除する
          </button>
          <button type="button" class="btn" onClick={() => setConfirming(false)}>やめる</button>
        </div>
      ) : (
        <div class="row">
          <button type="button" class="btn primary" disabled={!trimmed} onClick={save}>保存</button>
          {deletable && <button type="button" class="btn" onClick={() => setConfirming(true)}>削除</button>}
        </div>
      )}
    </Sheet>
  );
}

export function CategorySettings() {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const list = [...data.value.categories].sort((a, b) => a.order - b.order);

  const move = async (index: number, delta: -1 | 1) => {
    const a = list[index];
    const b = list[index + delta];
    if (!a || !b || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await saveCategories([{ ...a, order: b.order }, { ...b, order: a.order }]);
    } catch {
      setError(SAVE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section class="set-section">
      <h2 class="section-title">カテゴリ</h2>
      <ul class="cat-list">
        {list.map((c, i) => (
          <li class="set-cat" key={c.id}>
            <span class="cat-name">{c.name}</span>
            <div class="set-cat-actions">
              {i > 0 && <button type="button" class="btn" aria-label="上へ" onClick={() => void move(i, -1)}>↑</button>}
              {i < list.length - 1 && (
                <button type="button" class="btn" aria-label="下へ" onClick={() => void move(i, 1)}>↓</button>
              )}
              <button type="button" class="btn" onClick={() => setEditing(c)}>編集</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p class="error" role="alert">{error}</p>}
      <button type="button" class="btn wide" onClick={() => setEditing('new')}>カテゴリを追加</button>
      {editing && (
        <CategorySheet
          key={editing === 'new' ? 'new' : editing.id}
          category={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
