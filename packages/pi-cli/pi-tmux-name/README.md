# Pi tmux window naming

Give an interactive Pi window a short name like `reset-db` once your goal is
clear. The extension only considers tmux windows named exactly `node` or `pi`.
It never changes Pi session names or tmux session names.

## Enable it

The toolkit loads the extension automatically. Opt in by adding a naming model
to your global Pi settings (`~/.pi/agent/settings.json` by default). Project
settings are ignored. Use an exact `provider/model-id` from `pi --list-models`:

```json
{
  "tmuxName": {
    "model": "radius/deepseek-v4.1-flash"
  }
}
```

Restart Pi after editing the setting. The `PI_TMUX_NAME_MODEL` environment
variable overrides it for a particular launch (set it to an empty value to
disable auto-naming for that launch):

```sh
PI_TMUX_NAME_MODEL=openai/gpt-5-nano pi
```

Pick a low-cost chat model or a configured local model. Pi's model registry
handles authentication with the usual `/login`, provider environment, or custom
provider configuration. With no selection, an unknown model, or missing auth,
naming does nothing. There is no fallback to the main agent's model. If you
only want this extension, load its entry point with
`pi -e /path/to/packages/pi-cli/pi-tmux-name/extensions/index.ts` instead of installing
the toolkit; don't load it both ways.

## What the naming model sees

A separate background request sends fixed naming instructions and up to the
first 512 characters of each of the latest three eligible user inputs (1,536
characters of user text total), before Pi expands skills or templates. Earlier input-transforming extensions
can affect the text seen by this extension. It skips blank, slash-command, shell-command, and extension-injected inputs.
It doesn't send images, chat history from disk, agent replies, tool output, or
the main agent's system prompt. The text isn't redacted: only enable naming
with a provider you're comfortable sending those excerpts to. The resulting
name is visible to anyone who can see the tmux window list.

The extension makes at most three attempts in a running Pi session. It waits
for new input after an inconclusive result and coalesces input that arrives
during a request. It targets the original pane's window even after a focus
change. If the window no longer matches its original generic name and
rename setting, the extension leaves it alone. After a successful rename,
later prompts and `/reload` leave the name alone. Naming doesn't add messages,
notifications, or status indicators to Pi.

## Generate a new name on demand

Run `/update-tmux-name` without arguments to request a fresh name for the
current tmux window, even if it already has a custom name. This uses the same
configured naming model. The command sends up to 512 characters from each of
the last three eligible user messages on the current conversation branch
(including resumed messages). It reads the stored user text, which may include
expanded prompts, but omits images, assistant messages, and tool output.
A manual rename made while the request is in flight is left alone.
