# Publish

Black Box stays on `"@peritumai/seatbelt": "file:../peritumai-agent-seatbelt"` until these steps are done, in this order. The version here is `1.0.0` and can still be changed before publishing. Do not push, tag, or `npm publish` as part of a normal phase.

1. Rewrite Seatbelt's commit email to `danilo@peritumai.com`.
2. Publish Seatbelt 1.0.0.
3. Pin `"@peritumai/seatbelt": "1.0.0"` here.
4. `npm install`, test, then push and tag.

CI installs the published Seatbelt. Until step 2 is done, that workflow is expected to fail. The note is at the top of `.github/workflows/ci.yml`.
