# Installation guide for Agents

Use this guide to set up Teach me, Agent for the current Agent host. The runtime teaching instructions are in [skills/teach-me/SKILL.md](skills/teach-me/SKILL.md).

## Windows x64 trial already installed

When the user has installed the offline App, use the bundled CLI. Skip the source build and global registration steps. Verify the installed version and use the same command for the skill operations below.

```powershell
$tma = "$env:LOCALAPPDATA\Programs\TeachMeAgent\tma.cmd"
& $tma --version
& $tma doctor
```

Resolve the real skills parent directory for this Agent. Substitute `& $tma` for `tma` in PowerShell, including `& $tma skill install --skills-dir "<skills-parent>"`. The installer leaves PATH unchanged. Report the bundled CLI path and which checks passed. If the user wants a source installation, follow the full process below.

## Identify the environment and destination

Work from the repository root containing the `teach-me-agent` package. Use Node.js 24 or later with npm. Windows is the full desktop target. Graphical Linux supports messaging, keyboard guides and the local board. On systems without a graphical display you can still build and install the CLI. State which checks ran and which require a desktop. Check the actual environment and report any missing prerequisites.

Resolve the current Agent host's real skills parent directory from its instructions, configuration, or a path the user supplied. Prefer an explicit directory over a guessed host. If the destination cannot be established, ask for the missing location. The installer appends `teach-me` to this parent directory.

The unqualified `tma skill install` and `npm run setup` currently select a Codex location preset. Use the explicit-directory workflow below for a host-independent installation.

## Build and register the App and CLI

From the checkout, install dependencies using the lockfile when needed, build, and register the global command:

```powershell
npm ci
npm run build
npm run desktop:install
npm link --offline
```

Verify that `tma --version` and `tma doctor` work from outside the checkout. Expect version 2.0.0 for this release and `built: true`. A stopped App is fine. The explicit runtime installation prefetches Electron for later use. If the global command is not found, inspect `npm prefix -g` and command resolution; the source CLI remains available as `node bin/teach-me.mjs`. Report a remaining PATH issue instead of claiming the global command is ready. The CLI links to this checkout, so the repository must remain in place.

## Install the skill

Replace the placeholder with the skills parent directory you resolved:

```powershell
tma skill install --skills-dir "<resolved-skills-parent-directory>"
```

This installs `teach-me/SKILL.md` and returns the destination. The installer preserves foreign skills and local modifications. If it refuses an existing destination, report the conflict and leave those files intact.

Check the result internally before reporting success:

```powershell
tma skill status --skills-dir "<resolved-skills-parent-directory>"
```

The expected status is `installed`, with `SKILL.md` present at the returned destination. Use `tma skill path` with the same directory only if you need to inspect the path separately. Reinstalling an unchanged managed skill is safe; updates use the same directory.

If the host has no native skill loader, explain that limitation and offer the [teaching instructions](skills/teach-me/SKILL.md) plus the local CLI protocol (`tma protocol`) as the integration path. Copying a file alone does not establish native skill support.

## Finish

Follow the host's supported skill-reload procedure, or tell the user to start a new Agent session. Distinguish installed files from verified host discovery.

Installing the skill does not register hooks or enable wakeups. During teaching, the Agent chooses a suitable receive mechanism from its current environment and may connect a session-scoped hook or event route using supported facilities. It must verify delivery and idle handling in the current conversation before relying on that route; otherwise it uses the included `tma wait` transport. No host-specific setup recipe is required by the teaching skill.

Report the App build result, whether the global `tma` command resolves, the skill destination and status, and any required reload. Installation does not start teaching: wait for the user to request a connection before running `tma start`.
