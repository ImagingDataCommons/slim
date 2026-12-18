<!--
Thank you for contributing to Slim!

Title: semantic-release style, e.g. `fix(SlideViewer): correct overview sizing`,
since it becomes the squash commit title.

Fill in every section that is not optional and check every item. The "PR
description" check fails until then; open the pull request as a draft while it
is not ready for review. AI tools are welcome, but leave out tool credits (see
CONTRIBUTING).
-->

### Context

<!--
Why is this change needed?
- Link the issue (Fixes #123) and related dicom-microscopy-viewer pull requests
-->

### Changes

<!--
What changed, and what is the effect?
- Before / after screenshots or recordings for visible changes
-->

### Testing

<!--
How did you verify the change, and how can reviewers?
- Commands, configuration (REACT_APP_CONFIG=...), URLs, steps
- Browser and OS for visible changes
-->

### DMV pairing (optional)

<!--
Firebase preview can install dicom-microscopy-viewer from a git branch.

Option A — set an explicit branch below (wins over matching names).
  Example value only (do not copy the key into this comment): feat/my-dmv-change

Option B — use the same branch name in Slim and dicom-microscopy-viewer
  (for example both use feat/my-change). Leave the field empty.

If neither applies, the preview uses the npm pin from package.json.
Editing this field later retriggers the Firebase preview.
-->

dmv-branch:

### Checklist

<!--
Check every item; when one does not apply, check it and add a note after it,
e.g. "(no docs describe this)".
-->

- [ ] `pnpm run lint`, `pnpm run typecheck` and `pnpm test` pass
- [ ] Tests cover the change, or Testing explains why not
- [ ] Docs (README, CONFIGURATION, CONTRIBUTING, JSDoc) are updated, or nothing they describe changed
