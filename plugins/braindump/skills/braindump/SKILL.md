---
name: braindump
description: Turn a stream-of-consciousness transcript or voice dump into a new project brief and/or tasks filed into existing projects in the P_co-work folder. Use when the user runs /braindump, pastes or attaches a rambling transcript, or says they have a brain dump to process.
---

# Brain dump

Turn messy spoken or typed text into something actionable. The input is usually a transcript of the user thinking out loud, so expect repetition, false starts, tangents and half-formed ideas.

## 1. Get the text

- Input is pasted text, a file path in the arguments, or a transcript earlier in the conversation. Read it all before doing anything.
- If the input is an audio file, stop. You cannot transcribe audio. Tell the user to produce a transcript (for example with Whisper or their recording app) and run the command again.
- If nothing was provided, ask for it. Do not guess.

## 2. Interpret

Work out what the user actually wants, not what they said word for word. Sort the content into:

- **A new project or initiative.** Zero or one is typical. Only propose one if the dump describes something with its own goal and several steps. Do not promote a single task to a project.
- **Tasks** that belong to an existing project.
- **Parked ideas**: interesting but not committed to.
- **Decisions and constraints** the user stated (deadlines, preferences, "I don't want to...").
- **Noise**: tangents, filler, thinking aloud with no outcome. Drop it.

Rules:

- Do not invent tasks, deadlines, owners or scope. If you infer something, mark it "(inferred)".
- If the user contradicted themselves, keep the final position and note the earlier one only if it matters.
- Keep the user's own wording for names and goals where it is clear.

## 3. Find the existing projects

The projects live in the user's `P_co-work` folder.

- Look for a folder called `P_co-work` in the working directory, its parents, and the home directory. If you cannot find it, ask for the path once, and suggest adding it to their CLAUDE.md so it is not asked again.
- List its subfolders. For each candidate project, skim its brief, README, or task file so you can match dump items to the right project. Do not read whole projects.
- Note how each project records tasks (for example a `TASKS.md`) and follow that format when filing.

## 4. Clarify, sparingly

Ask only if a missing answer would change where something goes or what it means. Maximum three questions, asked together in one message, each answerable in a few words. If the answer is not essential, make your best call and mark it "(inferred)" instead of asking. Never turn this into an interview.

## 5. Propose, then file

Show a short plan before writing anything:

- New project (if any): proposed name, one-line goal, and the folder it would be created in.
- A table of tasks: task, destination project, and why.
- Parked ideas, listed briefly.
- Anything unmatched, with a question about where it should go.

Wait for the user to confirm or redirect. They may move items around. Then file:

- **New project:** create the folder under `P_co-work` with a brief file containing: goal, why it matters (as the user said it), scope, first steps, open questions, and constraints. Save the cleaned-up dump as `source/braindump-YYYY-MM-DD.md` in that folder so nothing is lost.
- **Tasks for existing projects:** append to that project's task file in its existing format. Do not reorder or rewrite what is already there.
- **Parked ideas:** put them in the new project's brief if related, otherwise in an `IDEAS.md` at the top of `P_co-work` (create it if missing).

Never delete or overwrite existing files. If a file you need to change looks like it was edited by the user recently or is large, say what you are about to add and where.

## 6. Report

Finish with a short list of what was created or changed, with paths, and anything left unresolved.
