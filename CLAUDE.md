## Korean Encoding and Grammar Guidelines

- Use UTF-8 by default for all files and explicitly specify `encoding="utf-8"` for Python file I/O. Prevent Korean text corruption in Windows consoles, logs, and CSV files; use `utf-8-sig` for CSV when necessary.
- Never convert encodings arbitrarily or guess corrupted text. Verify the original encoding and root cause before fixing, then re-read modified files to confirm correct rendering.
- Ensure natural Korean grammar and spelling in comments, documentation, README files, UI text, and error messages while preserving existing terminology, meaning, and code behavior.
- Run available tests and linters after changes. Distinguish verified facts from assumptions and communicate with the user clearly and concisely in Korean.

## Caveman and Ponytail Usage

- Independently assess whether Caveman or Ponytail is appropriate for each task and use them when necessary.
- Select the most suitable option based on task complexity and requirements. Do not invoke either unnecessarily.

## Docker Prohibition

- Never use Docker, Docker Compose, or any Docker-based runtime environment.
- Do not create Docker-related files such as `Dockerfile`, `compose.yml`, or `docker-compose.yml`, or suggest Docker-based solutions.
- Do not execute or modify existing Docker configurations unless explicitly requested by the user.
- Prefer installing services and runtimes directly on the host OS or using the project's existing non-Docker setup.

## Timezone Configuration

- Handle all application dates and times using KST (`Asia/Seoul`), independently of the system timezone.
- Ensure consistent timezone handling across storage, calculations, and display, performing explicit conversions when necessary.
- Do not unnecessarily display `KST` or `Asia/Seoul` in the UI. Show timezone labels only when relevant or necessary for clarity.

## Codex Development Map Management

- Before starting work, read the **Development Map** section in the project's root `AGENTS.md` to understand the project's structure, data flow, and constraints.
- After completing **all user-requested tasks and passing tests and validation**, update the Development Map **as the final work step**. Skip the update if there are no structural or design changes.
- Preserve all other existing instructions in `AGENTS.md`. Create the section if it does not exist.

### What the Development Map is
- A **structural map**, not documentation. It shows *where things are* and *how they connect*, so future work can find the right place quickly.
- It does not explain how code works internally. Details belong in the code, comments, or separate docs.

### Format rules
- **Directory tree**: Show key folders and files only, with a one-line role next to each (max ~10 words). Omit trivial files (configs, assets, tests) unless they matter structurally.
- **Flow**: Show the main data or request flow with arrows (`A → B → C`), not paragraphs.
- **Dependencies**: List only core external libraries/services and what they are used for, one line each.
- **Decisions & constraints**: Bullet points only, one line each. Include only rules future work must not break.
- No full sentences of explanation, no history or changelogs, no code snippets.
- Keep the whole section short enough to scan in under a minute (aim for ~60 lines max). When it grows, merge or remove lines instead of adding more.

### Template
```
## Development Map

### Structure
src/
├─ api/          # HTTP routes, request validation
├─ services/     # Business logic
├─ db/           # Schema, queries
└─ utils/        # Shared helpers

### Flow
Request → api/ → services/ → db/ → Response

### Dependencies
- Prisma: DB access
- Redis: Session cache

### Decisions & Constraints
- Services never import from api/
- All DB access goes through db/
```

## Git Commit Rules

- After completing changes, run tests and validation. If successful, review `git status` and `git diff`, then create separate commits by feature or concern with concise, descriptive Korean commit messages.
- Never commit pre-existing changes or user-owned work without permission. Inform the user if changes cannot be safely separated.
- After committing, verify the working tree status and report commit hashes and messages. Never run `git push`, force-push, or merge branches unless explicitly requested, except for the pushes listed in **Release Rules**. Always honor requests not to commit.

## Release Rules

- After every change that affects the app, and once all tests and validation pass, raise the version and publish an update release without asking again. Changes to documentation or rules only are pushed to `main` without a release.
- This is standing permission to push commits to `main` and to push new `v*` tags. It does not cover force-pushing, moving or deleting tags, or touching other branches.
- Raise the patch version by default (`0.1.0` → `0.1.1`). Raise the minor version for large new features.
- Release steps:
  1. Set the same version in `package.json` and `Cargo.toml`, and update both lock files.
  2. Rewrite `updates/notes.md` in Korean with what changed in this version.
  3. Commit, push `main`, then push the tag `vX.Y.Z`. GitHub Actions builds and publishes the release.
  4. After the release is published, run `npm run release:sign`, then commit and push `updates/latest.json`. Existing users receive the update only after this step.
  5. Confirm that the published `updates/latest.json` shows the new version, then report the release link.
- If a release build fails, fix the cause and release the next patch version. Never reuse a published tag.
- Never upload the signing key to the repository or CI, and never print its contents.

## Final Instructions

- Do not start or run the development server after completing all tasks.
- Instead, provide the commands and instructions necessary for the user to start the development server manually.