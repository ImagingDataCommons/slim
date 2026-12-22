#!/usr/bin/env node
/**
 * Checks of pull requests and commit messages.
 *
 * - "attribution": fails when a commit, or the title or description of a pull
 *   request, credits an AI tool: "Generated with <tool>" footers, co-author
 *   trailers of AI tools, commits authored by AI agents and links to AI tool
 *   sessions. Plain mentions of AI and "Assisted-by" trailers are allowed.
 * - "description": fails when a pull request is not ready for review: its
 *   title is not in semantic-release style, or its description lacks a
 *   required section of .github/pull_request_template.md, leaves one empty or
 *   leaves a checklist item unchecked. Drafts, reverts and pull requests of
 *   bots are not checked.
 *
 * Usage:
 *   node .github/scripts/check-pull-request.mjs attribution --file <path>
 *     Checks one commit message file (used by the husky commit-msg hook).
 *   node .github/scripts/check-pull-request.mjs attribution
 *   node .github/scripts/check-pull-request.mjs description
 *     Check the pull request of the current GitHub Actions run.
 */
import { appendFileSync, readFileSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Tools named right after "Generated with", "Made by" and similar */
const TOOL =
  String.raw`(?:Claude(?: Code| Opus| Sonnet| Haiku| Fable)?|ChatGPT|GPT-?\d[\w.]*|OpenAI|` +
  'Copilot|Gemini|Codex|Cursor|Devin|Aider|Windsurf|Codeium|Tabnine|Amazon Q|' +
  String.raw`CodeWhisperer|Jules|Amp)\b`

/**
 * AI tool identities in commit trailers and commit authors (names and e-mail
 * addresses). GitHub's own "Co-authored-by: Copilot" trailer, which it adds
 * when a Copilot review suggestion is committed on GitHub, is not listed.
 */
const AI_IDENTITY = new RegExp(
  [
    String.raw`noreply@anthropic\.com`,
    String.raw`\bclaude\[bot\]`,
    String.raw`\bcodex@openai\.com`,
    String.raw`\bnoreply@openai\.com`,
    String.raw`cursoragent@cursor\.com`,
    'devin-ai-integration',
    'gemini-code-assist',
    'google-labs-jules',
    String.raw`noreply@aider\.chat`,
    String.raw`@ampcode\.com`,
    String.raw`\bClaude (?:Code|Opus|Sonnet|Haiku|Fable)\b`,
    String.raw`\b(?:ChatGPT|OpenAI Codex|GPT-?\d[\w.]*|Cursor Agent|Devin AI|Gemini Code Assist)\b`,
    /** A bare tool name without e-mail, e.g. "Co-Authored-By: Claude" */
    String.raw`^\s*(?:Claude|ChatGPT|Codex|Cursor|Gemini|Devin|Aider|Amp)\s*$`,
  ].join('|'),
  'i',
)

/** Trailers for disclosing AI use, which are allowed */
const DISCLOSURE_TRAILER = /^(?:ai-)?(?:assisted|generated)-by$/i

const RULES = [
  {
    /**
     * Footers such as "🤖 Generated with [Claude Code](…)": the phrase starts
     * the line, after emoji, Markdown or comment marks, so that sentences
     * like "annotations created by AI algorithms" are not matched.
     */
    name: '"Generated with" footer',
    regex: new RegExp(
      String.raw`^[^\p{L}\p{N}\n]*(?:generated|created|written|authored|made|built|produced)\s+` +
        String.raw`(?:with|by|using|via)\s+(?:the\s+help\s+of\s+)?\[?(${TOOL})`,
      'gimu',
    ),
    /** "created with cursor" is about the mouse cursor, "Cursor" the tool */
    ignore: (match) => match[1] === 'cursor',
  },
  {
    name: 'AI tool trailer',
    regex: /^[ \t#>*-]*([a-z][\w-]*-by|made-with)[ \t]*:(.*)$/gim,
    ignore: (match) =>
      DISCLOSURE_TRAILER.test(match[1]) ||
      (!/^made-with$/i.test(match[1]) && !AI_IDENTITY.test(match[2])),
  },
  {
    name: 'AI tool session trailer',
    regex: /^[ \t]*Amp-Thread(?:-ID)?[ \t]*:.*$/gim,
    ignore: () => false,
  },
  {
    name: 'AI tool checkpoint commit',
    regex: /^\[Cursor\] Checkpoint\b.*$/gim,
    ignore: () => false,
  },
  {
    name: 'link to an AI tool session',
    regex:
      /\b(?:claude\.(?:ai|com)\/(?:code|claude-code)|chatgpt\.com\/codex|cursor\.com\/(?:agents|background-agent)|app\.devin\.ai|jules\.google|ampcode\.com\/threads)\S*/gi,
    ignore: () => false,
  },
]

/**
 * Find AI attribution in a text.
 *
 * @param {string} text - Commit message, title or description
 * @returns {{rule: string, line: number, text: string}[]} Findings
 */
export function findAttribution(text) {
  const findings = []
  for (const rule of RULES) {
    for (const match of String(text ?? '').matchAll(rule.regex)) {
      if (rule.ignore(match)) {
        continue
      }
      const line = text.slice(0, match.index).split('\n').length
      findings.push({
        rule: rule.name,
        line,
        text: text.split('\n')[line - 1].trim(),
      })
    }
  }
  /** Report each line once, with the first rule it breaks */
  const lines = new Set()
  return findings
    .toSorted((a, b) => a.line - b.line)
    .filter(({ line }) => !lines.has(line) && lines.add(line))
}

/** Conventional commit types that semantic-release understands */
const TITLE =
  /^(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(?:\([^()\n]+\))?!?: \S/

/**
 * Whether a title is the one GitHub gives to the pull request of its
 * "Revert" button.
 *
 * @param {string} [title] - Title of the pull request
 * @returns {boolean} Whether the pull request is a revert
 */
function isRevert(title) {
  return (title ?? '').startsWith('Revert "')
}

/**
 * Remove HTML comments, which hold the instructions of the template.
 *
 * @param {string} text - Markdown
 * @returns {string} Markdown without comments
 */
function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
}

/**
 * Normalize text for comparison: case, spacing and Markdown code marks.
 *
 * @param {string} text - Text
 * @returns {string} Normalized text
 */
function normalize(text) {
  return text
    .replace(/\[([^\]\n]{0,500})\]\([^)\s]{0,2000}\)/g, '$1')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Remove the optional closing "#" characters of a Markdown heading.
 *
 * @param {string} text - Text of the heading
 * @returns {string} Text without closing "#" characters
 */
function stripClosingHashes(text) {
  let end = text.trimEnd().length
  while (end > 0 && text[end - 1] === '#') end--
  return text.slice(0, end).trimEnd()
}

/**
 * Split Markdown into sections at headings of level 2 to 4.
 *
 * @param {string} markdown - Markdown without HTML comments
 * @returns {{heading: string, level: number, content: string}[]} Sections
 */
function sections(markdown) {
  const result = []
  let current
  for (const line of markdown.replaceAll('\r\n', '\n').split('\n')) {
    const heading = /^(#{2,4})[ \t]+(\S.*)$/.exec(line)
    if (heading) {
      current = {
        heading: stripClosingHashes(heading[2]),
        level: heading[1].length,
        content: '',
      }
      result.push(current)
    } else if (current) {
      current.content += `${line}\n`
    }
  }
  return result
}

/**
 * Content of a section and of the deeper sections that follow it.
 *
 * @param {{level: number, content: string}[]} list - Sections
 * @param {number} index - Index of the section
 * @returns {string} Content
 */
function sectionContent(list, index) {
  let content = list[index].content
  for (const next of list.slice(index + 1)) {
    if (next.level <= list[index].level) break
    content += next.content
  }
  return content
}

/**
 * Checklist items of Markdown text.
 *
 * @param {string} markdown - Markdown without HTML comments
 * @returns {{text: string, checked: boolean}[]} Items
 */
function checklist(markdown) {
  const items = []
  for (const line of markdown.split('\n')) {
    const match = /^[ \t]{0,8}(?:[-*+]|\d{1,9}[.)]) \[([ xX])\] +(\S.*)$/.exec(
      line.trimEnd(),
    )
    if (match) {
      items.push({ text: match[2], checked: match[1] !== ' ' })
    }
  }
  return items
}

/**
 * Find what keeps a pull request from being ready for review.
 *
 * Sections are the level 3 headings of the template; a section whose
 * heading contains "(optional)" may be left empty or removed. Every checklist
 * item of the template must be in the description and checked; a note may
 * follow its text, e.g. "… (no docs to update)".
 *
 * @param {Object} options
 * @param {string} options.title - Title of the pull request
 * @param {string} options.body - Description of the pull request
 * @param {string} options.template - Pull request template
 * @returns {string[]} Problems, empty when the pull request is ready
 */
export function findDescriptionProblems({ title, body, template }) {
  const problems = []
  if (!TITLE.test(title ?? '') && !isRevert(title)) {
    problems.push(
      `The title "${title}" is not in semantic-release style, e.g. "fix(scope): describe the fix".`,
    )
  }
  const bodyText = stripHtmlComments(body ?? '')
  const description = {
    sections: sections(bodyText),
    items: checklist(bodyText).map((item) => ({
      ...item,
      text: normalize(item.text),
    })),
  }
  const templateSections = sections(stripHtmlComments(template))
  for (const [index, section] of templateSections.entries()) {
    if (section.level === 3) {
      problems.push(
        ...sectionProblems(
          section,
          checklist(sectionContent(templateSections, index)),
          description,
        ),
      )
    }
  }
  return problems
}

/**
 * Find what is wrong with one section of the template in a description.
 *
 * @param {{heading: string}} section - Section of the template
 * @param {{text: string}[]} items - Checklist items of the section
 * @param {Object} body - Description
 * @param {{heading: string, level: number, content: string}[]} body.sections
 *   Sections of the description
 * @param {{text: string, checked: boolean}[]} body.items - Checklist items of
 *   the description, with normalized text
 * @returns {string[]} Problems
 */
function sectionProblems(section, items, body) {
  const optional = /\(optional\)/i.test(section.heading)
  const found = body.sections.findIndex(
    (s) => normalize(s.heading) === normalize(section.heading),
  )
  if (found === -1) {
    return optional ? [] : [`The section "${section.heading}" is missing.`]
  }
  if (items.length === 0) {
    const empty = sectionContent(body.sections, found).trim() === ''
    return !optional && empty
      ? [`The section "${section.heading}" is empty.`]
      : []
  }
  return items.flatMap((item) => {
    const text = normalize(item.text)
    /** The last matching item wins, as when an item is repeated */
    const match = body.items.findLast((bodyItem) =>
      bodyItem.text.startsWith(text),
    )
    if (match === undefined) {
      return [`The checklist item "${item.text}" is missing or reworded.`]
    }
    return match.checked
      ? []
      : [`The checklist item "${item.text}" is not checked.`]
  })
}

/**
 * Text of a commit message file without the diff that `git commit --verbose`
 * appends. Comment lines are kept: git keeps them with `git commit -m` and
 * `-F`, and the hook cannot tell how the commit was made.
 *
 * @param {string} content - Content of the commit message file
 * @returns {string} Commit message
 */
function stripCommitDiff(content) {
  const scissors =
    /^\S ------------------------ >8 ------------------------$/m.exec(content)
  return scissors === null ? content : content.slice(0, scissors.index)
}

/**
 * Call the GitHub REST API with the token of the workflow run.
 *
 * @param {string} path - API path, e.g. "/repos/owner/name/pulls/1"
 * @returns {Promise<Object>} Parsed JSON response
 */
async function github(path) {
  const url = `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}${path}`
  /** Retry network errors and server errors, which are usually brief */
  for (let attempt = 1; ; attempt++) {
    let response
    try {
      response = await fetch(url, {
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          'x-github-api-version': '2022-11-28',
        },
      })
    } catch (error) {
      if (attempt >= 3) throw error
    }
    if (response?.ok) {
      return response.json()
    }
    if (response && (response.status < 500 || attempt >= 3)) {
      throw new Error(
        `GitHub API ${path}: ${response.status} ${await response.text()}`,
      )
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt))
  }
}

