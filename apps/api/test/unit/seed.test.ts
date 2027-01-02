import { LEGAL_VERSIONS } from '@az/shared';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('o seed aceita as versões vigentes dos documentos', () => {
  const sql = readFileSync(new URL('../../../../supabase/seed.sql', import.meta.url), 'utf8');
  for (const [kind, version] of Object.entries(LEGAL_VERSIONS))
    expect(sql).toContain(`('${kind}', '${version}')`);
});
