# Contributing to SliM

Thank you for your interest in this application.
This document provides further technical information about the app and guidelines on how to contribute to its development.

## User interface design and logic

The UI is designed for an image-centric digital pathology workflow based on the DICOM standard.

### Core UI components

1. `Worklist`: lists cases (DICOM studies) at `/`
2. `CaseViewer`: lists digital slides of a selected case (DICOM series of a selected DICOM study) at `/studies/:StudyInstanceUID`
3. `SlideViewer`: facilitates interactive visualization of a multi-resolution pyramid of a whole slide image (DICOM image instances of a selected DICOM series) at `/studies/:StudyInstanceUID/series/:SeriesInstanceUID`

### User flow

The `Worklist` queries the origin server for available imaging studies and renders query results as a table, where rows are individual studies and columns are study-level image attributes.
Upon selection of a study by the user, the app routes the user to the `CaseViewer`, which queries the origin server for available series for the selected study.
The `CaseViewer` displays selected patient- and study-level attributes that are shared amongst image instances in the selected study across the different series and lists individual series, showing the container identifier and OVERVIEW image (if available) for each item.
Upon selection of an individual series, the app routes the user to the `SlideViewer`, which displays the VOLUME images and the LABEL image (if available) of the selected series along with specimen-related attributes that are shared amongst the image instances in the selected series.
The app automatically selects the first series of the study, but the user can select other series from the list displayed in the `CaseViewer`.
The `SlideViewer` further provides annotation tools, which enable the user to draw, modify, select, remove, or save region of interest (ROI) annotations.

## Implementation details

The app is implemented in [TypeScript](https://www.typescriptlang.org/) using the [React](https://reactjs.org/) framework.
The [antd](https://ant.design/https://ant.design/) React UI component library is used with a [customized theme](https://ant.design/docs/react/customize-theme).

The app is built using [craco](https://github.com/gsoft-inc/craco) (with the [craco-less plugin](https://github.com/DocSpring/craco-less)), which serves as a configuration layer around [create-react-app](https://github.com/facebook/create-react-app/).

Tests are written and run using the [jest](https://jestjs.io/) framework.

The [pnpm](https://pnpm.io/) package manager is used to manage dependencies and run scripts specified in `package.json` (`build`, `lint`, `test`, etc.).

## Coding style

Source code is linted and formatted using [Biome](https://biomejs.dev/). TypeScript is used with [strict type checking compiler options](https://www.typescriptlang.org/tsconfig#Strict_Type_Checking_Options_6173) enabled. Semicolons are not used at the end of statements (Biome uses `asNeeded`).

Explanatory comments use JSDoc-style block comments (`/** … */`), not `//` line comments. Keep `//` only for tooling directives (`eslint-disable`, `@ts-expect-error`, `biome-ignore`), temporarily commented-out code, and shebang lines.

Use the following commands to check and fix style:

    $ pnpm run lint        # check for issues
    $ pnpm run lint:fix    # auto-fix issues
    $ pnpm run fmt         # format code


### Documentation

Every function and method (with the exception of standard `React.Component` methods such as `render()` and `componentDidMount()`) shall have a docstring in [JSDoc](https://jsdoc.app/) format:

```js
/**
 * Check values.
 *
 * @param options - Options
 * @param options.foo - One option
 * @param options.bar - Another option
 *
 * @returns The return value
 */
const checkValues = ({ foo, bar }: { foo: string, bar: number }): boolean => {}
```

The types of parameters and return values are omitted in docstring comments, given that type annotations are already available in TypeScript.

## Pull requests

Fill in the pull request template (`.github/pull_request_template.md`): Context, Changes, Testing and the checklist. When a checklist item does not apply, check it and add a note after it. Use a semantic-release style title (for example `feat(Worklist): …`, `fix(SlideViewer): …`), since it becomes the squash commit title. Open the pull request as a draft until it is ready for review.

Two checks run on every pull request:

- **PR description** fails while the title is not in semantic-release style, a required section is missing or empty, or a checklist item is unchecked. It skips drafts, reverts and pull requests of bots, and runs again when the description is edited.
- **No AI attribution** fails on AI tool credits (see below).

### AI tools

AI tools are welcome. You own the change like any other: review it, test it and be able to explain it. Don't add tool credits to commits or pull requests: no "Generated with …" footers, no co-author trailers for AI tools, no commits authored by AI agents and no links to AI tool sessions. An `Assisted-by:` trailer is allowed but not expected.

- The `commit-msg` hook rejects such commit messages locally, and the "No AI attribution" check fails pull requests that contain them. GitHub's own `Co-authored-by: Copilot` trailer, added when a Copilot review suggestion is committed on GitHub, is allowed.
- To fix a pull request, edit its title or description on GitHub, or reword the commits (`git rebase -i`) and push with `--force-with-lease`. For commits authored by an AI agent, use `git commit --amend --reset-author`.
- Claude Code reads `.claude/settings.json`, which turns its attribution off. Cursor reads `.cursor/rules/pull-requests.mdc`.

### Pairing a Firebase preview with dicom-microscopy-viewer

If your Slim change depends on an unreleased
[dicom-microscopy-viewer](https://github.com/ImagingDataCommons/dicom-microscopy-viewer)
branch, the Firebase preview workflow can install that branch automatically.

There are **two ways** to link a DMV branch (both require an open PR in DMV):

1. **Explicit `dmv-branch:`** — add a line near the top of the PR body:

   ```text
   dmv-branch: feat/my-dmv-change
   ```

2. **Matching branch name** — use the same branch name in both repos (for example
   `feat/my-change` in both Slim and DMV). No configuration needed — the workflow
   detects matching branches automatically.

If both methods apply, `dmv-branch:` takes priority. If neither applies, the
preview uses the published npm version from `package.json`.

#### PR comments

The workflow automatically posts a comment on your PR indicating which DMV
version the Firebase preview is using:

- **Linked to DMV Branch** — shows the branch name, commit SHA, and source
  (explicit `dmv-branch:` or matching branch name)
- **Using Published DMV** — shows the version from `package.json`

#### Retriggering the preview

Editing the PR description to add or change `dmv-branch:` retriggers the Firebase
preview workflow (body edits only; title-only edits are ignored).
