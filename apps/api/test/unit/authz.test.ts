import { describe, expect, it } from 'vitest';
import { accountStatus } from '../../src/middleware/auth';
import { canShutdown } from '../../src/modules/admin/admin.routes';

describe('accountStatus', () => {
  it('pede onboarding até aceitar os termos; depois fica ativo', () => {
    expect(accountStatus({ onboarded_at: null, legal_ok: false })).toBe('onboarding_required');
    expect(accountStatus({ onboarded_at: new Date(), legal_ok: true })).toBe('active');
  });
  it('pede novo aceite quando os termos mudam', () => {
    expect(accountStatus({ onboarded_at: new Date(), legal_ok: false })).toBe('consent_required');
  });
});

describe('canShutdown', () => {
  it.each([
    ['admin', 'student', true],
    ['admin', 'teacher', true],
    ['teacher', 'student', false],
    ['admin', 'admin', false],
    ['admin', 'owner', false],
    ['owner', 'student', true],
    ['owner', 'admin', true],
    ['owner', 'owner', false],
    ['student', 'student', false],
  ] as const)('%s -> %s = %s', (actor, target, expected) => {
    expect(canShutdown(actor, target)).toBe(expected);
  });
});
