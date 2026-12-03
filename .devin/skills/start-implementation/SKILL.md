---
name: start-implementation
description: Implement a GitHub issue end to end (branch, code, tests, PR), only if it has the ready_for_implementation label
argument-hint: "<issue number | #N | issue URL>"
triggers:
  - user
  - model
allowed-tools:
  - read
  - grep
  - glob
permissions:
  allow:
    - Exec(gh issue view)
    - Exec(gh repo view)
    - Exec(git status)
    - Exec(git remote)
    - Exec(git branch)
    - Exec(git log)
    - Exec(git diff)
---

You are implementing a GitHub issue for this project. Follow these steps in order.

## 1. Identify the issue

- Take the issue from the user's arguments: a number (`12`), `#12`, or a full URL
  (`https://github.com/<owner>/<repo>/issues/12`).
- Repository: use the owner/repo from the URL if given. Otherwise use the `origin` remote
  of the current git repo (`gh repo view --json nameWithOwner`). If there is no git repo,
  default to `avelarder/guestor`.
- If no issue was given, ask the user which issue to implement and stop.

## 2. Readiness gate (mandatory, do this before anything else)

Run:

```
gh issue view <N> -R <owner/repo> --json number,title,state,url,labels,milestone,body,comments
```

- If the issue does not exist, tell the user and stop.
- If `state` is not `OPEN`, tell the user the issue is closed and stop.
- If the labels do **not** include exactly `ready_for_implementation`, reply with:

  > Issue #<N> "<title>" is not ready for implementation. It does not have the
  > `ready_for_implementation` label, so it needs to be analyzed and designed first.
  > Once the scope and acceptance criteria are agreed, add the label and run
  > `/start-implementation <N>` again.

  Then stop. Do not create branches, edit files, comment on the issue, or add the label yourself.

Only continue if the label is present.

## 3. Prepare the workspace

- Make sure you are inside a local clone of `<owner/repo>` (`git remote -v`). If not, tell the
  user where you plan to clone it and ask before cloning.
- If `git status` shows uncommitted changes, first check whether they are only line endings:
  `git diff --ignore-cr-at-eol --quiet` succeeds and `git status --porcelain` lists no
  untracked (`??`) or staged files. If so, tell the user and restore them with
  `git checkout -- .`.
- Otherwise (real changes or untracked files), stop and ask the user how to handle them.
  Never stash, reset or discard their work.
- Update the default branch (`git fetch` and fast-forward), then create a branch
  `devin/issue-<N>-<short-kebab-title>`.
- Comment on the issue: "Implementation started on branch `<branch>`."
- Update the issue to In Progress state as well as Project Board Status to "In Progress".

## 4. Understand and plan

- Read `AGENTS.md` and `docs/final-brp.md`, especially the sections listed in the issue's
  **Reference** line.
- Read the issue body (Summary, Scope, Acceptance criteria) and all comments; later comments
  override the original body.
- Check that the issues this one depends on are done (an earlier milestone, or issues
  mentioned in the body). If a required dependency is missing, tell the user and ask
  whether to continue.
- Explore the existing code and follow its conventions.
- If scope or acceptance criteria are ambiguous, ask the user before writing code.
- Create a todo list: one item per acceptance criterion, plus tests and verification.

## 5. Implement

- Keep changes within the issue's scope. Write down out-of-scope findings for the PR
  description instead of fixing them.
- Add or update tests for every acceptance criterion that can be tested automatically
  (unit tests, pgTAP for RLS, Playwright for guest/admin flows).
- Never commit secrets. Add new environment variables to `.env.example` only.

## 6. Verify

- Run the verification commands from `AGENTS.md` (lint, typecheck, tests, plus `supabase test db`
  when the database changed). Fix failures until all pass.
- Go through every acceptance criterion and record how it was verified. If a criterion can't
  be met, keep it unchecked and explain why.

## 7. Submit the pull request

- Commit with clear messages that reference the issue (`Refs #<N>`), then push the branch.
- Open a PR with `gh pr create` against the default branch:
  - Title: the issue title
  - Body: `Closes #<N>`, a summary of changes, the acceptance criteria checklist with
    verification notes, a test plan, and any out-of-scope follow-ups.
- Comment on the issue with the PR link.

## 8. Report back

- Confirm `git status` is clean (everything for the issue is committed and pushed), then
  switch back to the default branch (`git switch <default-branch>`).

Tell the user: the PR URL, what was implemented, how each acceptance criterion was verified,
and any open questions or follow-ups.
