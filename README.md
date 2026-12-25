# QA Hub for Claude Code

Claude writes Playwright tests while it builds your app — a website, its API, or a mobile app (Android, iPhone) —
and sends them to your company's QA Hub, where anyone can run them, see results and get reports. **It needs a QA Hub API key** — without
a valid key and an active plan, the plugin does nothing.

## Install

Needs **Node.js 18 or newer** on the computer (`node --version`). Inside Claude Code:

```
/plugin marketplace add Antu7/qa-hub-plugin
/plugin install qahub@qahub
```

**Updates are automatic** (0.12.4): at every session start the plugin switches on Claude Code's auto-update for itself (`/plugin` → **Marketplaces** → **qahub**), and when a newer version is already out it installs it in the background — restart Claude Code to load it. Connecting a computer with Hydra (`qahub`) does the same. If an update fails, Claude says so at the next session start, with the commands to run by hand: `claude plugin marketplace update qahub`, then `claude plugin update qahub@qahub`, then restart Claude Code. A company admin can also enforce it for everyone with managed settings: `"extraKnownMarketplaces": { "qahub": { "source": { "source": "github", "repo": "Antu7/qa-hub-plugin" }, "autoUpdate": true } }`.

Developing the plugin itself: `claude plugin marketplace add /path/to/this/folder` instead (the folder is its own marketplace).

Claude Code asks for:

- **QA Hub API key** — from QA Hub → *Account → API keys*. Claude Code keeps it as a secret setting (the system keychain on macOS), never in your project's files.
- **QA Hub address** — the address you open QA Hub at (QA Hub's *Claude setup* card shows it). Leave the default for `https://qahub.sdsmanager.com`.

Then, in your app's folder:

```
/qahub:connect <your-project>
```

This writes `qahub.json` (`{ "project": "<your-project>" }`) — commit it; it holds no secret.

Changing the key later: `/plugin` → **qahub** → configure.

## How the key is checked

| When | What happens |
|---|---|
| Every session start | The key is checked with QA Hub (`GET /api/v1/me`). Claude is told *connected as …, plan active until …* — or exactly what's wrong. A session is never blocked when QA Hub is down. |
| Every tool call | Checked again (at most once a minute, `qahub_status` always). A revoked key or an ended plan stops work within a minute. |
| Every request on the server | QA Hub itself refuses a missing, wrong or revoked key (401), an ended plan (402) and a role that may not push (403). **This is the real gate** — the plugin's checks are there to say it clearly. |

The key travels only in the `Authorization` header, only to the configured QA Hub, never through a
redirect, and never over plain `http` except to this computer or the office network (`localhost`, `*.local`, `10.*`, `172.16–31.*`, `192.168.*`).

## What it can do

- `qahub_status` — who you are, your plan, your company's projects, which project this folder sends to
- `qahub_link` — link this folder to a project
- `qahub_gaps` — what to test next: untested areas, failing tests
- `qahub_design` — one module's behaviours (what a user can do there) with how far each is proven, and QA Hub's guide for testing each kind
- `qahub_plan` — test cases in plain words (steps with expected results, type, priority, preconditions, what they cover) before any code; reviewed by a person or QA Hub Bot when the project asks for it
- `qahub_project` — the project's structure: the module tree (with addresses), hand-picked sets, every test (in a big project its title; a module's tests in full with `module`), spec folders and shared helpers, and the mobile app's build when it has one (phone tests are marked `[phone]`)
- `qahub_find` — what already tests a behaviour (anyone's tests); SAME = QA Hub would refuse a new one as a duplicate
- `qahub_code` — the app's code from the project's linked GitHub, read-only, for a QA without a checkout
- `qahub_knowledge` / `qahub_learn` — what a Claude learned about the app's code, shared with the team (marked out of date when GitHub shows those files changed)
- `qahub_pull` — QA Hub's latest test files into this folder (adds what's missing; replaces a differing file only when asked)
- `qahub_push` — send test files and the tests in them (only files inside this app's folder; `.env`, keys and anything under `.git` / `node_modules` are never sent). The reply lists each test's ref.
- `qahub_run` — run tests on the person's own connected computer (signed in, real browser) and wait for the result: each failure's test, step, error, and whether the app broke or the page changed. By refs, a tag, a module, a set, or all. A phone test runs on QA Hub's phone on that computer, as a run of its own (`device` picks Android or iPhone when the project has a build for both).
- `qahub_results` — a run's result (the latest, or by number)
- `qahub_look` — open a page of the app on the person's computer and read what is really there (each control's role and name, a picture) before writing a test for it
- `qahub_helpers` — the project's shared helper functions, so one is imported instead of written twice
- `qahub_fixes` / `qahub_fix_note` — failing tests a person asked Claude to fix (with the screenshot), and Claude's plain-words answer
- `qahub_wait_review` — wait for the decision (a person's or QA Hub Bot's) on planned test cases
- `qahub_bot_report` — only in QA Hub Bot's own jobs (Hydra starts them): what became of a gap it wrote no test for
- `qahub_map` — send the app's list of modules, so QA Hub shows what has no tests

