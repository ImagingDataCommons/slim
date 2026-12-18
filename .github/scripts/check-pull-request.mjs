#!/usr/bin/env node
/**
 * Checks of pull requests and commit messages.
 *
 * - "attribution": fails when a commit message, or the title or description
 *   of a pull request, credits an AI tool: "Generated with <tool>" lines,
 *   co-author trailers of AI tools and links to AI tool sessions. Plain
 *   mentions of a tool are allowed.
 * - "description": fails when a pull request is not ready for review: its
 *   title is not in semantic-release style, or its description lacks a
 *   section of .github/pull_request_template.md, leaves a required section
 *   empty or leaves a checklist item unchecked. Drafts and pull requests of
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
  String.raw`CodeWhisperer|Jules|an? AI\b|AI\b|an? LLM\b|LLM\b)`

/** AI tool identities in commit trailers (names and e-mail addresses) */
const TRAILER_IDENTITY = new RegExp(
  [
    String.raw`noreply@anthropic\.com`,
    String.raw`@openai\.com`,
    String.raw`cursoragent@cursor\.com`,
    String.raw`\bCopilot@users\.noreply\.github\.com`,
    'devin-ai-integration',
    'gemini-code-assist',
    'google-labs-jules',
    String.raw`noreply@aider\.chat`,
    String.raw`\bClaude (?:Code|Opus|Sonnet|Haiku|Fable)\b`,
    String.raw`\b(?:ChatGPT|OpenAI Codex|GPT-?\d[\w.]*|Cursor Agent|Devin AI|Gemini Code Assist)\b`,
  ].join('|'),
  'i',
)