/**
 * Read the pull request of the current workflow run again, since the event
 * may predate an edit.
 *
 * @returns {Promise<Object>} Pull request
 */
async function currentPullRequest() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  return github(
    `/repos/${process.env.GITHUB_REPOSITORY}/pulls/${event.pull_request.number}`,
  )
}

/**
 * Find commit authors and committers that are AI agents. When a pull request
 * is squashed, GitHub credits them with "Co-authored-by" trailers.
 *
 * @param {{name?: string, email?: string}[]} people - Authors and committers
 * @returns {string[]} The AI agents, as "Name <email>"
 */
export function findAiPeople(people) {
  return [
    ...new Set(
      people
        .filter(Boolean)
        .map(({ name, email }) => `${name ?? ''} <${email ?? ''}>`)
        .filter((person) => AI_IDENTITY.test(person)),
    ),
  ]
}

/**
 * Messages and AI agent authors of the commits of a pull request. GitHub
 * lists at most 250 commits.
 *
 * @param {Object} pull - Pull request
 * @returns {Promise<{texts: {where: string, text: string}[], people: string[]}>}
 *   Commit messages, and problems with commit authors
 */
async function commits(pull) {
  const texts = []
  const people = []
  for (let page = 1; ; page++) {
    const list = await github(
      `/repos/${process.env.GITHUB_REPOSITORY}/pulls/${pull.number}/commits?per_page=100&page=${page}`,
    )
    for (const { sha, commit } of list) {
      const where = `commit ${sha.slice(0, 7)}`
      texts.push({ where, text: commit.message })
      for (const person of findAiPeople([commit.author, commit.committer])) {
        people.push(`${where}: author or committer is an AI agent: ${person}`)
      }
    }
    if (list.length < 100) {
      return { texts, people }
    }
  }
}

