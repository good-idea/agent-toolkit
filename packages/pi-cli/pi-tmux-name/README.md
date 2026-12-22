# Pi tmux window naming

Give an interactive Pi window a short name like `reset-db` once your goal is
clear. The extension only considers tmux windows named exactly `node` or `pi`.
It never changes Pi session names or tmux session names.

## Enable it

The toolkit loads the extension automatically. Set `PI_TMUX_NAME_MODEL` in
the environment that launches Pi to opt in. Use an exact `provider/model-id`
from `pi --list-models` (for example, `radius/deepseek-v4.1-flash` if available):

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