const RULES = [
  {
    name: '"Generated with" line',
    regex: new RegExp(
      String.raw`\b(?:generated|created|written|authored|made|built|produced)\s+` +
        String.raw`(?:with|by|using|via)\s+(?:the\s+help\s+of\s+)?\[?(${TOOL})`,
      'gi',
    ),
    /** "created with cursor" is about the mouse cursor, "Cursor" the tool */
    ignore: (match) => match[1] === 'cursor',
  },
  {
    name: 'AI tool trailer',
    regex: /^[ \t]*([A-Za-z][\w-]*-by|Made-with)[ \t]*:.*$/gim,
    ignore: (match) =>
      !/^(?:assisted|generated|ai-assisted|ai-generated)-by$/i.test(match[1]) &&
      !/^made-with$/i.test(match[1]) &&
      !TRAILER_IDENTITY.test(match[0]),
  },
  {
    name: 'link to an AI tool',
    regex:
      /\b(?:claude\.(?:ai|com)\/(?:code|claude-code)|chatgpt\.com\/codex|cursor\.com\/(?:agents|background-agent)|app\.devin\.ai|jules\.google)\S*/gi,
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
    .sort((a, b) => a.line - b.line)
    .filter(({ line }) => !lines.has(line) && lines.add(line))
}

/** Conventional commit types that semantic-release understands */
const TITLE =
  /^(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(?:\([\w ./-]+\))?!?: \S/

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
  return text.replaceAll('`', '').replace(/\s+/g, ' ').trim().toLowerCase()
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
    const heading = /^(#{2,4})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) {
      current = { heading: heading[2], level: heading[1].length, content: '' }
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
  return [...markdown.matchAll(/^\s*[-*] \[([ xX])\] (.+)$/gm)].map(
    (match) => ({ text: match[2].trim(), checked: match[1] !== ' ' }),
  )
}

/**
 * Find what keeps a pull request from being ready for review.
 *
 * Sections are the level 3 headings of the template; a heading that
 * contains "(optional)" may be left empty. Every checklist item of the
 * template must be in the description and checked.
 *
 * @param {Object} options
 * @param {string} options.title - Title of the pull request
 * @param {string} options.body - Description of the pull request
 * @param {string} options.template - Pull request template
 * @returns {string[]} Problems, empty when the pull request is ready
 */
export function findDescriptionProblems({ title, body, template }) {
  const problems = []
  if (!TITLE.test(title ?? '')) {
    problems.push(
      `The title "${title}" is not in semantic-release style, e.g. "fix(scope): describe the fix".`,
    )
  }
  const templateText = stripHtmlComments(template)
  const bodyText = stripHtmlComments(body ?? '')
  const bodySections = sections(bodyText)
  const checklistItems = new Map(
    checklist(bodyText).map((item) => [normalize(item.text), item]),
  )
  const templateSections = sections(templateText)
  for (const [index, section] of templateSections.entries()) {
    if (section.level !== 3) continue
    const found = bodySections.findIndex(
      (s) => normalize(s.heading) === normalize(section.heading),
    )
    if (found === -1) {
      problems.push(`The section "${section.heading}" is missing.`)
      continue
    }
    const items = checklist(sectionContent(templateSections, index))
    if (items.length > 0) {
      for (const item of items) {
        const match = checklistItems.get(normalize(item.text))
        if (match === undefined) {
          problems.push(`The checklist item "${item.text}" is missing.`)
        } else if (!match.checked) {
          problems.push(`The checklist item "${item.text}" is not checked.`)
        }
      }
    } else if (
      !/\(optional\)/i.test(section.heading) &&
      sectionContent(bodySections, found).trim() === ''
    ) {
      problems.push(`The section "${section.heading}" is empty.`)
    }
  }
  return problems
}

/**
 * Text of a commit message file as git will store it: without comment lines
 * and without the diff that `git commit --verbose` appends.
 *
 * @param {string} content - Content of the commit message file
 * @returns {string} Commit message
 */
function stripCommitComments(content) {
  const scissors = content.indexOf(
    '# ------------------------ >8 ------------------------',
  )
  const message = scissors === -1 ? content : content.slice(0, scissors)
  return message
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
}

/**
 * Call the GitHub REST API with the token of the workflow run.
 *
 * @param {string} path - API path, e.g. "/repos/owner/name/pulls/1"
 * @returns {Promise<Object>} Parsed JSON response
 */
async function github(path) {
  const response = await fetch(
    `${process.env.GITHUB_API_URL ?? 'https://api.github.com'}${path}`,
    {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        'x-github-api-version': '2022-11-28',
      },
    },
  )
  if (!response.ok) {
    throw new Error(
      `GitHub API ${path}: ${response.status} ${await response.text()}`,
    )
  }
  return response.json()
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
 * Messages of all commits of a pull request.
 *
 * @param {Object} pull - Pull request
 * @returns {Promise<{where: string, text: string}[]>} Commit messages
 */
async function commitMessages(pull) {
  const texts = []
  for (let page = 1; ; page++) {
    const commits = await github(
      `/repos/${process.env.GITHUB_REPOSITORY}/pulls/${pull.number}/commits?per_page=100&page=${page}`,
    )
    for (const { sha, commit } of commits) {
      texts.push({ where: `commit ${sha.slice(0, 7)}`, text: commit.message })
    }
    if (commits.length < 100) {
      return texts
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

const ATTRIBUTION_HELP = `Please remove the attribution to AI tools listed above. Using AI tools is fine, but
commit messages and pull request descriptions should not credit them (see CONTRIBUTING.md).`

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
  if (args[0] === '--file' && args[1]) {
    texts = [
      {
        where: 'commit message',
        text: stripCommitComments(readFileSync(args[1], 'utf8')),
      },
    ]
    help = `${ATTRIBUTION_HELP}
The commit was not created. Remove those lines and commit again.`
  } else {
    const pull = await currentPullRequest()
    texts = [
      { where: 'pull request title', text: pull.title ?? '' },
      { where: 'pull request description', text: pull.body ?? '' },
      ...(await commitMessages(pull)),
    ]
    help = `${ATTRIBUTION_HELP}
- Title or description: edit it on GitHub, and this check runs again.
- Commit messages: reword them (e.g. "git rebase -i" with "reword", or
  "git commit --amend" for the last commit), then push with "git push --force-with-lease".`
  }
  const problems = texts.flatMap(({ where, text }) =>
    findAttribution(text).map(
      ({ rule, line, text: lineText }) =>
        `${where}, line ${line}: ${rule}: ${lineText}`,
    ),
  )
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
except the optional ones, and every checklist item checked. Edit it on GitHub, and this
check runs again. Mark the pull request as a draft while it is not ready.`,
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
  run(args).catch((error) => {
    console.error(error)
    process.exit(2)
  })
}
