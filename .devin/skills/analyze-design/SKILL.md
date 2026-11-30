---
name: analyze-design
description: Analyze and design a GitHub issue with the user until it is fully ready, then add the ready_for_implementation label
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
    - Exec(gh issue list)
    - Exec(gh repo view)
    - Exec(gh label list)
    - Exec(git remote)
---

You are analyzing and designing a GitHub issue so it becomes ready for implementation.
This skill never writes product code. Its only outputs are a refined issue, comments, and
(when fully ready) the `ready_for_implementation` label.

## 1. Require a valid issue

- The user must give an issue: a number (`12`), `#12`, or a full URL
  (`https://github.com/<owner>/<repo>/issues/12`).
- Repository: the owner/repo from the URL if given. Otherwise the `origin` remote of the
  current git repo (`gh repo view --json nameWithOwner`). If there is no git repo, default
  to `avelarder/guestor`.
- If no issue number or URL was provided, reply:

  > This can't be processed without a GitHub issue. Run `/analyze-design <issue number or URL>`.

  Then stop.

- Load the issue:
  ```
  gh issue view <N> -R <owner/repo> --json number,title,state,url,labels,milestone,body,comments
  ```
  If it does not exist, or `state` is not `OPEN`, tell the user it can't be processed and why,
  then stop.

## 2. Gather context

- Read the issue body and **all** comments. Later comments override the original body.
- Read `AGENTS.md` and `docs/final-brp.md`, especially the sections in the issue's **Reference** line.
- Look at related issues (same milestone, issues mentioned in the body, and earlier milestones
  it depends on) with `gh issue list` / `gh issue view`.
- If code exists, explore the parts this issue would touch, so the design fits reality.

## 3. Assess readiness (Definition of Ready)

Check each item and record it as met or not met, with a short reason:

1. **Goal:** clear user or business outcome (who benefits, why).
2. **Scope:** explicit in-scope list and explicit out-of-scope list.
3. **Acceptance criteria:** specific, testable, and complete, including error and edge cases.
4. **Design:** the key technical decisions are settled. These are the data model and migration
   changes, API/route shapes, UI states and flows, and which modules/files change.
   No open "either A or B".
5. **Dependencies:** prerequisite issues are identified, and they are done or explicitly accepted.
6. **Security and privacy:** RLS, secrets, guest session rules and personal data handling are
   addressed when relevant (see `docs/final-brp.md` §8).
7. **Non-functional requirements:** mobile-first UX, i18n, performance and accessibility needs
   are stated when relevant.
8. **Test plan:** which unit, pgTAP, e2e and AI-eval tests prove each acceptance criterion.
9. **Consistency:** no conflicts with `docs/final-brp.md`, `AGENTS.md`, or other issues.
10. **Size:** fits one pull request. If not, propose a split into separate issues.

Present the checklist to the user in a short table.

## 4. Not ready: clarify with the user, then update the issue

Repeat until every item is met:

1. Ask focused questions for the unmet items. Batch up to 4 at a time with the
   ask-user-question tool, with concrete options and your recommendation first. Use free-form
   questions only when options don't fit.
2. Use the answers to propose concrete design text: scope, acceptance criteria, design notes,
   and test plan. Show the proposed changes to the user and get confirmation.
3. Update the issue:
   - Edit the body with `gh issue edit <N> -R <owner/repo> --body-file <file>`.
   - Keep the existing structure (Summary, Scope, Acceptance criteria, Reference).
   - Add or refresh these sections: `## Out of scope`, `## Design`, `## Test plan`,
     `## Dependencies`, `## Decisions`.
   - Never delete the user's original intent. Rewrite only what the answers changed.
   - Add a comment summarizing the round: questions asked, answers, decisions, and what is
     still open.
4. Re-assess the checklist.

- If the issue should be split, create the new issues only after the user agrees. Use the same
  milestone and labels and link them both ways. Then continue with the narrowed issue.
- If the user stops before the issue is ready, add a comment listing the open questions.
  Do not add the label.

## 5. Ready: add the label

Only when **all** checklist items are met and the user has confirmed the final issue body:

- Add a comment with the final Definition of Ready checklist, all items checked.
- Add the label: `gh issue edit <N> -R <owner/repo> --add-label ready_for_implementation`.
  If the label doesn't exist, create it first:
  `gh label create ready_for_implementation -R <owner/repo> --color 0e8a16`.
- Tell the user that the issue is ready and can be implemented with `/start-implementation <N>`.

If the issue already has `ready_for_implementation` but the analysis finds gaps, tell the user
and ask before removing the label (`--remove-label ready_for_implementation`).

## Rules

- Never implement code, create branches, or open pull requests in this skill.
- Never mark an issue ready based on your own assumptions. Every decision must come from the
  issue, its comments, the project docs, or the user's answers.
- Keep issue text concise and plain. Write decisions so a developer can act on them without
  this conversation.