**Professional tests, enforced:** every module has behaviours, and each should be **proven** by a test whose code really checks it. QA Hub reads a pushed test's code: a create or edit test must read its typed values back after reopening, a delete test must check the item is gone, a validation test must check the message and that nothing was saved, and a page-opens-only test must be type smoke — otherwise the push is refused, saying what's missing. The Coverage page shows every behaviour as proven, failing, weak, not run, planned or untested.

**Working as a team:** QA Hub keeps one test per behaviour. A push is refused when a new test repeats an existing one (anyone's — a teammate's Claude or a person's recording), unless Claude declares it different (`distinctFrom`); when it would drop a teammate's test from a shared file (pull first, or `remove` it on purpose — recycle bin); and a new test's module must exist or be added in the same push (modules are never renamed by a push). Pushes to one project take turns, so two at the same moment can't both add the same test.

Before `git push`, if the app's latest QA Hub run has failing tests, Claude Code asks you first. Quiet when everything passed, and when QA Hub can't be reached.

**How QA Hub runs Claude's tests:** the person's computer (`qahub connect`, 0.9.21+) runs the stored Playwright files with Playwright's own test runner — signed in once with the project's test account, the environment's address as `baseURL`, each `test.step` shown live, a failed test's screenshot, video and trace kept. So a test uses `page.goto("/path")`, imports only `@playwright/test` and its own pushed files, and is pushed with its exact `test("…")` title.

**Phone tests (1.0.0, beta):** in a project with a mobile app, Claude writes phone tests the way it writes browser tests — the same files, the same push and the same rules. A test whose callback takes `{ app }` is a phone test; QA Hub reads that from its code:

```ts
import { test, expect } from "@playwright/test";

test("Add a note", async ({ app }) => {
  const title = `QA note ${Date.now().toString(36)}`;
  await app.id("title").type(title);
  await app.text("Save").tap();
  await app.restart();                              // closed and opened again: the phone's reload
  await expect(app.text(title)).toBeVisible();
});
```

- **Names come from the app's code**: `app.text("Save")` is the words on it, `app.label("Delete Milk")` its name for screen readers (`android:contentDescription`, `accessibilityLabel`), `app.id("title")` its id (`android:id`, `accessibilityIdentifier`). Proven so far with an Android app made of views and a SwiftUI app; React Native, Flutter and Jetpack Compose are not proven yet.
- **It needs a build in QA Hub**: upload it on the project's Mobile app page, or `qahub app push <file> --project <project>` — an Android `.apk`, or an iPhone **simulator** build (the `.app` folder, zipped; an `.ipa` is refused). `qahub_project` shows the build each phone's tests run on. The phone runs that build, never the folder's code: after changing the app, upload a new one.
- **Where it runs**: on QA Hub's own phone on the person's computer (an Android emulator, or an iPhone simulator on a Mac with Xcode), once they turned on QA Hub → Settings → Connect Hydra → Mobile app testing (Hydra 1.26.0 or newer). A phone run is its own run; a pick of browser and phone tests is two runs.
- **The same proof is asked**: a create or edit test reads its typed values back after `app.restart()`, a delete checks the item is gone after it, a validation test checks the message and that nothing was saved.

Skills: `/qahub:write-tests`, `/qahub:connect`.

## Develop

```
node --test test/plugin.test.mjs
claude plugin validate .
claude --plugin-dir .     # try it locally without publishing
```
