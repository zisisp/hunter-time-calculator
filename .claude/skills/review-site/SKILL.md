---
name: review-site
description: The weekly review of Monster Hunter Now Helper. Has the site-reviewer agent go through the live site, checks each finding again, and files only what is true, new and useful as issues on the private board. Use for the scheduled weekly review, or when Zed asks for a review of the site.
---

# The weekly review

The `site-reviewer` agent looks for findings. You decide which of them become issues on the private board, `zisisp/mhn-helper-board`. Zed wants no duplicates, only things that make sense, and nothing filed just to file something. A week without an issue is a good week.

Zed alone chooses what goes ahead. The review changes no code, opens no pull request, and writes nothing on the public board, `zisisp/mhn-helper-forum`.

## 1. Know what is known

With `P=repos/zisisp/mhn-helper-forum` and `B=repos/zisisp/mhn-helper-board`, check that `gh api $B --jq .private` says `true`. If not, or if the board cannot be read, file nothing and tell Zed. Then read, with further pages while one is full:

- `gh api "$B/issues?state=all&per_page=100"`, titles and texts, closed and `declined` too, and the comments of the ones that come near a finding
- `gh api "$P/issues?state=all&per_page=100"` and `gh api "$P/discussions?per_page=100"`
- `gh api "repos/zisisp/hunter-time-calculator/pulls?state=all&sort=updated&direction=desc&per_page=50"`, for what was just changed or is being worked on
- The project's memory, if you have it: Zed's decisions, and the note `site-review.md` with what earlier reviews sampled and dropped

## 2. Review

Start the `site-reviewer` agent once. Give it the date of the last review, the posts read then, the list of known issues as one line each, the dropped findings, and what to go deeper into this week: two or three weapon types, monsters and offers that earlier reviews did not sample. If you cannot start agents, follow `.claude/agents/site-reviewer.md` yourself.

## 3. Doubt every finding

The agent's word is not proof. For each finding, yourself:

1. **See it.** Repeat the steps on the live site, or open the official page and read the words. Not seen: drop it.
2. **Search for it again**, by what the player sees and by the file it is in. Two issues with one cause are one issue.
   - Open: if you have new evidence, add it as one comment. Otherwise nothing.
   - Closed as done, and it is back: reopen it with the new evidence. No second issue.
   - `declined`: leave it, unless the reason Zed gave no longer holds. Then add one comment and name it in the report. Do not reopen it.
   - In a visitor's post that the daily refinement has not copied yet: leave it to the refinement.
3. **Ask whether Zed would thank you for it.** If the honest answer is "perhaps", drop it. When a finding rests on how a weapon plays, ask that weapon's expert agent.

At most three suggestions a week. Bugs have no limit, because each one was seen.

## 4. File it

One issue each, in English:

- **Title**: what the player sees.
- **Text**: what is wrong or missing; the steps or the official link as evidence; what it costs the player; the cause with file and line; then your recommendation as the daily refinement writes it: **do it** or **leave it**, why, the size, and one or two ways to solve it with the one you would choose. End with `Found by the weekly review, <date>.`
- **Labels**: `proposed`, and one for the type, one that begins with `area:` and one that begins with `section:`. Use the ones the board has (`gh api "$B/labels?per_page=100" --jq '.[].name'`) and create none.

`proposed` and not `new`, because you have judged it and you report it yourself. The daily refinement takes up only `new`, so Zed is asked once.

Read the board once more just before the first issue: another agent may have filed in the meantime.

## 5. Report and remember

Write to Zed in Greek, most important first, at most five items with a link each: what the player sees, your recommendation and how you would solve it. If there are more, say how many. Nothing filed: one line that the review ran and found nothing worth an issue.

In the project's memory, keep `site-review.md` short: the date, the news posts read, the weapons, monsters and offers sampled, and each dropped finding in one line with the reason, so that it does not come back every week.

When Zed answers, go on with "Zed decides" in `.claude/skills/refine-board/SKILL.md`.
