# cc-context-bar

A Claude Code mod that shows what fills Claude's context window: a coloured
bar above the prompt, one colour for each category `/context` lists.

![The bar in a terminal, its labels above it and the total at its right](docs/bar.svg)

## What it shows

- **Each colour:** one kind of content, such as tools, skills, memory files
  or messages. Its length is its share of the window.
- **`─` or the pale part:** free space.
- **`┄` or the grey end:** space kept back so older chat can be summarised.
- **The total:** how much is used. It turns to a warning colour 80% of the way
  to older chat being summarised, or to a full window if that is turned off.
  Where there is room it also says when the summary comes.

Tools that load on demand are left out, as they take no space until used.

## Where it works

| Where | Labels | Detail |
| --- | --- | --- |
| Desktop app, VS Code | on hover | hover a colour |
| Terminal, fullscreen (`/tui`) | on hover | hover a colour |
| Terminal, default | always, with sizes | `/context` |

The Claude mobile app doesn't show the bar. Over Remote Control, what a mod draws
[appears on your computer](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run).

Hovering a colour says what it is and how much it takes. For MCP tools,
skills, memory files, agents and messages it also lists what is inside,
largest first, and ends with how many more there are. Built-in tools are
listed too when Claude Code itemises them. `/context` gives the detail by
keyboard.

![Hovering the memory files colour lists each file and its size](docs/hover.svg)

The figures are Claude Code's own estimates, as in `/context`. They are read
when a session starts, after each turn, after a compaction, and when you
switch conversation, so they stand still while Claude works.

The bar gives way while Claude Code shows a survey, and until the first
figures are read. A terminal too narrow for both shows the total alone.

## Install

In Claude Code:

```
/plugin install context-bar --marketplace paulalden/cc-context-bar
```

Answer `y` to add the marketplace, then press Enter. It needs a Claude Code
that runs mods; it is tested on 2.1.352.

To use a clone instead, add it to `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "/path/to/cc-context-bar" } }
```

## Use

`/context-bar` hides the bar, and shows it again. New sessions keep the choice.

## Remove

```
/plugin uninstall context-bar
/plugin marketplace remove cc-context-bar
```

For a clone, take its path out of `CLAUDE_CODE_PLUGIN_DIRS`.

## Developing

| Task | Command |
| --- | --- |
| Run from a clone | `claude --plugin-dir .` |
| Test | `claude plugin test .` |
| Validate | `claude plugin validate .` |
| Type-check | `tsc -p .` |

Claude Code writes the types to `.claude-plugin/types/` when it runs the mod,
so run it from the clone once before the first type-check. `tsc` comes with
`npm install -g typescript`.

| File | What it does |
| --- | --- |
| `hooks/register.tsx` | when the figures are read, and `/context-bar` |
| `hooks/sections.ts` | Claude Code's breakdown, shaped for the bar |
| `hooks/layout.ts` | counts as text, and tokens as lengths of bar |
| `hooks/draw.tsx` | the bar, its labels and its panels |
| `types/index.d.ts` | what the mod keeps in the session's state |
| `tests/` | the hooks and drawing, then the plain functions |

## Licence

[MIT](LICENSE)