/**
 * Print problems as GitHub annotations and to the job summary, then fail.
 *
 * @param {string} title - Title of the annotations and the summary
 * @param {string[]} problems - Problems
 * @param {string} help - How to fix them
 * @returns {never}
 */
function fail(title, problems, help) {
  for (const problem of problems) {
    console.error(
      process.env.GITHUB_ACTIONS
        ? `::error title=${title}::${problem}`
        : problem,
    )
  }
  console.error(`\n${help}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const list = problems.map((problem) => `- ${problem}`).join('\n')
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### ${title}\n\n${list}\n\n${help}\n`,
    )
  }
  process.exit(1)
}

const ATTRIBUTION_HELP = `Please remove the AI tool credits listed above. Using AI tools is fine, but commits
and pull requests should not carry tool credits (see CONTRIBUTING.md). An "Assisted-by:"
trailer is allowed.`

/**
 * Check commit messages, or the title, description and commits of a pull
 * request, for AI attribution.
 *
 * @param {string[]} args - Command line arguments after "attribution"
 * @returns {Promise<void>}
 */
async function checkAttribution(args) {
  let texts
  let help
  let people = []
  if (args[0] === '--file' && args[1]) {
    texts = [
      {
        where: 'commit message',
        text: stripCommitDiff(readFileSync(args[1], 'utf8')),
      },
    ]
    help = `${ATTRIBUTION_HELP}
The commit was not created. Remove those lines and commit again.`
  } else {
    const pull = await currentPullRequest()
    const pullCommits = await commits(pull)
    texts = [
      { where: 'pull request title', text: pull.title ?? '' },
      { where: 'pull request description', text: pull.body ?? '' },
      ...pullCommits.texts,
    ]
    people = pullCommits.people
    help = `${ATTRIBUTION_HELP}
- Title or description: edit it on GitHub, and this check runs again.
- Commit messages: reword them (e.g. "git rebase -i" with "reword", or
  "git commit --amend" for the last commit), then push with "git push --force-with-lease".
- Commits authored by an AI agent: take them over with "git commit --amend --reset-author"
  (or "git rebase -i --exec 'git commit --amend --no-edit --reset-author'"), then push.`
  }
  const problems = [
    ...texts.flatMap(({ where, text }) =>
      findAttribution(text).map(
        ({ rule, line, text: lineText }) =>
          `${where}, line ${line}: ${rule}: ${lineText}`,
      ),
    ),
    ...people,
  ]
  if (problems.length > 0) {
    fail('AI attribution', problems, help)
  }
  console.log(`No AI attribution found (${texts.length} text(s) checked).`)
}

