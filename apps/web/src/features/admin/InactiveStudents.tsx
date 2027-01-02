import { INACTIVE_DAYS, isInactive } from '@az/shared';
import { useTranslation } from 'react-i18next';
import { Tag } from '../../components/ui/Tag';
import { formatDate } from '../../lib/format';

interface Row {
  id: string;
  name: string | null;
  email: string;
  schoolId: string | null;
  className: string | null;
  lastSeenAt: string | null;
  createdAt: string;
}

/** Alunos que deixaram de acessar, do mais antigo para o mais recente. */
export function InactiveStudents({
  students,
  showSchool,
}: {
  students: Row[];
  showSchool: Map<string, string> | null;
}) {
  const { t } = useTranslation();
  const list = students
    .filter((s) => isInactive(s))
    .sort((a, b) => (a.lastSeenAt ?? '').localeCompare(b.lastSeenAt ?? ''));
  if (list.length === 0)
    return <p className="text-ink-muted">{t('school.inactive.none', { days: INACTIVE_DAYS })}</p>;
  return (
    <>
      <p className="text-sm text-ink-muted">
        {t('school.inactive.hint', { days: INACTIVE_DAYS })}{' '}
        <strong className="text-ink">
          {t('school.inactive.count', { n: list.length, total: students.length })}
        </strong>
      </p>
      <ul className="m-0 flex max-h-96 list-none flex-col overflow-y-auto p-0">
        {list.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5 first:border-t-0"
          >
            <span className="font-semibold">{s.name ?? s.email}</span>
            {s.className && <Tag>{s.className}</Tag>}
            {showSchool && s.schoolId && <Tag>{showSchool.get(s.schoolId) ?? '—'}</Tag>}
            <span className="text-sm text-ink-muted sm:ml-auto">
              {s.lastSeenAt
                ? t('school.inactive.line', { date: formatDate(s.lastSeenAt) })
                : t('school.inactive.never')}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
