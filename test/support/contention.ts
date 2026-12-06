/**
 * Several adapters on one key, each counting up with a read followed by a conditional write
 * (`ifRevision`), round after round. A conditional write must never succeed on a revision
 * that another writer has already used, so the total after every round is exactly
 * `writers * increments`, and the revision is one more than that.
 *
 * Two writers and one round (what the older "count together" tests use) can miss a race
 * that six writers and many rounds hit about one time in nine (the Neo4j lost update).
 * `CONTENTION_WRITERS`, `CONTENTION_INCREMENTS` and `CONTENTION_ROUNDS` raise the load for
 * a one-off run.
 */
import assert from 'node:assert/strict';

import type { StorageAdapter, StoreResult } from '../../src/storage.js';

const signal: AbortSignal = new AbortController().signal;

function expectOk<T>(result: StoreResult<T>): T {
  if (!result.ok) {
    assert.fail(`expected success, got ${JSON.stringify(result)}`);
  }
  return result.value;
}

function fromEnvironment(name: string, fallback: number): number {
  const raw: string | undefined = process.env[name];
  const parsed: number = Number(raw);
  return raw !== undefined && Number.isInteger(parsed) && parsed > 0
    ? parsed
    : fallback;
}

export interface ContentionOptions {
  /**
   * Makes `count` adapters that share one storage location, and a function that removes
   * what they wrote. Called once per round, so every round starts from nothing.
   */
  readonly makeAdapters: (count: number) => Promise<{
    readonly adapters: readonly StorageAdapter[];
    readonly cleanup: () => Promise<void>;
  }>;
  readonly writers?: number;
  readonly increments?: number;
  readonly rounds?: number;
}

export async function runContention(options: ContentionOptions): Promise<void> {
  const writers: number =
    options.writers ?? fromEnvironment('CONTENTION_WRITERS', 6);
  const increments: number =
    options.increments ?? fromEnvironment('CONTENTION_INCREMENTS', 10);
  const rounds: number =
    options.rounds ?? fromEnvironment('CONTENTION_ROUNDS', 5);
  const conflicts: Record<string, number> = {};
  for (let round = 0; round < rounds; round += 1) {
    const { adapters, cleanup } = await options.makeAdapters(writers);
    try {
      const first: StorageAdapter | undefined = adapters[0];
      assert.ok(first !== undefined, 'at least one adapter');
      expectOk(await first.set('n', '0', { signal }));
      const bump = async (adapter: StorageAdapter): Promise<void> => {
        for (let done = 0; done < increments;) {
          const current = expectOk(await adapter.get('n', { signal }));
          const next: string = String(Number(current?.value ?? '0') + 1);
          const result = await adapter.set('n', next, {
            signal,
            ...(current?.revision === undefined
              ? {}
              : { ifRevision: current.revision }),
          });
          if (result.ok) {
            done += 1;
          } else {
            conflicts[result.code] = (conflicts[result.code] ?? 0) + 1;
            assert.equal(
              result.code,
              'conflict',
              `a conditional write failed with ${result.code}: ${JSON.stringify(result)}`
            );
          }
        }
      };
      await Promise.all(adapters.map(bump));
      const total = expectOk(await first.get('n', { signal }));
      assert.equal(
        total?.value,
        String(writers * increments),
        `round ${String(round)} of ${String(rounds)} lost an update (${String(writers)} writers x ${String(increments)})`
      );
    } finally {
      await cleanup();
    }
  }
}
