# @richardmcquiston01/storage-adapters

- Author: [Richard McQuiston](mailto:richard.mcquiston@gmail.com)
- Website: https://richardmcquiston.com/

## Table of Contents

| [Overview](#overview) | [Getting Started](#getting-started) | [Buy Me a Coffee](#buy-me-a-coffee) | [License](#license) | [Copyright](#copyright) |

## Overview

Tiny, runtime-neutral storage adapter layer for TypeScript: an async key-value contract with typed errors and revisions, composable wrappers (prefix, fallback, retry, cache, encoding), and a generic persistence helper with conflict handling. No I/O in the core.

[Back to Top](#table-of-contents)

## Getting Started

### Prerequisites

Node 18+ or Bun 1.3+. TypeScript is optional but recommended; the package
ships declarations for ESM and CommonJS.

### Installation

```bash
bun add @richardmcquiston01/storage-adapters
# or: npm install @richardmcquiston01/storage-adapters
```

### Usage

An adapter is an async key-value store with typed errors and optional
revisions for conflict detection. Results are values you check, never
thrown errors.

```ts
import {
  memoryAdapter,
  withFallback,
  withPrefix,
  type StorageAdapter,
} from '@richardmcquiston01/storage-adapters';

const adapter: StorageAdapter = withPrefix(
  withFallback(myBrowserAdapter, memoryAdapter()),
  'my-app:'
);

const signal: AbortSignal = new AbortController().signal;
const saved = await adapter.set('theme', 'dark', { signal });
if (!saved.ok) {
  console.error(saved.code, saved.error); // names the key and the cause
}
```

Wrappers: `withPrefix`, `withFallback`, `withReadCache`, `readOnly`,
`withRetry` (you pass `sleep`, so there are no timers), `withEncoding`
(compression or encryption, with your own functions) and `withLogging`
(keys and outcomes, never values). Implement `get`, `set` and optionally
`remove`, `list` and `subscribe` for localStorage, IndexedDB, REST or a database.

#### Listing keys

`list(prefix, { signal })` is an optional method that resolves the keys that start
with `prefix` (`''` for every key), sorted in plain code-unit order. Every adapter in
this package has it, and the wrappers pass it through (`withPrefix` strips its prefix
from the keys, `withFallback` merges both stores).

```ts
const keys = await adapter.list?.('draft:', { signal });
if (keys?.ok) {
  for (const key of keys.value) await adapter.remove?.(key, { signal }); // clear a namespace
}
```

It returns every matching key at once and reads no values, so it suits small stores
or narrow prefixes; a prefix is matched as plain text, never as a pattern. An adapter
that cannot list answers `invalid` and says why: the file adapter needs a
`FileSystemLike` with `listFiles` (`nodeFileSystem()` has it), SQLite needs a statement
with `all()`, the browser adapters need a storage with `length` and `key()` (the real
ones have both), IndexedDB needs `getAllKeys`, and S3 needs an object store with
`listKeys` (`awsSdkObjectStore` has it when you also pass `ListObjectsV2Command`), and Firestore needs a store with `listKeys` (both wrappers have it), and Supabase needs the `<table>_list` function from the setup SQL. The
browser adapters list only keys that hold one of their own envelopes, since the
storage is shared with the page; Redis lists every key under its `prefix`, so give it
one. Keys the adapter holds are the same as `get` would find: a corrupt document entry
is not listed.

#### Writing `list` for your own adapter

Two helpers do the sorting and filtering, so your `list` returns the same order as the
built-in adapters: `compareKeys(left, right)` is the order (plain code-unit order), and
`keysWithPrefix(keys, prefix)` returns the keys that start with `prefix`, sorted with it.

```ts
import {
  keysWithPrefix,
  type StorageAdapter,
} from '@richardmcquiston01/storage-adapters';

const list: StorageAdapter['list'] = async (prefix) => ({
  ok: true,
  value: keysWithPrefix(myStore.keys(), prefix),
});
```

#### Browser storage

The core does no I/O. `localStorageAdapter` lives in the optional `/browser`
entry point, so importing the main entry never touches a browser global.

```ts
import { withFallback, memoryAdapter } from '@richardmcquiston01/storage-adapters';
import { localStorageAdapter } from '@richardmcquiston01/storage-adapters/browser';

const adapter: StorageAdapter = withFallback(localStorageAdapter(), memoryAdapter());
```

Each value is stored with a counter revision, so `set` with `ifRevision`
returns `conflict` when another tab wrote first, and `subscribe` reports
changes made in other tabs. The check is exact within one tab but not atomic
between tabs, because Web Storage has no compare-and-set: after writing, the
adapter reads the key back and reports `conflict` if another tab's write landed
after its own, which narrows the gap but cannot close it. Use `indexedDbAdapter`
when writers in several tabs must never overwrite each other. A full store is
`quota`, blocked storage is `forbidden`, and nothing throws. Pass `storage` or `events` to use something
other than the global `localStorage` and `window`.

For data that should last only as long as the tab, such as a half-finished form,
use `sessionStorageAdapter` from the same entry point. It stores the same
revisioned envelope, takes the same options, and reports the same errors, naming
`sessionStorage` instead of `localStorage`.

```ts
import { sessionStorageAdapter } from '@richardmcquiston01/storage-adapters/browser';

const draft: StorageAdapter = sessionStorageAdapter();
```

Each tab has its own `sessionStorage`, so `subscribe` only hears about writes
from other documents in the same tab, such as same-origin iframes. Both adapters
ignore a change made to the other kind of storage under the same key.

#### IndexedDB storage

For values too large or too many for `localStorage`, use `indexedDbAdapter` from
the optional `/indexeddb` entry point.

```ts
import { createPersistence } from '@richardmcquiston01/storage-adapters';
import { indexedDbAdapter } from '@richardmcquiston01/storage-adapters/indexeddb';

const adapter: StorageAdapter = indexedDbAdapter({ databaseName: 'my-app' });
```

It uses the same counter revisions as `localStorageAdapter`, and the revision
check and the write run in one transaction, so two tabs racing with the same
`ifRevision` cannot both win: one gets `conflict`. `subscribe` reports changes
made by other tabs through a `BroadcastChannel`, and does nothing where there is
none. A full disk is `quota`, blocked storage is `forbidden`, and nothing
throws. Pass `factory`, `storeName` or `channel` to use something other than
the global `indexedDB` and `BroadcastChannel`.

#### SQLite storage

For servers, scripts and desktop apps, use `sqliteAdapter` from the optional
`/sqlite` entry point. It imports no driver: you open the database and pass it
in, so it works with `node:sqlite` (Node 22.5 and later), Bun's `bun:sqlite`, or
any driver with the same `exec` and `prepare` methods.

```ts
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from '@richardmcquiston01/storage-adapters/sqlite';

const adapter: StorageAdapter = sqliteAdapter({
  database: new DatabaseSync('app.db'),
});
```

The table `storage_entry` is created on first use, with a UUID id, the key, the
value, a counter revision, and `created_at` and `updated_at` timestamps. The
revision check and the write are one SQL statement, so two connections racing
with the same `ifRevision` cannot both win: one gets `conflict`. A full disk is
`quota`, a read-only database is `forbidden`, a damaged file is `corrupt`, and
nothing throws. `subscribe` reports changes made through the same adapter, like
`memoryAdapter`; SQLite cannot announce writes made by other processes.

#### PostgreSQL storage

For servers that already run PostgreSQL, use `postgresAdapter` from the optional
`/postgres` entry point. It imports no driver: you connect and pass the client in.
Anything with a `query(sql, parameters)` that resolves `{ rows }` works, which
covers `pg` (a `Pool` or a `Client`) and PGlite.

```ts
import { Pool } from 'pg';
import { postgresAdapter } from '@richardmcquiston01/storage-adapters/postgres';

const adapter: StorageAdapter = postgresAdapter({
  client: new Pool({ connectionString: process.env.DATABASE_URL }),
});
```

The table `storage_entry` (or the one you name with `table`) is created on first
use, with a native `uuid` id, the key, the value, a counter revision, and
`created_at` and `updated_at` timestamps. It needs PostgreSQL 13 or later. The
revision check and the write are one `INSERT ... ON CONFLICT ... WHERE ...
RETURNING` statement, so two connections racing with the same `ifRevision` cannot
both win: one gets `conflict`. A key with nothing stored is created. A full disk is
`quota`, a missing privilege is `forbidden`, a value PostgreSQL cannot store (such as
a NUL character) is `invalid`, and nothing throws. `subscribe` reports changes made
through the same adapter. To hear writes from other processes too, give it a second,
dedicated connection (`LISTEN` belongs to one connection, so not a pool):

```ts
import { Client, Pool } from 'pg';

const listener = new Client({ connectionString: process.env.DATABASE_URL });
await listener.connect();

const adapter: StorageAdapter = postgresAdapter({
  client: new Pool({ connectionString: process.env.DATABASE_URL }),
  listener,
  onListenError: (message) => console.error(message),
});
```

The first `subscribe` then creates a function `<table>_notify` and a trigger on the
table (the role needs permission to create them) that sends a `NOTIFY` on the channel
`<table>_change` after every insert, update and delete, from any writer, plain SQL
included, and runs `LISTEN` on the dedicated connection. A notification carries only
the key; the adapter reads the key again and reports the change once, so your own
writes are not reported twice, and what is stored when you subscribe is not a change.
A key over 7,000 bytes cannot be sent in a notification, so the adapter then looks at
every subscribed key. The channel name is at most 63 bytes, which limits the table
name. When the last subscriber leaves, the adapter runs `UNLISTEN`. It never closes or
reconnects the connection: if listening cannot start or stops, `onListenError` says
so, and subscribers hear only changes made through this adapter. `NOTIFY` is
delivered on commit and may be missed during a reconnect, so treat a notification as
a prompt to re-read, not as a log. MySQL has no equivalent.

CockroachDB speaks the PostgreSQL protocol and works with `postgresAdapter` as it is
(tested in CI). It has no `LISTEN`/`NOTIFY`, so leave out the `listener` option there:
subscribers hear only changes made through the same adapter.

#### MySQL storage

For servers that run MySQL or MariaDB, use `mysqlAdapter` from the optional `/mysql`
entry point. It imports no driver: you connect and pass the client in. Anything
whose `query(sql, parameters)` resolves `[result, ...]` works, which is how
`mysql2/promise` (a `Pool` or a `Connection`) behaves. Connect with the `utf8mb4`
character set so emoji and other four-byte characters are kept.

```ts
import { createPool } from 'mysql2/promise';
import { mysqlAdapter } from '@richardmcquiston01/storage-adapters/mysql';

const adapter: StorageAdapter = mysqlAdapter({
  client: createPool({ uri: process.env.DATABASE_URL, charset: 'utf8mb4' }),
});
```

MariaDB and Percona Server use the MySQL protocol and work with `mysqlAdapter` as it
is, including `pollIntervalMs`; all three are tested in CI.

The table is the same as for PostgreSQL, with the id kept as `CHAR(36)`. MySQL has
no `RETURNING`, so each write sets `revision = LAST_INSERT_ID(revision + 1)` and
reads the new revision back from that statement's own result. A conditional write
is an `UPDATE ... WHERE revision = ?`; when it matches nothing, a plain `INSERT`
either creates the key or fails with "duplicate entry", which is reported as
`conflict`. Every step is a single statement, so it is safe on a pool. Keys are
compared exactly (case and trailing spaces count) and can be up to 1024 bytes of
UTF-8; a longer key is `invalid`. `subscribe` reports changes made through the same
adapter. MySQL has nothing like PostgreSQL's `LISTEN`, so to hear writes from other
processes you ask for polling:

```ts
const adapter: StorageAdapter = mysqlAdapter({
  client: pool,
  pollIntervalMs: 1000, // at least 50; off unless you give it
  onPollError: (message) => console.error(message),
});
```

While at least one key is subscribed, the adapter runs one query every
`pollIntervalMs` for all the subscribed keys (100 at a time) and reports each key whose
value or revision is different from what its subscribers were last told, once. With
nothing subscribed it runs no query and keeps no timer, and the timer does not keep a
program running. What is stored when you subscribe is not a change, and your own
writes are reported at once and not again. A poll that began before one of your own
writes is not believed for that key. A change is seen within one interval, and
several changes between two polls arrive as one, the last; a key removed and made
again between polls is still noticed, because the value is compared as well as the
revision. A failing poll calls `onPollError` once for each run of failures, with a
message that names the table, and polling carries on. The cost is a read of the
subscribed rows each interval, so use a longer interval or fewer keys when the values
are large.

#### Redis storage

For servers that already run Redis (or Valkey, KeyDB, Dragonfly), use `redisAdapter`
from the optional `/redis` entry point. It imports no client: you connect and pass it
in. A small wrapper turns `ioredis` or node-redis (the `redis` package) into the one
thing the adapter needs, a way to send a command.

```ts
import { Redis } from 'ioredis';
import {
  redisAdapter,
  redisCommandsFromIoredis,
  redisSubscriberFromIoredis,
} from '@richardmcquiston01/storage-adapters/redis';

const adapter: StorageAdapter = redisAdapter({
  client: redisCommandsFromIoredis(new Redis(process.env.REDIS_URL)),
  prefix: 'app:', // default "storage:"
  ttlSeconds: 3600, // optional: expire keys an hour after each write
  // Optional: a second connection, to hear about other processes' writes.
  subscriber: redisSubscriberFromIoredis(new Redis(process.env.REDIS_URL)),
});
```

With node-redis use `redisCommandsFromNodeRedis(client)` and
`redisSubscriberFromNodeRedis(client.duplicate())` (connected). Anything with
`command(args: string[])` resolving the reply works too.

Each key is one hash, `prefix` plus the key, holding `r` (the revision, a counter
from 1) and `v` (the value). A short Lua script checks the revision, writes, sets the
expiry and announces the change in one step, so two processes racing with the same
`ifRevision` cannot both win: one gets `conflict`. A key with nothing stored is
created. An expired key reads as missing and its revision starts again at 1. Running
out of memory is `quota`, a refused login or command is `forbidden`, a key that holds
something other than a stored entry is `corrupt`, an unreachable server is
`unavailable`, and nothing throws.

`subscribe` reports changes made through the same adapter. Given a `subscriber`
connection (Redis does not let a subscribed connection run other commands, so it must
be separate) it also reports changes other processes make with the same `prefix`,
using Pub/Sub, which needs no server settings. The channel carries only the key,
never the value: on a notice the adapter reads the hash and reports what Redis holds,
so someone who can `PUBLISH` on the channel cannot forge a value, and someone who can
`SUBSCRIBE` to it learns no values. Notices for the same key close together report
the latest state. If the subscriber cannot start, writes still work, the failure goes
to `onSubscriberError`, and the adapter tries again every `subscriberRetryMs`
(default 5000, `0` for never) while anyone is subscribed.

#### NATS KV storage

For servers that run NATS with JetStream, use `natsKvAdapter` from the optional
`/nats` entry point. It imports no client: you connect with the `@nats-io` packages,
open (or create) a key-value bucket, and pass the bucket in.

```ts
import { connect } from '@nats-io/transport-node';
import { Kvm } from '@nats-io/kv';
import { natsKvAdapter } from '@richardmcquiston01/storage-adapters/nats';

const connection = await connect({ servers: 'nats://127.0.0.1:4222' });
const bucket = await new Kvm(connection).create('settings');
const adapter: StorageAdapter = natsKvAdapter({ kv: bucket });
```

Revisions are the bucket's stream sequence numbers: they only grow, but they are
shared by every key in the bucket, not counted per key. `set` with `ifRevision` uses
the server's own check (`update`), so it reports `conflict` when another connection
or process wrote first, and a key with nothing stored is created. `remove` purges
the key, so no older value is left in the bucket's history.

NATS keys may hold only letters, digits and a few symbols, so the adapter escapes
every other byte of a key (`a.b` is stored as `a=2Eb`). Prefixes survive the
escaping. `list(prefix)` reads every key in the bucket and filters, because NATS
cannot match part of a name; keys written by something else with names the adapter
would not have made are skipped. `subscribe` opens a watch on the key, so it hears
writes from any process, and writes made through the same adapter are reported once.
If a watch fails or ends, the failure goes to `onWatchError` and the adapter watches
again every `watchRetryMs` (default 5000, `0` for never) while anyone is subscribed,
reporting what changed in the meantime. A value larger than the server's maximum
payload (1 MB by default) is `invalid`.

#### CouchDB storage

For Apache CouchDB (and servers with its HTTP API, such as Cloudant), use
`couchDbAdapter` from the optional `/couchdb` entry point. It imports nothing: you
pass in the `fetch` to use, as with the REST adapter. The database must already
exist.

```ts
import { couchDbAdapter } from '@richardmcquiston01/storage-adapters/couchdb';

const adapter: StorageAdapter = couchDbAdapter({
  url: 'http://127.0.0.1:5984',
  database: 'settings',
  fetch: (url, init) => fetch(url, init),
  headers: { Authorization: `Basic ${btoa('admin:secret')}` },
});
```

Each entry is one document, `{ "_id": "storage:<key>", "value": "..." }`, and its
revision is the document's `_rev` (`3-9f8a...`). `prefix` (default `storage:`) is
put in front of the id so several adapters, or other documents, can share a
database; document ids cannot start with `_`, so with `prefix: ''` a key that does
is `invalid`. `set` with `ifRevision` sends that `_rev`, so CouchDB answers 409 when
it is stale, which is reported as `conflict`; a key with nothing stored is created.
A `set` without `ifRevision` reads the current revision first and tries again if the
document moves. `remove` deletes the document, leaving CouchDB's usual deletion
marker. `list(prefix)` reads a range of `_all_docs`, a page at a time.

`subscribe` follows the database's `_changes` feed, filtered to the subscribed
keys, so it hears writes made by any process. The feed is read with long polling,
which needs only `fetch`: one request stays open while anyone is subscribed, and
`changesTimeoutMs` (default 25000) is how long the server may hold it. If a request
fails the message goes to `onChangesError` and the adapter asks again every
`changesRetryMs` (default 5000, `0` for never), continuing from where it left off.
Documents that changed before a key was subscribed are not reported.

#### Memcached storage

For cache-style storage on Memcached, use `memcachedAdapter` from the optional
`/memcached` entry point. It imports no client: you connect with `memcache-client`,
wrap it, and pass it in.

```ts
import { MemcacheClient } from 'memcache-client';
import {
  memcachedAdapter,
  memcachedFromMemcacheClient,
} from '@richardmcquiston01/storage-adapters/memcached';

const adapter: StorageAdapter = memcachedAdapter({
  client: memcachedFromMemcacheClient(
    new MemcacheClient({ server: '127.0.0.1:11211' })
  ),
  ttlSeconds: 3600, // optional
});
```

Memcached's own CAS token says only "unchanged since I read it", and a write does not
hand back the new one. So each value is stored with a counter revision (`{"r": 3,
"v": "..."}`), as in the Redis adapter, and a write reads the key, checks `ifRevision`
against the counter, then stores with `add` (new key) or `cas` (existing key). Two
processes cannot both win: the loser reads again and gets `conflict`. A key with
nothing stored is created. A write without `ifRevision` replaces whatever is stored,
trying again (up to 12 times, with a short random wait) if another writer gets in
between; under sustained heavy contention on one key it can still report `conflict`.
Keys are escaped (every byte other than letters, digits, `_`, `.` and `-` becomes
`=XX`) and put behind a `prefix` (default `storage:`); the result must be at most 250
characters, or the key is `invalid`. Values can be as large as the server's item size limit (1 MB by
default); a larger one is `invalid`. `ttlSeconds` (at most 2592000) sets an expiry on
every write.

Memcached is a cache, so a key can disappear at any time: when it expires or is
evicted, its counter starts again at 1, and a stale `ifRevision` then creates the key
rather than conflicting. Memcached cannot list keys, so this adapter has no `list`,
and it cannot announce changes, so `subscribe` reports only writes made through the
same adapter. Anything with `gets`, `add`, `cas` and `delete` can be passed in as
the `client`; `memcachedFromMemcacheClient` is the wrapper for `memcache-client`.

#### ArangoDB storage

For ArangoDB, use `arangoDbAdapter` from the optional `/arangodb` entry point. It
imports nothing: you pass in the `fetch` to use, as with the REST and CouchDB adapters.

```ts
import { arangoDbAdapter } from '@richardmcquiston01/storage-adapters/arangodb';

const adapter: StorageAdapter = arangoDbAdapter({
  url: 'http://127.0.0.1:8529',
  database: 'app', // default: _system
  collection: 'storage_entry', // default
  fetch: (url, init) => fetch(url, init),
  headers: { Authorization: `Basic ${btoa('root:secret')}` },
});
```

Each entry is one document, `{ "_key": "<escaped key>", "value": "..." }`, in one
collection, and its revision is the document's `_rev`. ArangoDB keys allow only some
characters and at most 254 bytes, so every byte of a key other than letters, digits,
`-` and `_` is escaped as `=XX` (`a.b` is stored as `a=2Eb`); the escaped key must be
at most 254 characters. The collection is created before first use if it is not there;
pass `createCollection: false` for an account that may not create collections.

A write without `ifRevision` is one request that creates or replaces the document.
`set` with `ifRevision` sends the revision in `If-Match`, so ArangoDB answers 412 when
it is stale, which is reported as `conflict`; a key with nothing stored is created.
`remove` deletes the document. `list(prefix)` runs an AQL query for the keys that start
with the (escaped) prefix and follows the cursor through every batch; it skips documents
the adapter would not have written.

ArangoDB cannot announce changes to a plain HTTP client, so `subscribe` hears only
writes made through the same adapter unless you ask for polling:

```ts
const adapter: StorageAdapter = arangoDbAdapter({
  url,
  fetch,
  pollIntervalMs: 1000, // at least 50; off unless you give it
  onPollError: (message) => console.error(message),
});
```

While any key is subscribed, one AQL query every interval reads the subscribed keys
(100 at a time) and each key whose value or revision changed is reported once. A key
that changes twice between polls is reported once, with the latest state, and each
interval costs one read of the subscribed documents. With nothing subscribed there is
no query and no timer.

#### Cassandra storage

For Apache Cassandra, use `cassandraAdapter` from the optional `/cassandra` entry
point. It imports no driver: you connect with `cassandra-driver` and pass in the
`Client`.

```ts
import { Client } from 'cassandra-driver';
import { cassandraAdapter } from '@richardmcquiston01/storage-adapters/cassandra';

const client: Client = new Client({
  contactPoints: ['127.0.0.1'],
  localDataCenter: 'datacenter1',
  keyspace: 'app',
});
const adapter: StorageAdapter = cassandraAdapter({
  client,
  table: 'storage_entry', // default; may be keyspace.table
});
```

Each entry is one row in a table with `entry_key text PRIMARY KEY`, `entry_value`,
`revision bigint`, `created_at` and `updated_at`. The table is created before first
use (`createTable: false` for an account that may not create tables); the keyspace
must already exist. The revision is a counter held in the row.

Writes are lightweight transactions (`IF NOT EXISTS`, `IF revision = ?`,
`DELETE ... IF EXISTS`), so `ifRevision` is checked atomically, and reads use SERIAL
consistency (`readConsistency: 'localSerial'` for LOCAL_SERIAL) so they see the
latest committed write. A write without `ifRevision` retries with the revision each
refusal reports. Lightweight transactions cost several round trips per write, so this
suits configuration and state rather than heavy write traffic. If a write times out
the outcome is unknown, and the error message says so.

`list(prefix)` scans the whole table (Cassandra cannot filter by key prefix) and pages
through it, so keep the table small. Cassandra has no change feed, so `subscribe`
hears only writes made through the same adapter unless you ask for polling
(`pollIntervalMs`, at least 50, with `onPollError`), which reads the subscribed keys
once per interval; with nothing subscribed there is no query and no timer.

#### Neo4j storage

For Neo4j, use `neo4jAdapter` from the optional `/neo4j` entry point. It imports no
driver: you connect with `neo4j-driver` and pass the `Driver` in.

```ts
import neo4j, { type Driver } from 'neo4j-driver';
import { neo4jAdapter } from '@richardmcquiston01/storage-adapters/neo4j';

const driver: Driver = neo4j.driver(
  'neo4j://localhost:7687',
  neo4j.auth.basic('neo4j', 'secret')
);
const adapter: StorageAdapter = neo4jAdapter({
  driver,
  label: 'StorageEntry', // default
  sessionConfig: { database: 'app' }, // optional: database, bookmarkManager, ...
});
```

Each entry is one node, `(:StorageEntry {key, value, revision, created_at,
updated_at})`, and the revision is a counter held on the node. A uniqueness constraint
on `key` is created before first use (`createConstraint: false` for an account that may
not change the schema; create it yourself with `CREATE CONSTRAINT FOR (n:StorageEntry)
REQUIRE n.key IS UNIQUE`). Keys can be up to 8000 bytes, which is what Neo4j allows in an
index.

Each write is one Cypher statement that takes the node's lock before it reads the
revision, so `ifRevision` is checked atomically across processes: two writers holding the
same revision cannot both win, and the loser is told the revision that beat it. A write
without `ifRevision` replaces whatever is stored in one statement. A lock conflict (a
deadlock, say) is retried; a write that lost its connection reports that it may or may not
have been applied. A read of a key (`get`, and the reads behind change polling for
`subscribe`) takes the node's lock too and runs in a write session, so it never returns half of a write
that is being applied: Neo4j does not lock a node for reading, and without this a read
could pair one version's value with the next version's revision. `list` still runs in a
read session. In a cluster, give `sessionConfig` a `bookmarkManager` so a read sees your
own earlier write.

`list(prefix)` runs one query for the keys that start with the prefix and holds them all
in memory. Neo4j cannot announce changes to a client, so `subscribe` hears only writes
made through the same adapter unless you ask for polling (`pollIntervalMs`, at least 50,
with `onPollError`), which reads the subscribed keys once per interval; with nothing
subscribed there is no query and no timer.

#### ClickHouse storage

For ClickHouse, use `clickHouseAdapter` from the optional `/clickhouse` entry point. It
imports nothing: you pass in the `fetch` to use, as with the REST, CouchDB and InfluxDB
adapters, and it talks to ClickHouse's HTTP interface (port 8123).

```ts
import { clickHouseAdapter } from '@richardmcquiston01/storage-adapters/clickhouse';

const adapter: StorageAdapter = clickHouseAdapter({
  url: 'http://127.0.0.1:8123',
  database: 'app', // must already exist; default "default"
  table: 'storage_entry', // default; created on first use unless createTable is false
  fetch: (url, init) => fetch(url, init),
  headers: {
    'X-ClickHouse-User': 'app',
    'X-ClickHouse-Key': process.env.CLICKHOUSE_PASSWORD ?? '',
  },
});
```

**ClickHouse is an analytical database, and this adapter is best-effort.** It has no
transactions and no way to check a revision atomically. Each write appends a row to a
`ReplacingMergeTree` table and a read takes the row with the highest revision. That has
consequences:

- `set` with `ifRevision` is one statement that inserts only if the key's newest revision
  is the expected one, followed by a read to see whether its row won. That narrows the
  race to the instant ClickHouse reads the key; two processes writing the same key at the
  same moment can both be told they succeeded, and the lower revision is lost (last write
  wins). Writers that share one adapter object take turns, so for them the check holds.
  If you need the guarantee across processes, use a store with a compare-and-set, such
  as PostgreSQL, Redis, Cassandra or Neo4j.
- Revisions are unique and increase for a key, but they are not consecutive.
- Rows are appended, so old versions stay until ClickHouse merges them, and a removed key
  keeps one small row marked deleted. Neither shows in what you read. Writes are not
  cheap (ClickHouse prefers few large inserts), so use this adapter for settings and
  state that change occasionally, not for hot keys.
- On a replicated cluster, a read can miss a write that went to another replica. Pass
  `settings: { insert_quorum: 'auto', select_sequential_consistency: 1 }` (or whatever
  your cluster needs) to make writes visible to the next read.
- Keys can be up to 1024 bytes and values up to about 4 MB of UTF-8 text; a larger one is
  `invalid`, and nothing is sent. Values travel in the statement, so the adapter raises
  `max_query_size` for each request; a server profile that forbids changing it refuses
  large values.

The table is `entry_key String, entry_value String, revision UInt64, writer String,
deleted UInt8, updated_at DateTime64(3)` with `ReplacingMergeTree(revision)` ordered by
`entry_key`. With `createTable: false` the adapter assumes it exists. `list(prefix)`
reads the keys that start with the prefix and sorts them. `subscribe` hears only writes
made through the same adapter unless you ask for polling (`pollIntervalMs`, at least 50,
with `onPollError`), which reads the subscribed keys once per interval; with nothing
subscribed there is no query and no timer.

#### Google Cloud Storage

For Google Cloud Storage, use `gcsAdapter` from the optional `/gcs` entry point. It imports no
SDK: `gcsObjectStore` wraps a bucket from `@google-cloud/storage` (or anything shaped like
one). Each key is an object, and its **generation** is the revision.

```ts
import { Storage } from '@google-cloud/storage';
import { gcsAdapter, gcsObjectStore } from '@richardmcquiston01/storage-adapters/gcs';

const adapter: StorageAdapter = gcsAdapter({
  store: gcsObjectStore({ bucket: new Storage().bucket('my-bucket') }),
  prefix: 'settings/', // optional; put in front of every key
});
```

Create the bucket first, and give the account the client signs in as permission to create,
read, delete and list objects in it (the **Storage Object Admin** role). The client finds its
credentials the usual way (`GOOGLE_APPLICATION_CREDENTIALS`, or the machine's own identity).

**Unlike most stores here, GCS can check a revision atomically.** Every write can say "only if
the object's generation is N", and `set` with `ifRevision` sends exactly that
(`ifGenerationMatch`), so two writers holding the same revision cannot both win, across
processes and machines: one gets `conflict`. A key with nothing stored is created with
`ifGenerationMatch: 0`, so two writers creating it at once cannot both win either. A write
without `ifRevision` replaces whatever is stored. Things to know:

- The revision is the generation: a whole number as text, different after every write, even of
  the same value. A value written again gets a new revision.
- `get` takes two requests (the object's generation, then that exact generation's content), so
  the text and the revision always belong together; if the object is replaced in between, the
  read starts again. `set` takes one, and `remove` one.
- **GCS allows about one write a second to a single object name**, and answers faster ones with
  HTTP 429. The adapter reports that as `unavailable` and says why. Spread hot keys out, or
  use a store built for it.
- A key is an object name: up to 1,024 bytes of UTF-8, not empty, with no line break, not `.` or
  `..`, and not starting with `.well-known/acme-challenge/`. A value is text, up to about 32 MB
  (it travels in one request and sits in memory). A larger one is `invalid`, and nothing is
  sent. `list` reads every object name under the prefix.
- `subscribe` reports changes made through the same adapter; it does not hear other processes.
- Generations are turned into numbers by the client when it reads, which is exact until the
  year 2255.
- The adapter has been tested against in-memory stand-ins, and against the `fake-gcs-server`
  emulator through the real client in CI. It has **not** been run against a real bucket: that
  test is `test/gcs-live.test.ts`, skipped unless you set `TEST_GCS_BUCKET` (see the file).

#### Google Drive storage

To keep entries as files in a Google Drive folder, use `googleDriveAdapter` from the optional
`/google-drive` entry point. It imports nothing: you pass in a Google Drive client (the one
from `@googleapis/drive`, or `googleapis`, fits as it is). Each key is a plain-text file named
after the key, holding the value, so people can open the files in Drive, read them, and change
a value by hand.

```ts
import { auth, drive } from '@googleapis/drive';
import { googleDriveAdapter } from '@richardmcquiston01/storage-adapters/google-drive';

const adapter: StorageAdapter = googleDriveAdapter({
  client: drive({
    version: 'v3',
    auth: new auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/drive'],
    }),
  }),
  folderId: process.env.SETTINGS_FOLDER_ID ?? '', // the part of the folder URL after /folders/
  // sharedDrive: true,                           // when the folder is in a shared drive
});
```

Set up once: turn on the **Google Drive API** in a Google Cloud project, create the credentials
(see the next paragraph), make a folder for the adapter's files, and **share it** with the
account the client signs in as (an Editor). Use a folder of its own, because the adapter lists
every file in it.

**Which credentials.** Files are owned by the account that creates them, and a **service
account has no Drive storage of its own**, so a service account can only use a folder in a
**shared drive** (a Google Workspace feature): pass `sharedDrive: true`. On a personal Google
account, sign in as a user instead (OAuth with a refresh token, for example an
`authorized_user` credentials file). The adapter reports a missing quota as `quota` and says
this.

**This adapter is best-effort**, and Drive is a file store, not a database:

- Drive has no conditional write. `set` reads the file's revision, compares it with
  `ifRevision`, then writes the file; two writers that update the same key within the moment
  between those two requests can both be told they succeeded, and the later write wins.
  Creating a key is safer: Drive lets two files share a name, so after creating one the
  adapter lists the folder, and if an older file for that key exists it deletes its own and
  returns `conflict`. Drive's listings can lag behind recent changes, so a very close race can
  slip through. Writers that share one adapter object take turns, so for them the check
  holds. If you need the guarantee across processes, use a store with a compare-and-set, such
  as PostgreSQL, Redis, Cassandra or Neo4j.
- The revision is a counter kept in the file's private properties (`appProperties`). A value
  you change by hand in Drive does not change it, so `ifRevision` does not notice that. A file
  with no whole-number revision makes that key `corrupt` until you delete it.
- Requests: `get` takes two (the file's properties, then its content), `set` two or three,
  `remove` one or two. The adapter remembers each key's file, so repeat requests do not search
  by name. `list` pages through the folder and reads only names, and may lag a few seconds
  behind recent writes.
- `remove` deletes the file permanently. A key written again starts at revision 1. Two files
  with the same name (made by hand, or by a close race) are treated as one key, and the oldest
  wins.
- A key can be up to 255 characters, with no leading or trailing space, because it is a file
  name. A value can be up to about 5 MB of UTF-8 text. A larger one is `invalid`, and nothing
  is sent.
- `subscribe` reports this adapter's own writes. Pass `pollIntervalMs` (at least 50, but use
  several seconds) to also hear changes made by others; each look lists the folder and reads
  the content of any key whose revision changed.
- `sharedDrive: true` is not yet tested against a real shared drive.
- The adapter has been tested against a stand-in for the Drive API only. A test that runs it
  against a real Drive folder is in `test/google-drive-live.test.ts`; it is skipped unless you
  set `TEST_GOOGLE_DRIVE_FOLDER_ID` (see the file for how to run it).

#### Google Sheets storage

For small settings that people want to read and edit by hand, use `googleSheetsAdapter` from
the optional `/google-sheets` entry point. It imports nothing: you pass in a Google Sheets
client (the one from `@googleapis/sheets`, or `googleapis`, fits as it is). It keeps one row
per key in a tab of a spreadsheet.

```ts
import { auth, sheets } from '@googleapis/sheets';
import { googleSheetsAdapter } from '@richardmcquiston01/storage-adapters/google-sheets';

const adapter: StorageAdapter = googleSheetsAdapter({
  client: sheets({
    version: 'v4',
    // Reads the key file named by GOOGLE_APPLICATION_CREDENTIALS.
    auth: new auth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    }),
  }),
  spreadsheetId: process.env.SETTINGS_SHEET_ID ?? '', // the part of the URL between /d/ and /edit
  sheetName: 'storage_entry', // default; the tab must already exist
});
```

Set up the spreadsheet once: turn on the **Google Sheets API** in a Google Cloud project,
create a **service account** with a JSON key, create the tab, and **share the spreadsheet**
with the service account's email address (it ends in `.iam.gserviceaccount.com`) as an
**Editor**.

Row 1 holds the column names, which the adapter writes the first time it stores something
(it never changes a first row that already has something in it). After that, each key is a
row: `key`, `value`, `revision`, `updated_at` and `deleted`. Values are sent as `RAW`, so
text that starts with `=` is stored as text and never runs as a formula. You can read the
rows, and change a `value` by hand, like any spreadsheet. **This adapter is best-effort**,
and Sheets is a shared notebook, not a database:

- Sheets has no conditional write. `set` reads the tab, compares the key's revision with
  `ifRevision`, then writes the row; two writers that update the same key within the
  moment between those two requests can both be told they succeeded, and the later write
  wins. Creating a key is safer: the row is appended and read back, and if another writer
  appended the same key at the same moment, the first row wins and the other gets
  `conflict`. Writers that share one adapter object take turns, so for them the check
  holds. If you need the guarantee across processes, use a store with a compare-and-set,
  such as PostgreSQL, Redis, Cassandra or Neo4j.
- A value you change by hand without changing `revision` is not noticed by `ifRevision`.
  A row you add by hand with no revision starts at `0`; a revision that is not a whole
  number makes that key `corrupt` until you fix it. If two rows have the same key, the
  first one is used.
- Sheets allows only about 60 requests a minute per user. Every operation reads the whole
  tab: `get` and `list` cost one request, `set` two or three, `remove` two. Keep the store
  to a few hundred small keys, and expect `unavailable` (the error explains the quota) if
  you call it in a tight loop. A spreadsheet holds at most 10 million cells.
- `remove` marks the row deleted (`deleted` is `true`) instead of deleting it, so a row
  never moves under another writer, and setting the key again reuses its row. Delete the
  marked rows by hand now and then, when nothing is writing. Do not insert, delete or move
  rows while an application is writing.
- A key can be up to 1,000 characters and a value up to 50,000, which is what a cell
  holds; a longer one is `invalid`, and nothing is sent. An empty key is `invalid`.
- `subscribe` reports this adapter's own writes. Pass `pollIntervalMs` (at least 50, but
  use several seconds) to also hear changes made by others; each look is one read.
- The full adapter test suite passes against a real Google spreadsheet (tested November
  2026, through `@googleapis/sheets` and a service account), as well as against a stand-in
  for the Sheets API in the default test run. To run it against your own spreadsheet, set
  `TEST_GOOGLE_SHEETS_ID` and `GOOGLE_APPLICATION_CREDENTIALS` and run
  `test/google-sheets-live.test.ts` (see the file for how). Expect it to take several
  minutes, because it keeps under Sheets' request quota. If every call fails with a 403
  that says the API "has not been used in project ... or it is disabled", enable the
  Google Sheets API in the project that owns the service account.

#### RabbitMQ storage

For RabbitMQ, use `rabbitMqAdapter` from the optional `/rabbitmq` entry point. It imports
no client: you connect with `amqplib`, open a **confirm channel**, and pass it in (or a
function that opens one, so the adapter can reconnect).

```ts
import { connect } from 'amqplib';
import { rabbitMqAdapter } from '@richardmcquiston01/storage-adapters/rabbitmq';

const connection = await connect(process.env.RABBITMQ_URL ?? '');
const adapter = rabbitMqAdapter({
  channel: () => connection.createConfirmChannel(),
  toBuffer: (bytes) => Buffer.from(bytes), // amqplib only accepts a Buffer
  stream: 'storage_entry', // default; declared as a stream unless createStream is false
});
// ...
await adapter.close(); // stops consuming; the connection is yours to close
```

**RabbitMQ is a message broker with no get-by-key, so this adapter keeps its data as a
log.** Every `set` and `remove` is a message appended to a [stream](https://www.rabbitmq.com/docs/streams),
and each adapter reads the whole stream into a table in memory when it starts and keeps
following it. That makes it behave differently from the database adapters:

- **`ifRevision` is atomic across processes.** Every process sees the same messages in
  the same order, and a write applies only if the key still held the expected revision
  at its place in the log. A write returns once it has come back from the stream and been
  applied, so the writer knows whether it won (`conflict` if not). A key with nothing
  stored is created. Revisions are stream offsets: unique and growing, not a count per key.
- **`subscribe` hears every change from any process**, as the messages arrive, with no
  polling. History replayed at start is not announced.
- **Everything is in memory, and starting replays the whole stream.** Use it for settings
  and state, not documents or many large values. Keys can be up to 1024 bytes and values
  about 4 MB.
- **A stream left alone grows with every write and removal.** To keep it small, give it
  a maximum age or size and have snapshots published well inside that limit (see
  *Compaction* below). Starting reads the stream from the beginning, so the table is
  only as quick to rebuild as the stream is short.
- **Reads cost a round trip by default.** `get` and `list` put a small marker message
  through the stream first, so they see every write that finished before they were
  called, from any process; callers that arrive together share one marker. Pass
  `readConsistency: 'local'` to read this adapter's copy instead: no marker, but possibly
  a moment behind another process.
- A call that gets no reply within `timeoutMs` (10 seconds) is `unavailable`, and the
  write may still be applied. If the channel closes, the adapter opens a new one and
  resumes where it stopped (with `retryMs`, while anyone is subscribed; otherwise on the
  next call). A queue that exists but is not a stream is reported, as RabbitMQ refuses to
  redeclare it.

**Compaction.** RabbitMQ can only delete a stream from the front, in whole segments, once
they pass a maximum age or size. That would silently lose any entry written only once, so
the adapter writes *snapshots*: one message holding every entry, with its revision, as of a
point in the stream. When RabbitMQ has deleted the beginning, a process that starts (or
reconnects) builds its table from the oldest snapshot still there plus the messages after
it, so nothing that matters is lost, and revisions keep working across the deletion.

```ts
const streamArguments = {
  'x-max-age': '7D', // delete segments older than 7 days
  'x-stream-max-segment-size-bytes': 5_000_000, // RabbitMQ deletes whole segments
};
const adapter = rabbitMqAdapter({
  channel: () => connection.createConfirmChannel(),
  toBuffer: (bytes) => Buffer.from(bytes),
  streamArguments, // the same in every process: RabbitMQ refuses a different declaration
  snapshotIntervalMs: 60 * 60 * 1000, // a snapshot after any hour that had writes
});
await adapter.compact(); // or publish one now
```

- **Keep snapshots well inside the limit.** Set `snapshotIntervalMs` (or call `compact`)
  to a fraction of `x-max-age`, and make sure the stream's size limit leaves room for the
  writes between snapshots plus the snapshot itself. If RabbitMQ deletes the stream's
  beginning and no snapshot is left, a starting process refuses to serve a table it knows
  is incomplete: calls fail with `unavailable`, saying the stream "holds no snapshot to
  build the table from". Publishing one with `compact` fixes it.
- A snapshot is one message, so the whole table must fit in about 8 MB (`compact` fails
  with `invalid` beyond that). Several processes can publish snapshots; each skips the
  ones whose writes another process has already covered.
- `streamArguments` only applies when the adapter declares the stream, and RabbitMQ
  refuses a declaration that differs from the existing stream, so pass the same
  `streamArguments` everywhere, or `createStream: false` in the processes that rely on the
  stream existing. For a stream that exists already, set a RabbitMQ policy instead.
- When its channel is lost the adapter reads the stream again from the front (stream
  offsets are not contiguous, so it cannot tell what was deleted while it was away) and
  tells subscribers what differs.

#### InfluxDB storage

For InfluxDB 2.x, use `influxDbAdapter` from the optional `/influxdb` entry point. It
imports nothing: you pass in the `fetch` to use, as with the REST, CouchDB and ArangoDB
adapters.

```ts
import { influxDbAdapter } from '@richardmcquiston01/storage-adapters/influxdb';

const adapter: StorageAdapter = influxDbAdapter({
  url: 'http://127.0.0.1:8086',
  org: 'my-org',
  bucket: 'app', // must already exist, with no retention period
  measurement: 'storage_entry', // default
  fetch: (url, init) => fetch(url, init),
  headers: { Authorization: `Token ${process.env.INFLUXDB_TOKEN ?? ''}` },
});
```

**InfluxDB is a time-series database, and this adapter is best-effort.** It cannot check
a revision atomically, and it keeps entries by writing every one as a point at the same
timestamp (1 January 1970), so each new write replaces the last instead of piling up
history. That has consequences:

- The bucket must keep data forever. A retention period would delete the entries, and
  the adapter says so if a write is refused for that reason.
- `set` with `ifRevision` reads the entry, compares and then writes, in separate requests.
  Writers that share one adapter object take turns, so for them the check holds. Two
  processes holding the same revision can both succeed (last write wins). If you need
  that guarantee, use a store with a compare-and-set, such as PostgreSQL, Redis, Cassandra
  or Neo4j.
- A write without `ifRevision` is one request. Revisions are the time of the write plus
  random digits; they are unique, not ordered.
- A value can be at most about 1 MB once escaped (InfluxDB refuses a string field over
  1 MiB); a larger one is refused with `invalid` before anything is sent. Use this adapter
  for settings and state, not documents.
- InfluxDB 3 is not supported: it has no Flux and no delete by predicate.

Each entry is one point: the key is the tag `entry_key` (`key` is a reserved word in InfluxDB's delete predicates), and `value`, `revision` and
`updated_at` are fields. Tag values cannot hold newlines or be empty, so every byte of a
key other than letters, digits and `_.:@/-` is stored as `%XX`, and the empty key as `~`;
the escaped key can be at most 1024 characters. Values are stored with backslash,
newline, carriage return and NUL escaped, because InfluxDB's query answers would
otherwise change line breaks. `remove` uses the delete API. `list(prefix)` runs a Flux
query for the keys that start with the (escaped) prefix.

InfluxDB cannot announce changes to a plain HTTP client, so `subscribe` hears only writes
made through the same adapter unless you ask for polling (`pollIntervalMs`, at least 50,
with `onPollError`), which reads the subscribed keys once per interval; with nothing
subscribed there is no query and no timer.

#### RethinkDB storage

For RethinkDB, use `rethinkDbAdapter` from the optional `/rethinkdb` entry point. It
imports no driver: you connect with `rethinkdb-ts` and pass in its `r` and your connection.

```ts
import { r } from 'rethinkdb-ts';
import { rethinkDbAdapter } from '@richardmcquiston01/storage-adapters/rethinkdb';

const connection = await r.connect({ host: '127.0.0.1', port: 28015 });
const adapter: StorageAdapter = rethinkDbAdapter({
  r,
  connection,
  db: 'app', // default: test (must exist)
  table: 'storage_entry', // default
});
```

Each entry is one document, `{ id: "<key>", value, revision, created_at, updated_at }`,
with the key as the primary key and a counter revision. The table is created before
first use (`createTable: false` for an account that may not change the schema). If
several processes start at the same moment and all create it, RethinkDB can end up with two
tables of the same name, which it cannot prevent; create the table once before starting many
processes. RethinkDB
limits a primary key to 127 characters, so keys can be at most 127 bytes; a longer key is
refused with `invalid`.

Every write is a single `replace` with a function, which RethinkDB applies atomically to
the document, so `ifRevision` is checked across processes: two writers holding the same
revision cannot both win, and the loser is told the revision that beat it. A write without
`ifRevision` replaces whatever is stored in one request. A key removed and written again
starts at revision 1. `list(prefix)` is a range query on the primary key and brings back
only the ids.

`subscribe` opens a changefeed on the key, so it hears changes made by any process, and
its own writes once. If a changefeed ends or fails to start, `onWatchError` is told and
the adapter watches again after `watchRetryMs` (default 5000; `0` never retries), then
reports what changed while it was down.

#### Firestore storage

For apps on Firebase, use `firestoreAdapter` from the optional `/firebase` entry
point. It imports no SDK: you connect with the Firebase Admin SDK
(`@google-cloud/firestore`) or the web SDK (`firebase/firestore`) and wrap the
connection.

```ts
import { Firestore } from '@google-cloud/firestore';
import {
  firestoreAdapter,
  firestoreStoreFromAdmin,
} from '@richardmcquiston01/storage-adapters/firebase';

const adapter: StorageAdapter = firestoreAdapter({
  store: firestoreStoreFromAdmin({
    firestore: new Firestore(),
    collection: 'storage_entry', // the default
  }),
});
```

With the web SDK (a browser, or Node), pass the module along with your `Firestore`:

```ts
import { getFirestore } from 'firebase/firestore';
import * as firestoreSdk from 'firebase/firestore';
import { firestoreStoreFromWebSdk } from '@richardmcquiston01/storage-adapters/firebase';

const store = firestoreStoreFromWebSdk({
  firestore: getFirestore(app),
  sdk: firestoreSdk,
});
```

Each key is one document in the collection, with the fields `key`, `value`, `revision`
(a counter from 1), `created_at` and `updated_at` (ISO text). The document id is the
key with every character except letters, digits and `-` written as `%XX`, because
Firestore ids cannot hold `/`, `.`, `..` or `__name__`; the key itself is kept in the
`key` field, which is what `list` queries. A write is a transaction that reads the
document and then writes it, so two clients racing with the same `ifRevision` cannot
both win: one gets `conflict`. Writes to one key through one adapter run in turn (transactions that read and write the same document wait on each other's locks and retry with a back-off, so many at once can take seconds); writers in other processes still race, and the SDK retries those. A key with nothing stored is created. Rules or IAM that
refuse the call are `forbidden`, a quota or rate limit is `quota`, a key or value
Firestore cannot hold is `invalid` (an empty key, an id over 1,500 bytes, a value near
1 MiB), a document that is not a stored entry is `corrupt`, anything else, a network
failure included, is `unavailable`, and nothing throws.

`subscribe` listens to the document with `onSnapshot`, so it reports changes other
clients make as well as your own, once each. What is stored when the listener starts is
not reported as a change. If a listener stops (for example, rules that refuse reads),
`onWatchError(key, message)` says which key; that subscriber hears nothing more until it
subscribes again. `list(prefix)` is a range query on `key`, so it needs no index.
Security rules stay your job; the adapter only needs to read, write and delete
documents in its collection, and to query it for `list`.

#### Realtime Database storage

For apps on the Firebase Realtime Database, use `realtimeDatabaseAdapter` from the
optional `/firebase/realtime` entry point. Like Firestore, it imports no SDK: connect
with the Admin SDK (`firebase-admin`) or the web SDK (`firebase/database`) and wrap
the connection.

```ts
import { getDatabase } from 'firebase-admin/database';
import {
  realtimeDatabaseAdapter,
  realtimeStoreFromAdmin,
} from '@richardmcquiston01/storage-adapters/firebase/realtime';

const adapter: StorageAdapter = realtimeDatabaseAdapter({
  store: realtimeStoreFromAdmin({
    database: getDatabase(app),
    path: 'storage_entry', // the default parent node
  }),
});
```

With the web SDK, pass the module along with your `Database`:

```ts
import { getDatabase } from 'firebase/database';
import * as databaseSdk from 'firebase/database';
import { realtimeStoreFromWebSdk } from '@richardmcquiston01/storage-adapters/firebase/realtime';

const store = realtimeStoreFromWebSdk({
  database: getDatabase(app),
  sdk: databaseSdk,
});
```

Each key is one child of the parent node, with the fields `entry_key`, `entry_value`,
`revision` (a counter from 1), `created_at` and `updated_at` (ISO text). The child's
name is `k` followed by the key with every character the database refuses in a name
(`. $ # [ ] /`, control characters) and `%` written as `%XX`. The `k` keeps a name from
looking like an integer, which the database treats specially. A write is a transaction
that reads the child and then writes it (with `applyLocally` off, so nobody sees a
value that may be run again), so two clients racing with the same `ifRevision` cannot
both win: one gets `conflict`. Writes to one key through one adapter run in turn. A key
with nothing stored is created; deleting a key forgets its counter, so the next write
starts again at revision 1. Rules that refuse the call are `forbidden`, a value over
the database's 10 MB string limit or a key it cannot hold (a lone surrogate, a name
over 768 bytes) is `invalid`, a child that is not a stored entry is `corrupt`, anything
else, a network failure included, is `unavailable`, and nothing throws.

`subscribe` listens to the child with `onValue`, so it reports changes other clients
make as well as your own, once each; what is stored when the listener starts is not
reported. If a listener stops (rules that refuse reads, for example),
`onWatchError(key, message)` says which key. `list(prefix)` reads the children in order
from the prefix, 500 at a time, until one no longer starts with it. The database cannot
send names alone, so `list` also transfers the values; keep large values out of a
parent that you list often. Rules stay your job (the Admin SDK ignores them).

#### Supabase storage

For apps on Supabase, use `supabaseAdapter` from the optional `/supabase` entry point.
Supabase is PostgreSQL behind PostgREST, so this is the table and the atomic revision
check of `postgresAdapter`, reached through the `supabase-js` client instead of a
direct connection. It imports no SDK: create the client and pass it in.

Run the setup SQL once, in the SQL editor or as a migration. `supabaseSetupSql()`
returns it as text (print it, or save it into `supabase/migrations`):

```ts
import { supabaseSetupSql } from '@richardmcquiston01/storage-adapters/supabase';

console.log(supabaseSetupSql()); // or supabaseSetupSql({ table: 'app_setting' })
```

It creates the table (one row per key, with a UUID id, the value, a counter `revision`
and `created_at` and `updated_at`), turns on row-level security with no policies,
makes the key's unique index the replica identity and adds the table to the
`supabase_realtime` publication (both for `subscribe`), and creates two functions that the adapter calls
through `rpc`: `<table>_set`, which checks the revision and writes in one statement,
and `<table>_list`. It is safe to run again.

```ts
import { createClient } from '@supabase/supabase-js';
import { supabaseAdapter } from '@richardmcquiston01/storage-adapters/supabase';

const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
const adapter: StorageAdapter = supabaseAdapter({
  client,
  table: 'storage_entry', // the default; the table made by the setup SQL
  schema: 'public', // the default; used for Realtime
  onWatchError: (message) => console.warn(message), // optional
});
```

Two writers racing with the same `ifRevision` cannot both win: the function writes
only if the stored revision matches, so one gets `conflict`, and a key with nothing
stored is created. Row-level security stays your job. With the service-role key (on a
server) policies are bypassed; with the anon or a user's key you need policies on the
table, for example `using (entry_key like 'user:' || auth.uid() || ':%')`. Without a
select policy a read looks like nothing stored, and a write without an insert or
update policy is `forbidden`. An expired or wrong key is `forbidden`, a quota or rate
limit is `quota`, a table or function that is not there is `invalid` and says to run
`supabaseSetupSql()`, text PostgreSQL cannot hold (a NUL) is `invalid`, and anything
else, a network failure included, is `unavailable`. Nothing throws. `supabase-js`
itself retries a failed read a few times with a back-off; pass `db: { retry: false }`
to `createClient` if you want failures at once.

`list` calls `<table>_list` and keeps asking from where the last answer ended until
the server has nothing more, so it works whatever the project's row limit (Supabase's
is 1000 per response).

`subscribe` reports your own writes and, through one Realtime `postgres_changes`
channel on the table, changes other clients make, for as long as anyone is
subscribed; the channel closes with the last subscriber. Each change is reported once.
Every client that can read the table receives every change to it (a delete tells
them only the key, because Realtime does not apply row-level security to deletes), so
this suits small stores such as settings, not a busy table. If the channel cannot join (usually the
table is not in the `supabase_realtime` publication) or a delete arrives without its
key (the replica identity is not the key's index), `onWatchError(message)` says so; writes
through the adapter are still reported.

#### REST storage

To keep values behind your own HTTP API, use `restAdapter` from the optional `/rest`
entry point. It imports nothing and never touches the network itself: you pass in the
`fetch` to use (the global one fits).

```ts
import { restAdapter } from '@richardmcquiston01/storage-adapters/rest';

const adapter: StorageAdapter = restAdapter({
  baseUrl: 'https://api.example.com/storage',
  fetch,
  headers: () => ({ Authorization: `Bearer ${currentToken()}` }), // or a plain object
  name: 'Settings API', // used in error messages
});
```

The API it talks to is small. Keys are URL-encoded in the path, and bodies are JSON:

| Request | Answer |
| --- | --- |
| `GET {baseUrl}/{key}` | `200 {"value": "...", "revision": "..."}`, or `404` when nothing is stored |
| `PUT {baseUrl}/{key}` with `{"value": "..."}` | `200`, `201` or `204`, with the new `revision` in the JSON or an `ETag` header |
| `PUT` with `If-Match: <revision>` | the same, or `412` (or `409`) when the stored revision differs |
| `DELETE {baseUrl}/{key}` | `200`, `202`, `204` or `404` |
| `GET {baseUrl}?prefix=...` (optional) | `200 {"keys": ["...", ...]}` |

The revision is opaque and is sent back exactly as the server gave it (a JSON
`revision` wins over an `ETag`). A key with nothing stored has no revision to differ,
so `set` with `ifRevision` must create it. A server that cannot do that and answers
`404` or `412` is asked what it holds: if nothing, the adapter retries with
`If-None-Match: *`; otherwise it is a `conflict` that names both revisions. A
server without revisions still works; `ifRevision` is then not enforced. Status codes
map to results: `401` and `403` are `forbidden`, `413` and `507` are `quota`, `400`
and `422` are `invalid`, a body that is not the documented shape is `corrupt`, and
everything else, a network failure included, is `unavailable`. Messages carry the
status and what the server said. `subscribe` reports changes made through the same
adapter.

#### S3 and DigitalOcean Spaces storage

To keep values in a bucket, use `s3Adapter` from the optional `/s3` entry point. It
works with Amazon S3 and with S3-compatible services such as DigitalOcean Spaces,
MinIO and Cloudflare R2. It imports no SDK: `awsSdkObjectStore` wraps a client from
the AWS SDK for JavaScript v3, and you pass in the client and the three command
classes it uses.

```ts
import * as sdk from '@aws-sdk/client-s3';
import {
  awsSdkObjectStore,
  s3Adapter,
} from '@richardmcquiston01/storage-adapters/s3';

const client = new sdk.S3Client({
  region: 'us-east-1',
  // For Spaces, MinIO and the like, name the service:
  // endpoint: 'https://nyc3.digitaloceanspaces.com',
});

const adapter: StorageAdapter = s3Adapter({
  store: awsSdkObjectStore({ client, bucket: 'my-bucket', commands: sdk }),
  prefix: 'settings/',
  name: 'Amazon S3', // used in error messages
});
```

Each key is one object, `prefix` plus the key, and its ETag is the revision. S3 makes
the ETag from the content, so a value written again unchanged keeps its revision.
`set` with `ifRevision` is a conditional write (`If-Match`), so two writers holding
the same revision cannot both win: one gets `conflict`. A key with nothing stored is
created with `If-None-Match: *`, so a race to create it has one winner too. Keys can
be up to 1024 bytes of UTF-8 including the prefix, and a key with a `.` or `..` path
segment is `invalid`, because URL handling would turn it into a different key.

Some S3-compatible services do not handle conditional writes correctly: one may
ignore `If-Match` and silently lose the conflict check, another may refuse a write
even when the ETag is right, so every check would report a conflict. Before the first
write that uses `ifRevision`, the adapter checks once, on a throwaway object under the
prefix (a create, a second create, a write with a wrong ETag and a write with the
object's own ETag, then a delete), that the store refuses the two that must be refused
and accepts the one that must be accepted. If it does not, that write is refused with
`invalid` and a message saying which, and plain writes keep working. Amazon S3 handles
conditions correctly; set `verifyConditionalWrites: false` to skip the check if you know
your service does too. A permission error is `forbidden`, a storage quota is `quota`,
throttling and network errors are `unavailable`, and nothing throws. `subscribe`
reports changes made through the same adapter; it does not listen for writes made by
other processes.

Observed so far: Amazon S3's documented behaviour (through the `moto` emulator) works.
MinIO (built from source, February 2026) enforces `If-Match` and `If-None-Match` with 412, and answers 404 for `If-Match` on a missing object; the whole suite passes against it in CI.
DigitalOcean Spaces (tested on `sfo3`, October 2026) refuses a quoted ETag in
`If-Match` but accepts it without quotes, and answers 412 rather than 404 for a missing
object; the adapter works out both by itself, so `ifRevision` works there.
Cloudflare R2 (tested November 2026) passes the whole suite, including the `ifRevision` and `list` tests, so `ifRevision` works there. Use the account's endpoint without the bucket name (`https://<account id>.r2.cloudflarestorage.com`, with `forcePathStyle: true` and region `auto`): an endpoint that ends in the bucket name still reads and writes, but then `list` looks under the wrong prefix and finds nothing. Run the check below to see how your own service behaves.

To see how a particular service behaves before you rely on it, run the check from a
clone of this repository. It tries each conditional write step by step against your
bucket, runs the adapter, prints whether the service enforces conditions, and deletes
everything it wrote. Credentials come from the environment and are never printed.

```sh
TEST_S3_ENDPOINT=https://nyc3.digitaloceanspaces.com \
TEST_S3_BUCKET=my-space \
TEST_S3_ACCESS_KEY_ID=... TEST_S3_SECRET_ACCESS_KEY=... \
bun run check:s3
```

To use another client, give `s3Adapter` your own `ObjectStoreLike`: `getObject`,
`putObject` (with optional `ifMatch` and `ifNoneMatch`) and `deleteObject`.

#### File storage

For small servers, scripts and tools that want plain files, use `fileAdapter` from
the optional `/file` entry point. It keeps one file per key in a directory. It
imports no file system module, so you pass one in. `nodeFileSystem()` from
`/file/node` is built on `node:fs/promises`; it works on Node and Bun, and Deno
provides the same module.

```ts
import { fileAdapter } from '@richardmcquiston01/storage-adapters/file';
import { nodeFileSystem } from '@richardmcquiston01/storage-adapters/file/node';

const adapter: StorageAdapter = fileAdapter({
  directory: './data',
  fileSystem: nodeFileSystem(),
});
```

A key becomes a safe file name: `a-z`, `0-9` and `-` stay as they are, an uppercase
letter becomes `_` and its lowercase form, and every other byte becomes `~` and two
hex digits. So `Layout/1` is stored as `_layout~2f1.json`, keys that differ only in
case never share a file even on a case-insensitive disk, and no key can leave the
directory. A key must be 1 to 200 characters after encoding and valid Unicode, or
the call returns `invalid`. Each file holds the value and a counter revision as
`{ "r": "1", "v": "..." }`.

A write goes to a temporary file that is renamed over the real one, so a reader
sees the old value or the new one, never half of a write. Writes to the same key
are queued, so `set` with `ifRevision` returns `conflict` when another write got
there first. A full disk is `quota`, a permission error is `forbidden`, a file that
is not an entry is `corrupt`, and nothing throws. A crash can leave a `*.tmp` file
behind; it is safe to delete.

**Use one process per directory, or turn on the lock.** By default the write queue
lives in the process, so two processes writing the same directory can lose updates:
in a test with four processes each adding 1 to a shared counter 25 times, 66 of the 100
additions were lost. Pass `lock` and every write first takes a lock file next to its
key (`<key>.json.lock`), made with an exclusive create, so processes take turns and
`ifRevision` is checked against what the other process just wrote. The same test with
the lock loses none.

```ts
const adapter: StorageAdapter = fileAdapter({
  directory: './data',
  fileSystem: nodeFileSystem(),
  lock: {
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), // you pass the timer
    // optional: staleMs 30000, timeoutMs 10000, retryMs 25
  },
});
```

A process that cannot get the lock within `timeoutMs` gets `unavailable` with the lock
file's name, and nothing is written. A lock older than `staleMs` is taken to belong to
a process that died and is broken; only the lock that was judged stale is removed, and
a lock is released only if it is still the one this write took. The lock needs a
`FileSystemLike` with `writeNewFile` (`nodeFileSystem()` has it) and a file system where
exclusive create is atomic: local disks are, some network file systems are not. A
process that stalls for longer than `staleMs` while holding a lock can lose it, and the
lock is advisory: it protects writers that all use it. Reads need no lock, because a
write replaces the file in one step. The adapter does not `fsync`, so a power failure
shortly after a write can lose it. `subscribe` reports changes made through adapters in
this process and, when the file system can watch a directory (`nodeFileSystem()` can),
files that another process or a person changes, writes, replaces or deletes. It stays
quiet for a file that did not change and for half-written files, and the folder is
watched only while someone is subscribed.

#### JSON file storage

For small amounts of data that a person might open and edit, such as settings,
use `jsonFileAdapter` from the optional `/json-file` entry point. It keeps every
key in one JSON file. Like the file adapter, it imports no file system module:
pass `nodeFileSystem()` from `/file/node`, or your own `FileSystemLike`. Writes go
to a temporary file that is renamed over the real one; if your `FileSystemLike`
has `writeNewFile` (an exclusive create, `O_CREAT | O_EXCL`, which `nodeFileSystem`
provides), the temporary name is random and a name that already exists, a symbolic
link included, is skipped instead of written through.

```ts
import { nodeFileSystem } from '@richardmcquiston01/storage-adapters/file/node';
import { jsonFileAdapter } from '@richardmcquiston01/storage-adapters/json-file';

const settings: StorageAdapter = jsonFileAdapter({
  path: './config/settings.json',
  fileSystem: nodeFileSystem(),
});
```

The file is readable and sorted by key, one entry per key:

```json
{
  "theme": { "r": "3", "v": "dark" }
}
```

`r` is the counter revision and `v` is the value. The file is read once and kept
in memory. Every write starts from the file again, changes one entry, and replaces
the whole file through a temporary file and a rename, so a reader never sees half
of a write and an edit made outside to another key is kept. Writes are queued, so
`set` with `ifRevision` returns `conflict` when another write got there first. The
folder is created on first write. Any string is a valid key.

When something is subscribed and the file system can watch (`nodeFileSystem()`
can), the file is watched, and an edit made outside, in place or by an editor that
replaces the file, is picked up and reported to subscribers of the keys that
changed. Pass `watch: false` to turn that off. Without a watcher, an outside edit
is not seen by `get` until the next write; pass `cache: false` to read the file on
every `get` instead. If you edit a value by hand, change its `r` too, or a writer
holding the old revision will not see a conflict. (The YAML and INI adapters below
work out the revision from the value, so they have no such step.)

A file that is not a JSON object is never overwritten: every call returns
`corrupt`, naming the file, until you fix it, and the file is left exactly as it
was. One entry that is not valid is `corrupt` for that key only, and the next
`set` replaces just that entry. A full disk is `quota`, a permission error is
`forbidden`, and nothing throws.

Choose by how much data you have and who writes it:

| Adapter | Good for | Limit |
| --- | --- | --- |
| `jsonFileAdapter` | Settings a person may edit by hand | Rewrites the whole file on each write; one process unless `lock` is set |
| `yamlFileAdapter`, `iniFileAdapter` | Settings a person edits by hand in YAML or INI | Rewrites the whole file on each write (YAML keeps comments, INI drops them); one process unless `lock` is set |
| `fileAdapter` | Many or large values | One process per directory unless `lock` is set |
| `sqliteAdapter` | Several processes writing | Needs a SQLite driver |
| `postgresAdapter`, `mysqlAdapter` | Several servers sharing one database | Needs a driver and a running server |
| `restAdapter` | Values kept behind your own HTTP API | One request per call; you provide the API |
| `s3Adapter` | Values shared by many servers, no database to run | One or more requests per call; `ifRevision` needs a store that enforces conditional writes |
| `natsKvAdapter` | Settings shared by services that already use NATS | `list` reads every key in the bucket; revisions are shared across the bucket |
| `couchDbAdapter` | Several servers or devices sharing one CouchDB | One request per call; `subscribe` holds one long-polling request open |
| `arangoDbAdapter` | Values in an ArangoDB you already run | One request per call; `subscribe` sees other processes only with `pollIntervalMs` |
| `cassandraAdapter` | Values in a Cassandra cluster you already run | Lightweight transactions per write; `list` scans the table; `subscribe` sees other processes only with `pollIntervalMs` |
| `neo4jAdapter` | Values in a Neo4j database you already run | One statement per call; `list` reads every matching key into memory; `subscribe` sees other processes only with `pollIntervalMs` |
| `clickHouseAdapter` | Values in a ClickHouse server you already run | Best-effort: `ifRevision` is checked in one statement but not atomic across processes; rows are appended; `subscribe` sees other processes only with `pollIntervalMs` |
| `googleSheetsAdapter` | Small settings in a Google Sheets tab that people can read and edit by hand | Best-effort: `ifRevision` is checked by reading then writing, not atomically; about 60 requests a minute; `subscribe` sees others only with `pollIntervalMs` |
| `googleDriveAdapter` | Small settings as text files in a Google Drive folder that people can open and edit by hand | Best-effort: `ifRevision` is checked by reading then writing, not atomically; listings can lag; a service account needs a shared drive; `subscribe` sees others only with `pollIntervalMs` |
| `gcsAdapter` | Values as objects in a Google Cloud Storage bucket | Atomic `ifRevision` through the object generation (`ifGenerationMatch`); about one write a second per key; `subscribe` sees only this adapter's writes |
| `rabbitMqAdapter` | Values kept as an append-only log in a RabbitMQ stream you already run | Atomic `ifRevision` (decided in log order); `subscribe` hears all processes; every entry is held in memory and the stream is replayed on start (snapshots let RabbitMQ delete old messages), so for settings and state |
| `influxDbAdapter` | Values in an InfluxDB 2.x bucket you already run | Best-effort: `ifRevision` is read-then-write, not atomic across processes; the bucket must keep data forever; `subscribe` sees other processes only with `pollIntervalMs` |
| `rethinkDbAdapter` | Values in a RethinkDB you already run | One request per call; atomic `ifRevision`; `subscribe` hears other processes through a changefeed; keys at most 127 bytes |
| `memcachedAdapter` | Cache-style values on a Memcached you already run | Keys can be evicted at any time; no `list`; `subscribe` sees only this adapter's writes |

#### YAML and INI file storage

For settings that people edit by hand in a format they already know, use
`yamlFileAdapter` from `/yaml-file` or `iniFileAdapter` from `/ini-file`. They work
like the JSON file adapter: one file holds every key, read once and cached, written
through a temporary file and a rename, queued, never overwriting a broken file, and
watched for outside edits when the file system can watch. No parser is bundled. You
pass in the library you use, so it is also the one that decides the exact syntax.

```ts
import YAML from 'yaml';
import * as ini from 'ini';
import { nodeFileSystem } from '@richardmcquiston01/storage-adapters/file/node';
import { iniFileAdapter } from '@richardmcquiston01/storage-adapters/ini-file';
import { yamlFileAdapter } from '@richardmcquiston01/storage-adapters/yaml-file';

const settings: StorageAdapter = yamlFileAdapter({
  path: './config/settings.yaml',
  fileSystem: nodeFileSystem(),
  yaml: YAML,
});
const legacy: StorageAdapter = iniFileAdapter({
  path: './config/app.ini',
  fileSystem: nodeFileSystem(),
  ini,
});
```

Install the library you pass in (`yaml` or `ini`). The `ini` package ships no types,
so a TypeScript project also needs `@types/ini`.

The file stays as plain as you would write it, one entry per key:

```yaml
name: dark
port: "8080"
```

```ini
name=dark
port=8080
```

There is no revision stored in the file. The revision is a fingerprint of the value,
so changing a value by hand is noticed as a new revision, and a writer holding the
old one gets `conflict`, while retyping the layout or a comment changes nothing.
The same text always has the same revision.

A value is text. A string is taken as it is, `true` and `false` as that text, and in
YAML a whole number such as `8080` as that text. Anything else is `corrupt` for
that key and left alone when the adapter writes other keys: a decimal (`1.10` is
already `1.1` by the time it is parsed, so write `"1.10"`), a list, a nested block,
a section, or an empty or `null` value. A key or value the format would not read
back as the same text is refused with `invalid` before anything is written. In INI
that means the value `null` and keys such as `a=b`, `a[]`, `__proto__` and the empty
key; YAML holds everything, including multi-line text. Use a parser that does not run
code (the `yaml` package's `parse` is safe).

**YAML keeps your comments; INI does not.** When the library you pass has
`parseDocument` (the `yaml` package does), a write changes only the entry it is
about: comments, key order and blank lines stay, a new key is added at the end, and a
removed key takes its own comments with it. A number or boolean stays one when the new
text still reads as one (`port: 8080` becomes `port: 9090`), and text that would read
as another type is quoted (`"true"`). The `yaml` package still normalises small things
when it prints the file, such as the spacing inside `[ 1, 2 ]`. The result is read back
and must hold exactly the entries it should: if keeping the layout would change another
entry (an anchor and the alias that shares its value, for example), the file is written
fresh, without comments, so the stored values are always right. A file of only comments
counts as empty. Pass `keepComments: false`, or a library without `parseDocument`, to
always write the file fresh, sorted by key. The `ini` package has no way to keep
comments, so **`iniFileAdapter` rewrites the whole file when it writes and drops
comments and layout**: they are safe only while the program just reads the file.
Like the other file adapters, both are safe within one process unless you pass `lock` (a lock file beside the document, `<file>.lock`, with the same options and limits as the file adapter's), which lets several processes share it.

#### React hook

`useStoredValue` from the optional `/react` entry point follows one key of any adapter
in a component. React 18 or later is an optional peer dependency of this entry point
only; nothing else in the package imports it.

```tsx
import { localStorageAdapter } from '@richardmcquiston01/storage-adapters/browser';
import { useStoredValue } from '@richardmcquiston01/storage-adapters/react';

// Create the adapter once, outside the component (or with useMemo).
const adapter = localStorageAdapter();

function ThemeToggle() {
  const theme = useStoredValue(adapter, 'theme');
  if (theme.status === 'loading') return null;
  const next = theme.value === 'dark' ? 'light' : 'dark';
  return (
    <button
      onClick={async () => {
        const result = await theme.set(next, {
          ...(theme.revision === undefined ? {} : { ifRevision: theme.revision }),
        });
        if (!result.ok) console.warn(result.error);
      }}
    >
      {theme.value ?? 'light'}
    </button>
  );
}
```

It returns `{ status, value, revision, error, set, remove, refresh }`:

- `status` is `loading` until the first read finishes, `ready` once the value is known
  (`value` is `null` when nothing is stored), and `error` when the read failed and the
  value is not known.
- When the adapter can `subscribe`, changes made elsewhere (another tab, another
  process) update the component, and a change heard while the first read is still going
  wins over that read. Unmounting stops the listener and cancels a read in progress.
  Without `subscribe`, call `refresh()` when you want the latest value.
- `set(value, { ifRevision })`, `remove()` and `refresh()` resolve with the adapter's
  result, which you should check, as with the adapters themselves. A write is not
  cancelled if the component unmounts. They update the component only while it still
  shows the same adapter and key.
- `error` is `{ code, message }` for the last failed read, write or remove (the message
  names the key) and goes back to `null` on the next success. A failed `set` or `remove`
  leaves `status` and `value` as they were; for `conflict`, read the result or call
  `refresh()`.
- An adapter that breaks its contract and rejects is reported as `unavailable`, not
  thrown into your component. The value is text; encode and decode it yourself, or with
  the package's encoding wrapper.

Passing a new adapter object on every render reads the key again on every render, so
create it once.

#### Typed persistence

`createPersistence<T>` stores one kind of value with a versioned envelope, a
size limit (`maxBytes`, 64 KiB by default; the default is exported as
`DEFAULT_MAX_BYTES`), revision tracking and a conflict policy. Rapid saves to a key
collapse into the newest, and every caller gets a result.

```ts
import {
  createPersistence,
  type Persistence,
} from '@richardmcquiston01/storage-adapters';

interface Preferences {
  readonly theme: string;
}

const preferences: Persistence<Preferences> = createPersistence(adapter, {
  // Repairs what it can; throw for a payload that can't be read.
  parse: (raw: unknown): Preferences => ({
    theme:
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as { theme?: unknown }).theme === 'string'
        ? (raw as { theme: string }).theme
        : 'light',
  }),
  label: 'preferences', // used in error messages
  onConflict: (mine, theirs) => ({ ...theirs, theme: mine.theme }),
});

const saved = await preferences.save('user-42:prefs', { theme: 'dark' });
if (saved.ok && saved.value.outcome === 'conflict') {
  // Someone else saved first; saved.value.value is what is stored.
}
```

Conflict policies: `'ask'` (default; returns `outcome: 'conflict'`, then
save again with `force: true`), `'overwrite'`, `'keep-theirs'`, or a merge
function. `watch(key, onChange)` reports changes from elsewhere when the
adapter has `subscribe`. Pass `field` and `version` to match an existing
envelope.

### Stability

From 1.0.0 the package follows semantic versioning. The rules (what is public, how
versions change, support and deprecation) are in
[docs/versioning-policy.md](docs/versioning-policy.md), and the full list of what is
Stable is in [docs/export-audit.md](docs/export-audit.md). Each entry point is
either **Stable** or **Experimental**:

- **Stable:** the core contract, the wrappers and `createPersistence`; `/browser`,
  `/indexeddb`, `/sqlite`, `/file`, `/json-file`, `/yaml-file`, `/ini-file`,
  `/postgres`, `/mysql`, `/redis`, `/s3`, `/rest`, `/clickhouse`, `/rabbitmq`,
  `/influxdb`, `/rethinkdb`, `/memcached`, `/nats`, `/neo4j`, `/arangodb`, `/cassandra`
  and `/couchdb`. A breaking change needs a new
  major version.
- **Experimental:** `/firebase`, `/firebase/realtime`, `/supabase`, `/react`,
  `/gcs`, `/google-drive`, `/google-sheets`,
  Postgres's `listener` option and MySQL's `pollIntervalMs` option. They are tagged `@experimental` in the type
  definitions and may change in a minor release, with a note in the changelog. They
  become Stable once they have run against the real service (for `/react`, in a real
  React app).

### Examples

See `test/adapters.test.ts` for each wrapper in use, `test/browser.test.ts` for the browser adapters (localStorage and sessionStorage), `test/indexeddb.test.ts` for the IndexedDB adapter `test/sqlite.test.ts` for the SQLite adapter, `test/postgres.test.ts`, `test/mysql.test.ts` and `test/databases.test.ts` for the PostgreSQL and MySQL adapters (set `TEST_POSTGRES_URL` and `TEST_MYSQL_URL` to also run them against real servers), `test/rest.test.ts` for the REST adapter, `test/redis.test.ts` for the Redis adapter (set `TEST_REDIS_URL` to also run it against a real server), `test/browser-real.test.ts` for the browser adapters in a real Chromium, Firefox or WebKit (run `bun run test:browser`, with `TEST_BROWSER=firefox` or `webkit` for the others), `test/supabase.test.ts` and `test/supabase-postgrest.test.ts` for the Supabase adapter (set `TEST_SUPABASE_DB_URL`, `TEST_SUPABASE_REST_URL` and `TEST_SUPABASE_JWT_SECRET` to also run it against PostgreSQL and PostgREST through the real `supabase-js`), `test/firestore.test.ts` and `test/firestore-emulator.test.ts` for the Firestore adapter (set `TEST_FIRESTORE_EMULATOR`, for example `127.0.0.1:8080`, to also run it against the Firestore emulator through both SDKs), `test/rethinkdb.test.ts` and `test/rethinkdb-server.test.ts` for the RethinkDB adapter (set `TEST_RETHINKDB_HOST`, and `TEST_RETHINKDB_PORT`, `TEST_RETHINKDB_USER` and `TEST_RETHINKDB_PASSWORD` if needed, to also run it against a real server), `test/gcs.test.ts` and `test/gcs-live.test.ts` for the Google Cloud Storage adapter (set `TEST_GCS_BUCKET`, and either `GOOGLE_APPLICATION_CREDENTIALS` or `TEST_GCS_EMULATOR_HOST`, to also run it against a real bucket or the `fake-gcs-server` emulator), `test/google-drive.test.ts` and `test/google-drive-live.test.ts` for the Google Drive adapter (set `TEST_GOOGLE_DRIVE_FOLDER_ID` and `GOOGLE_APPLICATION_CREDENTIALS` to also run it against a real folder), `test/google-sheets.test.ts` and `test/google-sheets-live.test.ts` for the Google Sheets adapter (set `TEST_GOOGLE_SHEETS_ID` and `GOOGLE_APPLICATION_CREDENTIALS` to also run it against a real spreadsheet), `test/clickhouse.test.ts` and `test/clickhouse-server.test.ts` for the ClickHouse adapter (set `TEST_CLICKHOUSE_URL`, for example `http://127.0.0.1:8123`, and `TEST_CLICKHOUSE_USER` and `TEST_CLICKHOUSE_PASSWORD` if it needs a login, to also run it against a real server), `test/rabbitmq.test.ts` and `test/rabbitmq-server.test.ts` for the RabbitMQ adapter (set `TEST_RABBITMQ_URL`, for example `amqp://guest:guest@127.0.0.1:5672`, to also run it against a real broker), `test/influxdb.test.ts` and `test/influxdb-server.test.ts` for the InfluxDB adapter (set `TEST_INFLUXDB_URL`, `TEST_INFLUXDB_ORG`, `TEST_INFLUXDB_BUCKET` and `TEST_INFLUXDB_TOKEN` to also run it against a real server), `test/neo4j.test.ts` and `test/neo4j-server.test.ts` for the Neo4j adapter (set `TEST_NEO4J_URL`, for example `bolt://127.0.0.1:7687`, and `TEST_NEO4J_USER` and `TEST_NEO4J_PASSWORD` if it needs a login, to also run it against a real server), `test/cassandra.test.ts` and `test/cassandra-server.test.ts` for the Cassandra adapter (set `TEST_CASSANDRA_CONTACT_POINT`, and `TEST_CASSANDRA_DATACENTER` if it is not `datacenter1`, to also run it against a real node), `test/arangodb.test.ts` and `test/arangodb-server.test.ts` for the ArangoDB adapter (set `TEST_ARANGODB_URL`, and `TEST_ARANGODB_USER` and `TEST_ARANGODB_PASSWORD` if it needs a login, to also run it against a real server), `test/memcached.test.ts` and `test/memcached-server.test.ts` for the Memcached adapter (set `TEST_MEMCACHED_SERVER`, for example `127.0.0.1:11211`, to also run it against a real server), `test/couchdb.test.ts` and `test/couchdb-server.test.ts` for the CouchDB adapter (set `TEST_COUCHDB_URL`, and `TEST_COUCHDB_USER` and `TEST_COUCHDB_PASSWORD` if it needs a login, to also run it against a real server), `test/nats.test.ts` and `test/nats-server.test.ts` for the NATS KV adapter (set `TEST_NATS_URL`, for example `nats://127.0.0.1:4222` for a server started with `-js`, to also run it against a real server), `test/s3.test.ts` and `test/s3-server.test.ts` for the S3 adapter (set `TEST_S3_ENDPOINT`, `TEST_S3_BUCKET` and the two key variables to also run it against an S3-compatible server) and `test/file.test.ts` for the file adapter `test/json-file.test.ts` for the JSON file adapter and `test/yaml-ini-file.test.ts` for the YAML and INI adapters.

[Back to Top](#table-of-contents)

## Buy Me a Coffee

If this app, code, or repository has helped you or someone you know, please consider donating. I appreciate any help to offset the costs of development and/or AI Credits.

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/P1V529Z7ZP)

[Back to Top](#table-of-contents)

## License

Apache 2

[Back to Top](#table-of-contents)

## Copyright

(c)2026 Richard McQuiston. All rights reserved.

[Back to Top](#table-of-contents)
