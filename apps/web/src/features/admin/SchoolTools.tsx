import {
  MIN_STUDENTS_FOR_STATS,
  ROSTER_BATCH,
  SCHOOL_ROSTER_MAX,
  rosterFromTable,
  splitEmails,
  type AchievementKind,
  type RosterRow,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Download, FileSpreadsheet, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { useSubjects } from './useSubjects';
import { downloadWorkbook, MAX_SHEET_BYTES, readRoster } from '../../lib/spreadsheet';

const EMAILS_PLACEHOLDER = 'aluno1@gmail.com\naluno2@hotmail.com';
const DEMO_EMAIL = 'novo.aluno@demo.example';
const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

interface RosterResult {
  added: number;
  updated: number;
  skipped: string[];
}

async function sendRoster(schoolId: string, rows: RosterRow[]): Promise<RosterResult> {
  const total: RosterResult = { added: 0, updated: 0, skipped: [] };
  for (let i = 0; i < rows.length; i += ROSTER_BATCH) {
    const res = await api<RosterResult>(`/admin/schools/${schoolId}/roster`, {
      body: { rows: rows.slice(i, i + ROSTER_BATCH) },
    });
    total.added += res.added;
    total.updated += res.updated;
    total.skipped.push(...res.skipped);
  }
  return total;
}

/** Libera alunos por planilha ou por lista colada, e mostra quem já está liberado. */
export function RosterManager({
  schoolId,
  emails,
  demo = false,
}: {
  schoolId: string;
  emails: string[];
  /** Escola de demonstração: exemplos com endereço reservado, o único aceito nela. */
  demo?: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const fileId = useId();
  const textId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ rows: RosterRow[]; invalid: string[] } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const send = useMutation({
    mutationFn: (rows: RosterRow[]) => sendRoster(schoolId, rows),
    onSuccess: () => {
      setText('');
      setPreview(null);
    },
    // Mesmo com erro no meio, lotes anteriores já entraram: atualiza a lista.
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (email: string) =>
      api(`/admin/schools/${schoolId}/emails/${encodeURIComponent(email)}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  function show(parsed: { rows: RosterRow[]; invalid: string[] }) {
    send.reset();
    setPreview(null);
    if (parsed.rows.length === 0) return setFileError(t('school.import.empty'));
    if (parsed.rows.length > SCHOOL_ROSTER_MAX)
      return setFileError(t('school.import.tooMany', { max: num(SCHOOL_ROSTER_MAX) }));
    setFileError(null);
    setPreview(parsed);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setFileError(t('school.import.wrongType'));
    if (file.size > MAX_SHEET_BYTES) return setFileError(t('school.import.tooBig'));
    try {
      show(await readRoster(file));
    } catch {
      setPreview(null);
      setFileError(t('school.import.unreadable'));
    }
  }

  const limit = send.error instanceof ApiError && send.error.fields.includes('limit');
  const demoOnly = send.error instanceof ApiError && send.error.fields.includes('demo');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={fileId} className="font-semibold">
          {t('school.import.title')}
        </label>
        <p className="max-w-[70ch] text-sm text-ink-muted">{t('school.import.hint')}</p>
        <input
          ref={fileRef}
          id={fileId}
          type="file"
          accept=".xlsx,.csv"
          onChange={(e) => void onFile(e)}
          className="sr-only"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => fileRef.current?.click()}
            icon={<FileSpreadsheet className="size-4" aria-hidden />}
          >
            {t('school.import.choose')}
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              void downloadWorkbook(t('school.import.templateFile'), [
                {
                  name: t('admin.students'),
                  header: [t('school.sheet.email'), t('school.className')],
                  rows: [[demo ? DEMO_EMAIL : 'aluno1@gmail.com', '3A']],
                  widths: [34, 14],
                },
              ])
            }
            icon={<Download className="size-4" aria-hidden />}
          >
            {t('school.import.template')}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-semibold">
          {t('admin.addEmails')}
        </label>
        <textarea
          id={textId}
          rows={2}
          value={text}
          placeholder={demo ? DEMO_EMAIL : EMAILS_PLACEHOLDER}
          onChange={(e) => setText(e.target.value)}
          className="rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 py-2 text-base text-ink"
        />
        <Button
          variant="secondary"
          className="w-fit"
          disabled={!text.trim()}
          onClick={() => show(rosterFromTable(splitEmails(text).map((e) => [e])))}
        >
          {t('school.import.check')}
        </Button>
      </div>

      <div className="flex flex-col gap-3 empty:hidden" aria-live="polite">
        {fileError && <Alert tone="danger">{fileError}</Alert>}
        {preview && (
          <div className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line-strong p-4">
            <p className="font-semibold">
              {t('school.import.ready', {
                n: num(preview.rows.length),
                withClass: num(preview.rows.filter((r) => r.className).length),
              })}
            </p>
            <p className="text-sm break-words text-ink-muted">
              {preview.rows
                .slice(0, 5)
                .map((r) => (r.className ? `${r.email} (${r.className})` : r.email))
                .join(', ')}
              {preview.rows.length > 5 && '…'}
            </p>
            {preview.invalid.length > 0 && (
              <p className="text-sm break-words text-warning">
                {t('school.import.invalid', {
                  n: num(preview.invalid.length),
                  list: preview.invalid.slice(0, 5).join(', '),
                })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button loading={send.isPending} onClick={() => send.mutate(preview.rows)}>
                {t('school.import.confirm')}
              </Button>
              <Button variant="ghost" onClick={() => setPreview(null)}>
                {t('documents.cancel')}
              </Button>
            </div>
          </div>
        )}
        {send.data && (
          <Alert tone={send.data.skipped.length ? 'warning' : 'success'}>
            {t('school.import.done', {
              added: num(send.data.added),
              updated: num(send.data.updated),
            })}
            {send.data.skipped.length > 0 &&
              ` ${t('school.import.skipped', { list: send.data.skipped.slice(0, 10).join(', '), n: num(send.data.skipped.length) })}`}
          </Alert>
        )}
        {(send.error ?? remove.error) && (
          <Alert tone="danger">
            {limit ? (
              t('school.import.tooMany', { max: num(SCHOOL_ROSTER_MAX) })
            ) : demoOnly ? (
              t('demo.onlyExample')
            ) : (
              <ErrorMessage error={send.error ?? remove.error} />
            )}
          </Alert>
        )}
      </div>

      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          {t('admin.allowedEmails', { count: emails.length })}
        </summary>
        <ul className="m-0 mt-2 flex max-h-80 list-none flex-col gap-1 overflow-y-auto p-0 text-sm">
          {emails.map((e) => (
            <li key={e} className="flex items-center justify-between gap-2">
              <span className="break-all">{e}</span>
              <Button
                variant="ghost"
                loading={remove.isPending && remove.variables === e}
                onClick={() => remove.mutate(e)}
                aria-label={t('admin.removeEmailAria', { email: e })}
              >
                {t('admin.removeEmail')}
              </Button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

const LEVEL = {
  strong: { tone: 'success', fill: 'bg-success' },
  medium: { tone: 'warning', fill: 'bg-warning' },
  weak: { tone: 'danger', fill: 'bg-danger' },
} as const;
const levelOf = (n: number) => (n >= 8 ? 'strong' : n >= 6 ? 'medium' : 'weak');

/** Matérias da turma, da mais fraca para a mais forte. */
export function SubjectsPanel({ query }: { query: ReturnType<typeof useSubjects> }) {
  const { t } = useTranslation();
  if (query.isPending) return <Skeleton className="h-32 w-full" />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const { items, hidden } = query.data;
  return (
    <>
      <p className="max-w-[70ch] text-sm text-ink-muted">{t('school.subjects.hint')}</p>
      {items.length === 0 ? (
        <p className="text-ink-muted">
          {t('school.subjects.empty', { min: MIN_STUDENTS_FOR_STATS })}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {items.map((s) => {
            const level = levelOf(s.average);
            return (
              <li key={s.subject} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold">{s.subject}</span>
                  <Tag tone={LEVEL[level].tone}>{t(`reportCard.${level}`)}</Tag>
                  <span className="az-num ml-auto font-semibold">{num(s.average)}</span>
                </div>
                <span className="h-1.5 rounded-full bg-surface-2" aria-hidden>
                  <span
                    className={`block h-full rounded-full ${LEVEL[level].fill}`}
                    style={{ width: `${s.average * 10}%` }}
                  />
                </span>
                <span className="text-sm text-ink-muted">
                  {t('school.subjects.line', { weak: num(s.weak), n: num(s.students) })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 0 && hidden > 0 && (
        <p className="text-sm text-ink-muted">
          {t('school.subjects.hidden', { n: num(hidden), min: MIN_STUDENTS_FOR_STATS })}
        </p>
      )}
    </>
  );
}

interface Verification {
  id: string;
  kind: AchievementKind;
  title: string;
  issuer: string | null;
  result: string | null;
  hours: number | null;
  issuedOn: string | null;
  studentName: string | null;
  studentEmail: string;
  className: string | null;
}

/** Documentos que alunos pediram para conferir com o original. */
export function VerificationsPanel() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['admin', 'verifications'];
  const list = useQuery({
    queryKey: key,
    queryFn: () => api<{ items: Verification[] }>('/admin/verifications'),
  });
  const decide = useMutation({
    mutationFn: (v: { id: string; status: 'verified' | 'rejected' }) =>
      api(`/admin/verifications/${v.id}`, { method: 'PATCH', body: { status: v.status } }),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  if (list.isPending) return <Skeleton className="h-20 w-full" />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <>
      <p className="max-w-[70ch] text-sm text-ink-muted">{t('school.verify.hint')}</p>
      {decide.error && (
        <Alert tone="danger">
          <ErrorMessage error={decide.error} />
        </Alert>
      )}
      {list.data.items.length === 0 ? (
        <p className="text-ink-muted">{t('school.verify.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {list.data.items.map((v) => (
            <li
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold">{v.title}</span>
                <span className="text-sm text-ink-muted">
                  {[
                    t(`documents.kinds.${v.kind}`),
                    v.issuer,
                    v.result,
                    v.hours && t('documents.hoursValue', { n: v.hours }),
                    v.issuedOn && formatDate(`${v.issuedOn}T12:00:00Z`),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span className="text-sm">
                  {[v.studentName, v.studentEmail, v.className].filter(Boolean).join(' · ')}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: v.id, status: 'verified' })}
                  icon={<Check className="size-4" aria-hidden />}
                  aria-label={t('school.verify.approveAria', { title: v.title })}
                >
                  {t('school.verify.approve')}
                </Button>
                <Button
                  variant="ghost"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: v.id, status: 'rejected' })}
                  icon={<X className="size-4" aria-hidden />}
                  aria-label={t('school.verify.rejectAria', { title: v.title })}
                >
                  {t('school.verify.reject')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Troca a turma de um aluno; vazio remove. */
export function ClassEditor({
  userId,
  who,
  className,
}: {
  userId: string;
  who: string;
  className: string | null;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(className ?? '');
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/users/${userId}/class`, {
        method: 'PATCH',
        body: { className: value.trim() || null },
      }),
    onSuccess: async () => {
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
  });
  if (!open)
    return (
      <Button
        variant="ghost"
        onClick={() => {
          setValue(className ?? '');
          setOpen(true);
        }}
        aria-label={t('school.changeClassAria', { name: who })}
      >
        {t('school.changeClass')}
      </Button>
    );
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <TextField
        label={t('school.className')}
        value={value}
        maxLength={40}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" loading={save.isPending}>
        {t('school.saveClass')}
      </Button>
      <Button variant="ghost" onClick={() => setOpen(false)}>
        {t('documents.cancel')}
      </Button>
      {save.error && (
        <span className="text-sm text-danger">
          <ErrorMessage error={save.error} />
        </span>
      )}
    </form>
  );
}
