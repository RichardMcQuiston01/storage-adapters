# CHANGELOG

## 1.0.1

### Patch Changes

- 1f84bc9: Fix lost updates in the `/neo4j` adapter when several writers share a key. A read could come back with the value of one version of a node and the revision of the next, because Neo4j does not lock a node for reading and applies a write to a node's properties in more than one step. A writer that trusted that pair then wrote with a revision that matched, so its `set` succeeded and overwrote an update with the same text (in a test with six writers counting together, about one round in nine ended one short). Reads of a key (`get`, and the reads behind change polling) now take the node's lock like writes do, so they wait for a write in progress and never see half of one. They run in a write session instead of a read session, so on a cluster they go to the leader. `list` is unchanged. No stored data changes. Anyone using `/neo4j` with `ifRevision` from more than one process should update.

## 1.0.0

The first stable release. It is the same code as `1.0.0-rc.1`; nothing changed in the release candidate period, and the changes in the rc entry below are the ones since 0.26.0.

From this version the package follows the rules in `docs/versioning-policy.md`: the core contract, the wrappers, `createPersistence`, the 24 Stable entry points and their structural driver types change in a breaking way only in a major version. Entry points tagged `@experimental` (`/firebase`, `/firebase/realtime`, `/supabase`, `/react`, `/gcs`, `/google-drive`, `/google-sheets`, Postgres's `listener` and MySQL's `pollIntervalMs`) may change in a minor release. Support, deprecation and the supported environments are set out in the policy. Security problems are reported through GitHub's private vulnerability reporting (`SECURITY.md`).

## 1.0.0-rc.1

First release candidate for 1.0.0. It is published under the `next` npm tag, so `npm install` still gets 0.26.0 until 1.0.0. From 1.0.0 the package follows the rules in `docs/versioning-policy.md`; the release candidate is not covered by them and can change before 1.0.0. Entry points tagged `@experimental` (`/firebase`, `/firebase/realtime`, `/supabase`, `/react`, `/gcs`, `/google-drive`, `/google-sheets`, Postgres's `listener` and MySQL's `pollIntervalMs`) stay outside the semver promise.

The changes below are the ones since 0.26.0 (the changeset heading `Minor Changes` is the bump they would have made in 0.x).

### Minor Changes

- db488c1: Stop exporting helpers that were implementation details of key encoding and limits: `encodeInfluxKey`, `decodeInfluxKey`, `escapeInfluxValue` and `unescapeInfluxValue` from `/influxdb`, `encodeNatsKey` and `decodeNatsKey` from `/nats`, `encodeArangoKey` and `decodeArangoKey` from `/arangodb`, `prefixUpperBound` from `/rethinkdb`, and `MAX_VALUE_BYTES` from `/gcs`. None is documented. **Breaking** for code that imported one of them. The adapters behave as before.

### Patch Changes

- f9570ab: Mark `/gcs`, `/google-drive` and `/google-sheets` as Experimental (tagged `@experimental`, listed in the README Stability section). Their tests in CI use an emulator or a fake, not the real service, so they may change in a minor release until a real run is recorded. No behavior changes. The README now also lists the ten server-backed entry points added since 0.15 as Stable.

## 0.26.0

### Minor Changes

- 80dfd42: Add the `/gcs` entry point with `gcsAdapter()` and `gcsObjectStore()`, an adapter that keeps each key as an object in a Google Cloud Storage bucket. It imports no SDK: `gcsObjectStore()` wraps a bucket from `@google-cloud/storage`. The object's generation is the revision, and `set` with `ifRevision` is a conditional write (`ifGenerationMatch`), so two writers holding the same revision cannot both win, across processes and machines; a key with nothing stored is created with `ifGenerationMatch: 0`. A read asks for the generation first and downloads exactly that generation, so the text and revision always belong together. Errors explain a missing bucket, missing permissions, and GCS's limit of about one write a second to a single object name. `subscribe` reports changes made through the same adapter. Tested against in-memory stand-ins and, in CI, against the `fake-gcs-server` emulator through the real client; a test against a real bucket is included but skipped unless `TEST_GCS_BUCKET` is set.

## 0.25.0

### Minor Changes

