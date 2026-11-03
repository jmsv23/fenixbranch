---
title: Git Worktree Pairing
description: Give each git worktree its own isolated copy-on-write Postgres branch.
---

Pair each git worktree with its own isolated database branch, so work in one
worktree never touches another's data.

```bash
# create an isolated worktree and a matching DB branch
git worktree add ../wt-x -b x
fenixbranch branch myapp x

# write the branch's direct URL into the worktree's .env as DATABASE_URL
fenixbranch url myapp x
# -> copy the direct URL into ../wt-x/.env, e.g.:
#    DATABASE_URL=postgres://postgres:postgres@localhost:<port>/postgres
```

When you are done with the worktree, remove the branch:

```bash
fenixbranch rm myapp x
```

Use the **direct URL** (`postgres://postgres:postgres@localhost:<port>/postgres`)
for `DATABASE_URL` — it always works locally without any DNS setup.
