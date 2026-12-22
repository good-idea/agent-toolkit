# Pi WakaTime activity

Track session activity in WakaTime with labels you can read from raw heartbeats.
This is separate from WakaTime's coding categories and AI line counts.

## Setup

Use the extension through the Agent Toolkit package. If you already load the
toolkit, start a new Pi process (or use `/reload`); there is no second package to
install. For standalone use from this checkout, pass
`-e /path/to/agent-toolkit/packages/pi-cli/pi-wakatime/extensions/index.ts` instead.

Disable or remove the old `pi-wakatime` package (for example,
`pi remove npm:pi-wakatime`, with `-l` if it was installed project-locally).
Don't load it alongside this extension or add the standalone entry point while
the toolkit already loads it. Both cases can generate duplicate activity.

Install [wakatime-cli](https://github.com/wakatime/wakatime-cli) on PATH, or use
an existing binary at `$WAKATIME_HOME/.wakatime/wakatime-cli` (default home:
`~`). Configure the plugin key via WakaTime's usual `.wakatime.cfg`. The
extension doesn't install CLI binaries, manage credentials, or send directly
to the API.

Pi anchors the synthetic heartbeat under its working directory. The CLI
resolves project names normally, including a parent's `.wakatime-project`
when you launch Pi from a subdirectory. The extension never sets a project
override. It leaves the CLI's offline and privacy settings in effect.

## Modes

- **`auto`** (default): a TUI input that matches a recent editor Enter
  submission is `human`. This is evidence of interaction, not proof of
  identity; unusual keybindings or delayed submissions may be missed. Model
  and tool activity is `unknown` even after a human prompt. Startup arguments,
  RPC and noninteractive inputs aren't evidence of human activity.
- **`human`** and **`agent`**: explicitly label the session's activity. Use
  `/wakatime-mode human`, `/wakatime-mode agent`, or `/wakatime-mode auto`
  during a session. Run the command without an argument to see the current mode.
  For unattended jobs, launch with `pi --wakatime-mode agent -p '…'`.

Changes only affect future activity; they don't move or relabel queued work.
A session switch, fork, or reload resets the mode to `auto`. Launch flags
apply to the initial session. Heartbeats are throttled to one per minute per
label until the mode changes. There is no idle timer: long calls between
events and time spent composing prompts may not be represented. On shutdown
Pi gives pending sends a short grace period, then aborts remaining work.

## Reading heartbeats

In WakaTime's `GET /users/current/heartbeats` response, inspect the exact
basename of `entity`, with or without a directory prefix:

| Entity basename                 | Session activity                                            |
| ------------------------------- | ----------------------------------------------------------- |
| `.pi-activity-human.wakatime`   | Observed input or explicitly declared human mode            |
| `.pi-activity-agent.wakatime`   | Explicitly declared agent mode                              |
| `.pi-activity-unknown.wakatime` | Agent/model or tool activity with unclear human involvement |

These are session-level evidence, not durations. Neither a missing tag nor an
unknown tag is evidence of human participation. Do not sum overlapping activity
as if it were separate time. The labels do not define a WakaTime dashboard
breakdown. Filename obfuscation can hide the tag (for example, the CLI may send
`HIDDEN.wakatime`); such heartbeats cannot be classified by this contract. There are no file-level metrics,
line counts, or billing rules in this extension.