- b77ae0b: Add the `/google-drive` entry point with `googleDriveAdapter()`, a best-effort adapter that keeps one plain-text file per key in a Google Drive folder, so small settings can be opened and edited by hand. It takes a Drive client (the one from `@googleapis/drive` fits) and a folder ID, stores the value as the file's content and the revision counter in the file's private properties, and remembers each key's file ID so repeat requests skip the search by name. Drive has no conditional write, so `ifRevision` is checked by reading then writing and is not atomic across processes; creating a key is checked by listing the folder afterwards, and the oldest file wins. `remove` deletes the file permanently. Errors explain a missing or unshared folder, a disabled Drive API, a missing scope, rate limits, and a full or missing storage quota (a service account has no Drive storage of its own, so it needs a shared drive: pass `sharedDrive: true`). `subscribe` hears other writers with `pollIntervalMs`. Tested against a stand-in for the Drive API; a test against a real Drive folder is included but skipped unless `TEST_GOOGLE_DRIVE_FOLDER_ID` is set.

## 0.24.1

### Patch Changes

- ee06721: Make the Google Sheets adapter's error clearer when Google answers 403 because the Sheets API is not enabled for the Google Cloud project that owns the credentials. It now says so, names the project and where to enable the API, instead of suggesting the spreadsheet was not shared. The sharing hint is kept for the other 403 (the account may not edit the spreadsheet). No change to results or codes: both are still `forbidden`.

## 0.24.0

### Minor Changes

- b634a84: Add the `/google-sheets` entry point with `googleSheetsAdapter()`, a best-effort adapter that keeps one row per key in a tab of a Google Sheets spreadsheet, so small settings can be read and edited by hand. It takes a Sheets client (the one from `@googleapis/sheets` fits), writes the column names into row 1, and sends every value as `RAW` so text starting with `=` is never run as a formula. Sheets has no conditional write, so `ifRevision` is checked by reading then writing and is not atomic across processes; creating a key is checked by reading it back, and the first row wins. `remove` marks the row deleted so rows never move, and a key or value longer than a cell holds (50,000 characters) is refused. Errors explain 429, 403, 404 and a missing tab. `subscribe` hears other writers with `pollIntervalMs`. Tested against a stand-in for the Sheets API; a test against a real spreadsheet is included but skipped unless `TEST_GOOGLE_SHEETS_ID` is set.

## 0.23.1

### Patch Changes

- 3badd95: Switch the donate and funding link from PayPal to Ko-fi.
- Fix a rare race in the RethinkDB adapter's `subscribe`: a write made right after subscribing could go unannounced. The adapter records what a key holds when it starts watching it, and a write of its own that the server had applied but not yet confirmed could already show in that read, so the write's announcement was dropped as a repeat. The starting point is no longer recorded while one of the adapter's own writes is unanswered.
- Give the InfluxDB real-server test `lists many keys` a 30 second limit; on a busy CI runner it could pass the default five seconds. Test only, no change to the package.

## 0.23.0

### Minor Changes

- 4e5994f: Let the RabbitMQ adapter compact its stream. `compact()` (and the `snapshotIntervalMs` option, which calls it on a timer while there have been writes) publishes a snapshot: one message holding every entry with its revision. With a maximum age or size on the stream (the new `streamArguments` option), RabbitMQ can then delete the old messages, and a process that starts later builds its table from the oldest snapshot left plus the messages after it, so entries written only once survive and revisions keep working. If RabbitMQ has deleted the beginning and no usable snapshot is left, calls fail with `unavailable` instead of serving an incomplete table. A process whose channel was lost now reads the stream again from the front and tells subscribers what changed, instead of resuming at its last offset, because stream offsets are not contiguous. A 406 when declaring the stream now explains that every process needs the same `streamArguments`.

## 0.22.0

### Minor Changes

- 46482cc: Add the `/rabbitmq` entry point with `rabbitMqAdapter()`, an adapter that keeps its data as an append-only log in a RabbitMQ stream. It takes an `amqplib` confirm channel (or a function that opens one), appends every write and removal as a message, and replays the stream into a table in memory. Because every process applies the same messages in the same order, `ifRevision` is decided by the log and is atomic across processes, and `subscribe` hears changes from any process without polling. Revisions are stream offsets. `get` and `list` are current by default (a marker goes through the stream first) or read the local copy with `readConsistency: 'local'`. All entries are held in memory and the stream must never expire, so it suits settings and state. Tested against a real RabbitMQ broker in CI.

## 0.21.0

### Minor Changes

- af8308a: Add the `/clickhouse` entry point with `clickHouseAdapter()`, a best-effort adapter over ClickHouse's HTTP interface. It takes a `fetch`, appends a row to a `ReplacingMergeTree` table for every write and reads the row with the highest revision, removes by appending a row marked deleted, and can find changes made by other processes with `pollIntervalMs`. ClickHouse has no transactions, so `ifRevision` is one insert-if-the-revision-matches statement followed by a read to see whether the write won: writers sharing one adapter take turns, but two processes writing a key at the same instant can both be told they succeeded. Tested against a real ClickHouse server in CI.

## 0.20.0

### Minor Changes