/**
 * Check that the pull request of the current run is ready for review.
 *
 * @returns {Promise<void>}
 */
async function checkDescription() {
  const pull = await currentPullRequest()
  if (pull.draft) {
    console.log(
      'Draft pull request: the description is checked once it is ready for review.',
    )
    return
  }
  if (pull.user?.type === 'Bot') {
    console.log(
      `Pull request of ${pull.user.login}: the description is not checked.`,
    )
    return
  }
  if (isRevert(pull.title)) {
    console.log('Revert pull request: the description is not checked.')
    return
  }
  const template = readFileSync('.github/pull_request_template.md', 'utf8')
  const problems = findDescriptionProblems({
    title: pull.title,
    body: pull.body,
    template,
  })
  if (problems.length > 0) {
    fail(
      'Pull request not ready for review',
      problems,
      `Please fill in the description from .github/pull_request_template.md: every section
except the optional ones, and every checklist item checked (a note may follow an item).
Edit it on GitHub, and this check runs again. Mark the pull request as a draft while it is
not ready.`,
    )
  }
  console.log('The title and description are ready for review.')
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const [command, ...args] = process.argv.slice(2)
  const run = { attribution: checkAttribution, description: checkDescription }[
    command
  ]
  if (run === undefined) {
    console.error(
      'Usage: check-pull-request.mjs attribution [--file <path>] | description',
    )
    process.exit(2)
  }
  try {
    await run(args)
  } catch (error) {
    console.error(error)
    process.exit(2)
  }
}
