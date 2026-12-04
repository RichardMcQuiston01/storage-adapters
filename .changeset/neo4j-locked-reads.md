---
'@richardmcquiston01/storage-adapters': patch
---

Fix lost updates in the `/neo4j` adapter when several writers share a key. A read could come back with the value of one version of a node and the revision of the next, because Neo4j does not lock a node for reading and applies a write to a node's properties in more than one step. A writer that trusted that pair then wrote with a revision that matched, so its `set` succeeded and overwrote an update with the same text (in a test with six writers counting together, about one round in nine ended one short). Reads of a key (`get`, and the reads behind change polling) now take the node's lock like writes do, so they wait for a write in progress and never see half of one. They run in a write session instead of a read session, so on a cluster they go to the leader. `list` is unchanged. No stored data changes. Anyone using `/neo4j` with `ifRevision` from more than one process should update.