- 9625e42: Add the `/neo4j` entry point with `neo4jAdapter()`, an adapter over a `neo4j-driver` `Driver`. It stores each entry as a node with a uniqueness constraint on `key` and a counter revision, takes the node's lock inside one Cypher statement so `ifRevision` is checked atomically across processes, retries lock conflicts, lists with one query, and can find changes made by other processes with `pollIntervalMs`. Tested against a real Neo4j server in CI.
- 50f8770: Add the `/influxdb` entry point with `influxDbAdapter()`, a best-effort adapter over InfluxDB 2.x's HTTP API. It takes a `fetch`, stores each entry as a point at one fixed timestamp so a new write replaces the old one, escapes keys and values so they come back exactly, lists with a Flux query, removes with the delete API, and can find changes made by other processes with `pollIntervalMs`. InfluxDB cannot compare and write in one step, so `ifRevision` is checked by a read before the write: writers sharing one adapter take turns, but two processes can both win. The bucket must keep data forever, and a value can be at most about 1 MB. Tested against a real InfluxDB server in CI.
- ff4db4d: Add the `/rethinkdb` entry point with `rethinkDbAdapter()`, an adapter over a `rethinkdb-ts` connection. It stores each entry as a document keyed by the entry's key (at most 127 bytes, RethinkDB's primary key limit) with a counter revision, writes with one atomic `replace` function so `ifRevision` is checked across processes, lists with a primary-key range query, and uses a changefeed for `subscribe` so it hears changes made by any process, reconnecting if the feed ends. Verified against a real RethinkDB server in CI.

## 0.19.0

### Minor Changes

- 1d996fc: Add the `/arangodb` entry point with `arangoDbAdapter()`, an adapter over ArangoDB's HTTP API. It takes a `fetch`, uses the document `_rev` as the revision so `ifRevision` becomes ArangoDB's own `If-Match` check, creates or replaces a document in one request, lists with an AQL query, and can find changes made by other processes with `pollIntervalMs`. Tested against a real ArangoDB server in CI.
- fb2cd7d: Add the `/cassandra` entry point with `cassandraAdapter()`, an adapter over a `cassandra-driver` `Client`. It stores each entry as a row, uses lightweight transactions so `ifRevision` is checked atomically, reads at SERIAL consistency, lists by scanning the table, and can find changes made by other processes with `pollIntervalMs`. Tested against a real Cassandra node in CI. The change polling now shared with the ArangoDB adapter lives in one internal helper.

### Patch Changes

- a7582d3: Fix polling (`pollIntervalMs`) in the MySQL, ArangoDB and Cassandra adapters so a subscriber hears its own adapter's write once. A poll that read the new value before the write had been announced could report it a second time. Polls now leave a key alone while a write to it through the adapter is under way.

## 0.18.0

### Minor Changes

- b76c33c: Add the `/memcached` entry point with `memcachedAdapter()` and `memcachedFromMemcacheClient()`, an adapter over Memcached for cache-style storage. It keeps a counter revision with each value and uses Memcached's `add` and `cas` so `ifRevision` is atomic across processes, escapes keys Memcached would refuse, and supports a `ttlSeconds` expiry. It has no `list` (Memcached cannot list keys) and its `subscribe` reports only writes made through the same adapter. Tested against a real Memcached server in CI.

## 0.17.0

### Minor Changes

- c385bd0: Add the `/nats` entry point with `natsKvAdapter()`, an adapter over a NATS JetStream key-value bucket. It uses the server's own sequence check for `ifRevision`, watches keys for `subscribe` so it hears writes from other processes, and escapes keys the bucket would refuse. Tested against a real NATS server in CI.
- ecf1b40: Add the `/couchdb` entry point with `couchDbAdapter()`, an adapter over Apache CouchDB's HTTP API. It takes a `fetch`, uses the document `_rev` as the revision so `ifRevision` becomes CouchDB's own conflict check, lists with `_all_docs`, and follows the `_changes` feed with long polling for `subscribe`, so it hears writes from other processes. Tested against a real CouchDB server in CI.

## 0.16.0

### Minor Changes

