import { useRef, useState } from 'preact/hooks';
import { BackupError, backupFileName, exportBackup, readBackupInfo } from '../../db/backup';
import { data, markBackedUp, restore } from '../../state/store';

const pad = (n: number) => String(n).padStart(2, '0');
function formatBackupTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

type Msg = { kind: 'status' | 'alert'; text: string } | null;

export function BackupSettings() {
  const last = data.value.settings?.lastBackupAt;
  const [exportMsg, setExportMsg] = useState<Msg>(null);
  const [restoreMsg, setRestoreMsg] = useState<Msg>(null);
  const [pending, setPending] = useState<{ text: string; exportedAt: string; txnCount: number } | null>(null);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    if (busy.current) return;
    busy.current = true;
    setExportMsg(null);
    setRestoreMsg(null);
    try {
      const now = new Date();
      const file = new File([exportBackup(data.value, now)], backupFileName(now), { type: 'application/json' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        download(file);
      }
      await markBackedUp(now);
      setExportMsg({ kind: 'status', text: '書き出しました' });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setExportMsg({ kind: 'alert', text: '書き出せませんでした' });
      }
    } finally {
      busy.current = false;
    }
  };

  const choose = async (e: Event) => {
    const el = e.currentTarget as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    setExportMsg(null);
    setRestoreMsg(null);
    try {
      const text = await file.text();
      setPending({ text, ...readBackupInfo(text) });
    } catch (err) {
      setRestoreMsg({ kind: 'alert', text: err instanceof BackupError ? err.message : '復元できませんでした' });
    }
  };

  const doRestore = async () => {
    if (pending === null || busy.current) return;
    busy.current = true;
    setRestoreMsg(null);
    try {
      await restore(pending.text);
      setPending(null);
      setRestoreMsg({ kind: 'status', text: '復元しました' });
    } catch (e) {
      setPending(null);
      setRestoreMsg({ kind: 'alert', text: e instanceof BackupError ? e.message : '復元できませんでした' });
    } finally {
      busy.current = false;
    }
  };

  const show = (m: Msg) => m && (m.kind === 'alert'
    ? <p class="error" role="alert">{m.text}</p>
    : <p class="set-status" role="status">{m.text}</p>);

  return (
    <section class="set-section">
      <h2 class="section-title">バックアップ</h2>
      <p class="muted">{last ? `前回の書き出し：${formatBackupTime(last)}` : 'まだ書き出していません'}</p>
      <button type="button" class="btn primary wide" onClick={() => void doExport()}>書き出す</button>
      {show(exportMsg)}
      <button type="button" class="btn wide" onClick={() => input.current?.click()}>バックアップから復元</button>
      <input
        ref={input} type="file" hidden data-testid="restore-input"
        accept="application/json,.json" onChange={(e) => void choose(e)}
      />
      {pending !== null && (
        <>
          <p class="notice">今のデータはすべてバックアップの内容に置きかわります</p>
          <p class="muted">
            {pending.exportedAt
              ? `${formatBackupTime(pending.exportedAt)} に書き出したバックアップです`
              : '書き出した日時が分からないバックアップです'}
            （記録 {pending.txnCount}件）
          </p>
          <div class="row">
            <button type="button" class="btn danger" onClick={() => void doRestore()}>置きかえる</button>
            <button type="button" class="btn" onClick={() => setPending(null)}>やめる</button>
          </div>
        </>
      )}
      {show(restoreMsg)}
    </section>
  );
}
