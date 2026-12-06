import { describe, it, expect, vi } from 'vitest';
import { bootstrapOwner } from '../apps/api/src/bootstrap-owner.js';
import type { createDatabase } from '../apps/api/src/database.js';
function fixture(existing = false) {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    user: {
      findFirst: vi.fn(async () => (existing ? { id: 'owner' } : null)),
      upsert: vi.fn(async () => ({ id: 'owner' })),
    },
    account: { upsert: vi.fn(async () => ({})) },
    session: { deleteMany: vi.fn(async () => ({ count: 1 })) },
  };
  const transaction = vi.fn(
    async (callback: (value: typeof tx) => Promise<string>) => callback(tx),
  );
  return {
    tx,
    db: { $transaction: transaction } as unknown as ReturnType<
      typeof createDatabase
    >,
    transaction,
  };
}
const setup = {
  BOOTSTRAP_COMMAND_OWNER: '1',
  BOOTSTRAP_OWNER_EMAIL: 'owner@verification.resq.test',
  BOOTSTRAP_OWNER_PASSWORD: 'Temporary-fixture-strong-password',
};
describe('Private initial command owner setup', () => {
  it('does nothing by default or for an email alone', async () => {
    const f = fixture();
    expect(await bootstrapOwner(f.db, {})).toBe('disabled');
    expect(
      await bootstrapOwner(f.db, {
        BOOTSTRAP_OWNER_EMAIL: setup.BOOTSTRAP_OWNER_EMAIL,
      }),
    ).toBe('disabled');
    expect(f.transaction).not.toHaveBeenCalled();
  });
  it('rejects invalid credentials before accessing the database', async () => {
    const f = fixture();
    await expect(
      bootstrapOwner(f.db, { ...setup, BOOTSTRAP_OWNER_PASSWORD: 'short' }),
    ).rejects.toThrow('configuration');
    expect(f.transaction).not.toHaveBeenCalled();
  });
  it('atomically creates the initial owner with a hashed password and revokes sessions', async () => {
    const f = fixture();
    expect(await bootstrapOwner(f.db, setup)).toBe('created');
    expect(f.tx.$queryRaw).toHaveBeenCalledOnce();
    expect(f.tx.user.upsert.mock.calls[0][0].create.role).toBe('COMMAND');
    const account = f.tx.account.upsert.mock.calls[0][0].create;
    expect(account.providerId).toBe('credential');
    expect(account.password).not.toBe(setup.BOOTSTRAP_OWNER_PASSWORD);
    expect(account.password.length).toBeGreaterThan(64);
    expect(f.tx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'owner' },
    });
  });
  it('never resets an existing command owner or grants a second owner on restart', async () => {
    const f = fixture(true);
    expect(await bootstrapOwner(f.db, setup)).toBe('already-configured');
    expect(f.tx.user.upsert).not.toHaveBeenCalled();
    expect(f.tx.account.upsert).not.toHaveBeenCalled();
    expect(f.tx.session.deleteMany).not.toHaveBeenCalled();
  });
});
