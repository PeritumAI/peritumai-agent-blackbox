# Fail-open paths

A hook call that hits an internal error exits 0 and prints nothing, so the agent's own permission prompt still runs. Printing `allow` would skip that prompt. These are the paths that do that. A rule with `failClosed: true` is the exception and denies: if that rule already matched and Black Box then throws, the hook prints Seatbelt's deny JSON. Seatbelt itself turns a thrown matcher on a `failClosed` rule into a deny before Black Box sees it.

| Path | What the agent sees | What is recorded |
|---|---|---|
| Empty hook stdin | exit 0, no output | nothing |
| Stdin that is not a hook payload | exit 0, no output | `blackbox_error` "unparseable hook input", when the log can be written |
| `hook` agent other than `claude` or `cursor` | exit 0, no output | nothing |
| Thrown error inside the hook | exit 0, no output. On a Cursor permission hook, empty stdout lets the action through. Invalid JSON would block it, so this path prints nothing. | `blackbox_error` "internal error", when the log can be written |
| Thrown error after a `failClosed` rule already matched | exit 0, Seatbelt deny JSON | `blackbox_error` "internal error", when the log can be written |
| Lock still held after `lockWaitMs` | exit 0, no output | the masked event in `.blackbox/pending/` |
| Writing the error event also fails | exit 0, no output | nothing |

`blackbox verify`, `log` and `anchor` are not hook calls. They can exit 1 and print an error.