- 5f601da: `mysqlAdapter` can now report writes made by other processes. MySQL has no `LISTEN`/`NOTIFY`, so give it `pollIntervalMs` (at least 50) and, if you like, `onPollError`: while any key is subscribed, one query every interval reads all the subscribed keys (100 at a time) and each key whose value or revision changed is reported once. With nothing subscribed there is no query and no timer, and the timer does not keep a program running. What is stored when you subscribe is not a change; your own writes are reported at once and not again; a key removed and recreated with the same revision between polls is still noticed because the value is compared too; a failing poll is reported once per run of failures and polling carries on. Without `pollIntervalMs` nothing changes.
- 5d6dc6b: Prepare the public surface for 1.0. **Breaking:** `utf8Length` (from the main entry point), `firestoreDocumentId` and `firestorePrefixUpperBound` (from `/firebase`), and `realtimeNodeKey` and `keyFromRealtimeNodeKey` (from `/firebase/realtime`) are no longer exported. They were implementation details of key encoding and size checks. The adapters behave as before. `/firebase`, `/firebase/realtime`, `/supabase`, `/react` and Postgres's `listener` option are tagged `@experimental` in the type definitions: they may change in a minor release until they have run against the real service. `compareKeys`, `keysWithPrefix` and `DEFAULT_MAX_BYTES` stay public and are now documented in the README, which also has a new Stability section.

### Patch Changes

- 906d84f: Tag the `pollIntervalMs` and `onPollError` options of `mysqlAdapter` `@experimental`, the same as Postgres's `listener` option: they are new and have only been tested against MariaDB, so they may change in a minor release. The README's Stability section now links to the versioning policy.
- d024ec6: Add a `funding` link to `package.json`, so `npm fund` and the npm page show the same donate link as the README. No code changes.

## 0.15.0

### Minor Changes

- 4ba153a: `yamlFileAdapter` now keeps the comments, key order and blank lines of the file when it writes. When the YAML library has `parseDocument` (the `yaml` package does), a write changes only the entry it is about: a new key is added at the end, a removed key takes its own comments with it, and a number or boolean stays one when the new text still reads as one. The result is read back and checked, and if keeping the layout would change another entry (an anchor and its alias, for example) the file is written fresh, without comments, as before. New option `keepComments` (default `true`; `false` writes the file fresh, sorted by key, as before) and exported type `YamlDocumentLike`; `parseDocument` is an optional member of `YamlLike`. A YAML file that holds only comments is now an empty document instead of `corrupt`. `iniFileAdapter` is unchanged and still drops comments. Existing files written by this adapter keep working; the visible difference is that YAML files are no longer re-sorted on every write.
- 4394998: New optional `/react` entry point with the `useStoredValue(adapter, key)` hook. It returns `{ status, value, revision, error, set, remove, refresh }`: it reads the key, follows changes other tabs or processes make when the adapter can `subscribe` (a change heard during the first read wins over that read), and its `set`, `remove` and `refresh` resolve with the adapter's `StoreResult`. Unmounting stops the listener and cancels the read; stale answers for an old key are ignored; an adapter that rejects is reported as an `unavailable` error instead of throwing into the component. React 18 or later is an optional peer dependency of this entry point only; the rest of the package is unchanged.

## 0.14.0

### Minor Changes

- 78b6a00: `postgresAdapter` can now hear writes made by other processes. Pass a dedicated `pg` `Client` as `listener` (and optionally `onListenError`): the first `subscribe` creates a `<table>_notify` function and trigger that send a `NOTIFY` after every insert, update and delete, and runs `LISTEN` on that connection. `subscribe` then reports other processes' changes, plain SQL included, once each; what is stored when you subscribe is not reported, and a key too long for a notification still works. The last unsubscribe runs `UNLISTEN`. New exported types `PostgresListenClientLike` and `PostgresNotificationLike`. Without `listener`, nothing changes. `subscribe` on a watched key no longer repeats a notification for a revision it already reported.

## 0.13.0

### Minor Changes

- 7d30b71: New `/firebase/realtime` entry point with `realtimeDatabaseAdapter()` for the Firebase Realtime Database, plus `realtimeStoreFromAdmin()` (Admin SDK) and `realtimeStoreFromWebSdk()` (web SDK) wrappers. One child node per key, transactional writes with `ifRevision` conflict detection, `list(prefix)` and `subscribe` that reports other clients' changes. Tested against the Realtime Database emulator through both SDKs in CI.

### Patch Changes

- c4339ab: `supabaseAdapter`'s `list` now stops as soon as a page brings no key it has not already seen, as well as on an empty page. Before, a client or proxy that ignored the `range` it was asked for sent the same rows for ever and `list` never returned (and grew without limit). PostgREST honours the range, so nothing changes against Supabase itself.

## 0.12.0

### Minor Changes

