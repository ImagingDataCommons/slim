<!--
Thank you for contributing to Slim!

Fill in every section. The "PR description" check fails while the title is not
in semantic-release style, a section is empty or a checklist item is unchecked.
Open the pull request as a draft while it is not ready for review.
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
Check every item; when one does not apply, say why in the section above it.
-->

- [ ] The title is in semantic-release style (e.g. `fix(SlideViewer): correct overview sizing`), since it becomes the squash commit title
- [ ] `pnpm run lint`, `pnpm run typecheck` and `pnpm test` pass
- [ ] Tests cover the change, or Testing explains why not
- [ ] Docs (README, CONFIGURATION, CONTRIBUTING, JSDoc) are updated, or nothing they describe changed
- [ ] Commits and this description don't credit AI tools (see CONTRIBUTING)
