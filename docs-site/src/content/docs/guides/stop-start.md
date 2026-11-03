---
title: Stop / Start Branches
description: Reclaim compute resources without losing a branch's data.
---

To free up resources used by a branch's compute container without losing its data,
stop it. Restart it later exactly where it left off.

```bash
# stop a branch's compute (data is preserved)
fenixbranch stop myapp feature-x

# restart it when you need it again
fenixbranch start myapp feature-x
```

Stopping a branch tears down its compute container but keeps the branch's data in
storage. Starting respawns the compute and re-publishes its direct port.