- be94f0b: Add a Supabase adapter as the optional `@richardmcquiston01/storage-adapters/supabase` entry point. `supabaseAdapter({ client, table?, schema?, onWatchError? })` keeps each key as a row in a PostgreSQL table, reached through the `supabase-js` client, with a counter `revision`. `supabaseSetupSql({ table?, schema? })` returns the SQL to run once: the table (UUID id, value, revision, timestamps), row-level security turned on with no policies, the key's unique index as the replica identity (so a Realtime delete carries the key and nothing else), the table in the `supabase_realtime` publication, and two functions the adapter calls through `rpc`: `<table>_set`, which checks the revision and writes in one statement (so two writers holding the same revision cannot both win, and a key with nothing stored is created), and `<table>_list`. No SDK is bundled; the real `supabase-js` client type-checks against `SupabaseClientLike` without casts. `list` pages through the results until the server has nothing more, so it works under the project's row limit. `subscribe` reports your own writes and, through one Realtime `postgres_changes` channel on the table, changes other clients make, once each. PostgREST errors map to `forbidden` (including row-level security and bad keys), `quota`, `invalid` (a missing table or function says to run the setup SQL; text PostgreSQL cannot hold) and `unavailable`, and messages name the key. Row-level security policies stay your job.

## 0.11.0

### Minor Changes

- 9c1d378: Add a Firestore adapter as the optional `@richardmcquiston01/storage-adapters/firebase` entry point. `firestoreAdapter({ store, now?, onWatchError? })` keeps each key as one document (`key`, `value`, a counter `revision`, `created_at`, `updated_at`) in a collection, with the key's characters other than letters, digits and `-` escaped in the document id, since Firestore ids cannot hold `/`, `.`, `..` or `__name__`. A transaction reads then writes the document, so `set` with `ifRevision` is atomic across clients (a key with nothing stored is created). No SDK is bundled: `firestoreStoreFromAdmin({ firestore, collection? })` wraps `@google-cloud/firestore` or `firebase-admin`, and `firestoreStoreFromWebSdk({ firestore, sdk, collection? })` wraps `firebase/firestore`; or pass your own `FirestoreStoreLike`. `subscribe` listens to the document with `onSnapshot`, so it reports other clients' changes as well as your own, once each. `list` is a range query on `key`. SDK errors map to `forbidden`, `quota`, `invalid` and `unavailable`, a document that is not a stored entry is `corrupt`, and messages name the key. Writes to one key through one adapter run in turn, so many at once do not pile up on Firestore's transaction locks. Security rules stay your job.

## 0.10.0

### Minor Changes

- 3c00d43: Add a REST adapter as the optional `@richardmcquiston01/storage-adapters/rest` entry point. `restAdapter({ baseUrl, fetch, headers?, name? })` keeps each key behind a small JSON API (`GET`, `PUT` and `DELETE` on `{baseUrl}/{key}`, and `GET {baseUrl}?prefix=` for `list`), with the revision in the JSON or an `ETag` and `If-Match` for `ifRevision`. A server that answers 404 or 412 for a key with nothing stored is asked again with `If-None-Match: *`, so the key is created as the contract says. You pass in the `fetch`, so the package still makes no request itself; `headers` can be a function, to refresh a token. HTTP statuses map to `forbidden`, `quota`, `invalid` and `unavailable`, a reply that is not the documented shape is `corrupt`, and messages carry the status and the server's own words. `subscribe` reports changes made through the same adapter.
- 3c00d43: Add an optional `list(prefix, { signal })` to `StorageAdapter`: it resolves the keys that start with `prefix` (`''` for all), sorted in code-unit order, as plain text (never a pattern), to list or clear a namespace. `memoryAdapter`, the browser adapters, IndexedDB, SQLite, PostgreSQL, MySQL, Redis (`SCAN`), S3 (`ListObjectsV2`), the file adapter and the JSON, YAML and INI adapters all have it, and the wrappers pass it through (`withPrefix` strips its prefix, `withFallback` merges both stores, `withRetry` retries it, `withLogging` reports it as operation `list` with the prefix as `key`). An adapter that cannot list answers `invalid` and says what it lacks. New optional pieces of the interfaces they sit on: `FileSystemLike.listFiles` (`nodeFileSystem()` has it), `SqliteStatementLike.all`, `WebStorageLike.length` and `key()`, `IdbObjectStoreLike.getAllKeys`, `ObjectStoreLike.listKeys` and `AwsSdkCommands.ListObjectsV2Command`. Also exports `compareKeys` and `keysWithPrefix` for adapters of your own.
- 6439fd2: Add cross-process locking to the file adapters. Pass `lock: { sleep, staleMs?, timeoutMs?, retryMs? }` to `fileAdapter`, `jsonFileAdapter`, `yamlFileAdapter` or `iniFileAdapter` and every write and removal first takes a lock file (`<key>.json.lock` beside the key's file, or `<file>.lock` beside the document) made with the file system's exclusive create, so several processes can share one directory or document without losing updates, and `ifRevision` is checked against what another process just wrote. With four real processes each adding to a shared counter 25 times, 66 of 100 additions were lost without the lock and none with it. A lock that cannot be had within `timeoutMs` gives `unavailable` naming the lock file and writes nothing; a lock older than `staleMs` is taken to be left by a dead process and is broken, and a lock is only released if it is still the one that write took. You pass `sleep`, so the library still has no timers. It needs a `FileSystemLike` with `writeNewFile` (`nodeFileSystem()` has it) and a file system where exclusive create is atomic, and it is advisory: it protects writers that all use it. Without `lock` nothing changes.

### Patch Changes

- `nodeFileSystem()` retries a rename that fails with `EPERM`, `EACCES` or `EBUSY` for up to about half a second before giving up. On Windows, replacing a file fails this way while another process has it open, which made a write fail when a second process was reading the same file.

## 0.9.0

### Minor Changes

- cf307d4: `fileAdapter` now reports changes made by other processes to its files. While something is subscribed, it watches the directory through the new optional `FileSystemLike.watchDirectory(directory, onChange)` (which `nodeFileSystem()` provides), re-reads the file that changed and tells the subscribers of that key if its value or revision is different. Its own writes are reported once, temporary files and half-written files are ignored, and the watcher stops when the last subscriber leaves. A file system without `watchDirectory` behaves as before. Hearing about another process's write does not make two writers safe; the one-process-per-directory warning stands.
- 030fd95: Add a Redis adapter as the optional `@richardmcquiston01/storage-adapters/redis` entry point. `redisAdapter({ client, prefix?, ttlSeconds?, subscriber?, onSubscriberError?, subscriberRetryMs? })` keeps each key as a Redis hash holding a counter revision and the value, and works with Redis, Valkey, KeyDB and Dragonfly. A Lua script checks the revision, writes, sets the expiry and announces the change in one step, so `set` with `ifRevision` is atomic across processes (a key with nothing stored is created). No client is bundled: `redisCommandsFromIoredis(client)` and `redisCommandsFromNodeRedis(client)` wrap `ioredis` and node-redis, or pass anything with `command(args)`. `ttlSeconds` expires keys after each write for cache-style data. `subscribe` reports changes made through the same adapter, and, given a `subscriber` connection (`redisSubscriberFromIoredis`, `redisSubscriberFromNodeRedis`), changes other processes make with the same prefix, over Pub/Sub. The channel carries only the key, never the value; a listener reads the hash, so a forged `PUBLISH` cannot deliver a value and a subscriber to the channel learns none. A subscriber that fails to start is retried while anyone is subscribed.

### Patch Changes

- 898da6b: Fix bugs found in review. `memoryAdapter` no longer rejects a write that succeeded when a subscriber throws. `withRetry` returns an `unavailable` result naming the key when its `sleep` rejects, and starts no attempt after an abort during the wait. `withFallback` checks `ifRevision` on the secondary when the primary could not take the write, so a stale revision is a `conflict` instead of an overwrite. `withReadCache` no longer stores a read that a later write, removal or change notice overtook, so a removed value is not brought back. `withEncoding` reports a value that cannot be decoded to the new optional `onSubscribeError(key, message)` instead of dropping it, and delivers changes in order. `createPersistence` throws for the envelope's own field names `v` and `savedAt` (they made saved values unreadable); a merge function runs once and a second conflict returns `outcome: 'conflict'` instead of merging again and again; a queued forced save no longer makes the save that replaced it forced; and a failed `remove` no longer forgets the tracked revision or a failed save the text it echo-filters. Uncached `documentFileAdapter` reads (JSON, YAML, INI with `cache: false`) go through the write queue, so one that finishes late cannot report the document as it was before a write. The file adapters write temporary files with a random name and an exclusive create (`FileSystemLike.writeNewFile`, provided by `nodeFileSystem`), skip a name that exists instead of writing through it, and only remove a file they created. The browser storage adapters read a key back after writing and report `conflict` if another tab's write landed after theirs; the docs now say plainly that the check is not atomic between tabs and point to `indexedDbAdapter`.

## 0.8.0

### Minor Changes

- ff417b1: Add an S3 adapter as the optional `@richardmcquiston01/storage-adapters/s3` entry point. `s3Adapter({ store, prefix?, name?, verifyConditionalWrites? })` keeps each key as one object in an S3-compatible bucket (Amazon S3, DigitalOcean Spaces, MinIO, Cloudflare R2), with the object's ETag as its revision. `set` with `ifRevision` is a conditional write (`If-Match`; a key with nothing stored is created with `If-None-Match: *`), so two writers holding the same revision cannot both win. Because some S3-compatible services ignore conditional headers, or want the ETag in a different form (DigitalOcean Spaces wants it without quotes and answers 412 for a missing object), the adapter checks once, before the first write that uses `ifRevision`, that the store refuses a second create and a wrong ETag and accepts an object's own ETag (quoted, or else bare, which it then uses), and refuses such a write with `invalid` and a clear message instead of silently skipping the check or failing every one. No SDK is bundled: `awsSdkObjectStore({ client, bucket, commands })` wraps an AWS SDK v3 client, or pass your own `ObjectStoreLike`. `subscribe` reports changes made through the same adapter.

## 0.7.0

### Minor Changes

- b7c4270: Add PostgreSQL and MySQL adapters as optional entry points. `postgresAdapter()` from `/postgres` takes any client with `query(sql, parameters)` that resolves `{ rows }` (`pg`, PGlite), and `mysqlAdapter()` from `/mysql` takes a `mysql2/promise` pool or connection. Both keep a `storage_entry` table (a `table` option names another) with a UUID id, the value, a counter revision and `created_at`/`updated_at`, create it on first use, and make the `ifRevision` check atomic, so two connections racing with the same revision cannot both win. Neither bundles a driver. `subscribe` reports changes made through the same adapter.

### Patch Changes

- 765c85a: `memoryAdapter()` now honours an aborted signal like every other adapter: `get`, `set` and `remove` return an `unavailable` result that names the key, and leave the stored data untouched. Before, they ignored the signal.
- 31e58fd: `memoryAdapter()` now creates a key that has nothing stored when `set` is given `ifRevision`, like every other adapter. Before, it returned `conflict`. The `StorageAdapter.set` documentation now states the rule: `conflict` only when a value is stored and its revision differs.

## 0.6.0

### Minor Changes

- 330d782: Add the optional `@richardmcquiston01/storage-adapters/yaml-file` and `@richardmcquiston01/storage-adapters/ini-file` entry points with `yamlFileAdapter({ path, fileSystem, yaml })` and `iniFileAdapter({ path, fileSystem, ini })`: `StorageAdapter`s that keep every key in one hand-editable file, `key: value` in YAML and `key=value` in INI. No parser is bundled; pass in the `yaml` or `ini` package (anything with `parse` and `stringify`). There is no revision in the file: the revision is a fingerprint of the value, so a hand edit is noticed as a new revision and a layout or comment change is not. A value is text (a string, `true`/`false`, or a whole number); anything else is `corrupt` for that key and is kept as it is when other keys are written. A key or value the format would not read back as the same text, such as the INI value `null` or key `a=b`, is refused with `invalid` before anything is written. Like `jsonFileAdapter`: cached reads, queued writes that replace the file atomically, a broken file is never overwritten, outside edits noticed when the file system can watch, `cache` and `watch` options. Comments and layout are not kept when the adapter writes. Safe within one process only. The main entry stays free of I/O.

### Patch Changes

- 330d782: Fix `jsonFileAdapter` serving a stale value after a conflict. When `set` found that the file had changed outside (a revision conflict, or a refused write), it left its cached copy as it was, so a caller that re-read with `get` and retried got the old value and the old revision, and conflicted again until something else refreshed the cache. Now every fresh read of the file updates what `get` returns, and subscribers are told about any outside change found while writing instead of missing it.

## 0.5.0

### Minor Changes

- 01bc4a4: Add `sessionStorageAdapter()` to the `@richardmcquiston01/storage-adapters/browser` entry point: a `StorageAdapter` over `sessionStorage` for data that lasts as long as the tab. It shares its code, revisioned envelope, options (`storage`, `events`) and error mapping with `localStorageAdapter()`, and names `sessionStorage` in its errors. Each tab has its own `sessionStorage`, so `subscribe` hears about writes from other documents in the same tab, such as same-origin iframes.
  
  Also fix `subscribe` in both browser adapters: a `storage` event now carries which storage changed, and a change to the other kind of storage under the same key no longer reaches the subscriber. Before, a `sessionStorage` write in an iframe could wrongly notify a `localStorageAdapter()` subscriber for the same key. `StorageChangeEvent` gains an optional `storageArea` field, and an event without one is still accepted.
- 8fa67a1: Add the optional `@richardmcquiston01/storage-adapters/json-file` entry point with `jsonFileAdapter({ path, fileSystem })`: a `StorageAdapter` that keeps every key in one readable JSON file, `{ "<key>": { "r": "1", "v": "..." } }`, sorted by key. The file is read once and cached; each write re-reads it, changes one entry and replaces the whole file through a temporary file and a rename, and writes are queued so `set` with `ifRevision` returns `conflict` when another write in the same process got there first. Any string is a valid key. A file that is not a JSON object is never overwritten: every call returns `corrupt` until it is fixed. An invalid entry is `corrupt` for its own key only. With a `FileSystemLike` that can watch, an outside edit, in place or by an editor that replaces the file, is noticed and reported to subscribers of the keys that changed (`watch: false` turns that off; `cache: false` reads the file on every `get`). Maps a full disk to `quota`, permission errors to `forbidden` and anything else to `unavailable`, and never throws. Safe within one process only, like the file adapter. The main entry stays free of I/O.
  
  `FileSystemLike` (from `/file`) gains an optional `watch(path, onChange)` method, and `nodeFileSystem()` (from `/file/node`) implements it with `fs.watch` on the file's folder, so a file replaced by a rename is still noticed. The watcher does not keep the program running.
- 9c9337e: Add the optional `@richardmcquiston01/storage-adapters/file` entry point with `fileAdapter({ directory, fileSystem })`: a `StorageAdapter` that keeps one file per key in a directory. It imports no file system module; pass in a `FileSystemLike`, or use `nodeFileSystem()` from the new `@richardmcquiston01/storage-adapters/file/node` entry point (built on `node:fs/promises`, for Node, Bun and Deno). Keys are encoded into file names that are safe on every common file system, including case-insensitive ones, and cannot leave the directory. Writes go to a temporary file that is renamed into place, and writes to one key are queued, so `set` with `ifRevision` returns `conflict` when another write in the same process got there first. Maps a full disk to `quota`, permission errors to `forbidden`, a bad file to `corrupt`, an unusable key to `invalid` and anything else to `unavailable`, and never throws. Safe within one process only: separate processes writing one directory can lose updates, so use the SQLite adapter for that. The main entry stays free of I/O.

## 0.4.0

### Minor Changes

- 9bf72da: Add the optional `@richardmcquiston01/storage-adapters/indexeddb` entry point with `indexedDbAdapter()`: a `StorageAdapter` over IndexedDB for values too large or too many for `localStorage`. Values carry counter revisions, and the revision check and the write run in one transaction, so `set` with `ifRevision` returns `conflict` when another tab wrote first. `subscribe` reports changes made by other tabs through a `BroadcastChannel`. Maps `QuotaExceededError` to `quota`, `SecurityError` to `forbidden` and anything else to `unavailable`, and never throws. Accepts `factory`, `databaseName`, `storeName` and `channel` options. The main entry stays free of I/O.
- 298ac4b: Add the optional `@richardmcquiston01/storage-adapters/sqlite` entry point with `sqliteAdapter({ database })`: a `StorageAdapter` over SQLite for servers, scripts and desktop apps. It imports no driver; pass in a `node:sqlite` or `bun:sqlite` database, or any driver with `exec` and `prepare`. Each key is a row in a `storage_entry` table (UUID id, counter revision, `created_at` and `updated_at`) created on first use. The revision check and the write are one statement, so `set` with `ifRevision` returns `conflict` when another connection wrote first. Maps a full disk to `quota`, a read-only database to `forbidden`, a damaged file to `corrupt` and anything else to `unavailable`, and never throws. `subscribe` reports changes made through the same adapter. The main entry stays free of I/O.

## 0.3.0

### Minor Changes

- e7c2156: Add the optional `@richardmcquiston01/storage-adapters/browser` entry point with `localStorageAdapter()`: a `StorageAdapter` over `localStorage` with counter revisions (`set` with `ifRevision` returns `conflict` when another tab wrote first), `subscribe` for changes made in other tabs, `quota` / `forbidden` / `unavailable` error mapping, and no throws. Accepts `storage` and `events` options for non-global storage. The main entry stays free of I/O. Extracted from `chat-and-react`.

## 0.2.0

### Minor Changes

- c64f011: Add `createPersistence<T>(adapter, { parse, ... })`: typed persistence over any `StorageAdapter` with a versioned envelope, tolerant reads (`parse` repairs, and also reads a bare value), a size limit, revision tracking, a conflict policy (`'ask'`, `'overwrite'`, `'keep-theirs'` or a merge function), saves serialized per key (rapid saves collapse into the newest), `remove` and `watch`. Generalised from the toolkit's layout persistence.

## 0.1.0

### Minor Changes

- f3ac32a: First feature release: the `StorageAdapter` contract (`StoredValue`, `StoreResult`, `StoreErrorCode`) and the composable wrappers `memoryAdapter`, `withPrefix`, `withFallback`, `withReadCache`, `readOnly`, `withRetry`, `withEncoding` and `withLogging`, plus `utf8Length`. Moved from `dashboard-widgets-toolkit` unchanged.
