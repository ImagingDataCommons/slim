#!/usr/bin/env node
/**
 * Fails when a commit message, or the title or description of a pull
 * request, attributes the change to an AI tool: "Generated with <tool>"
 * lines, co-author trailers of AI tools and links to AI tool sessions.
 *
 * Plain mentions of a tool are allowed; only attribution text is flagged.
 *
 * Usage:
 *   node .github/scripts/check-ai-attribution.mjs --file <path>
 *     Checks one commit message file (used by the husky commit-msg hook).
 *   node .github/scripts/check-ai-attribution.mjs --pull-request
 *     Checks the pull request of the current GitHub Actions run: its title,
 *     its description and the messages of all of its commits.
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
 * Collect the texts of the pull request of the current workflow run.
 *
 * @returns {Promise<{where: string, text: string}[]>} Titles, description and commit messages
 */
async function pullRequestTexts() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const repo = process.env.GITHUB_REPOSITORY
  const number = event.pull_request.number
  /** Read the pull request again, the event may predate an edit */
  const pull = await github(`/repos/${repo}/pulls/${number}`)
  const texts = [
    { where: 'pull request title', text: pull.title ?? '' },
    { where: 'pull request description', text: pull.body ?? '' },
  ]
  for (let page = 1; ; page++) {
    const commits = await github(
      `/repos/${repo}/pulls/${number}/commits?per_page=100&page=${page}`,
    )
    for (const { sha, commit } of commits) {
      texts.push({ where: `commit ${sha.slice(0, 7)}`, text: commit.message })
    }
    if (commits.length < 100) {
      break
    }
  }
  return texts
}

const HELP = `Please remove the attribution to AI tools listed above. Using AI tools is fine, but
commit messages and pull request descriptions should not credit them (see CONTRIBUTING.md).`

const HELP_PULL_REQUEST = `${HELP}
- Title or description: edit it on GitHub, and this check runs again.
- Commit messages: reword them (e.g. "git rebase -i" with "reword", or
  "git commit --amend" for the last commit), then push with "git push --force-with-lease".`

const HELP_COMMIT = `${HELP}
The commit was not created. Remove those lines and commit again.`

async function main() {
  const args = process.argv.slice(2)
  let texts
  let help = HELP_COMMIT
  if (args[0] === '--file' && args[1]) {
    texts = [
      {
        where: 'commit message',
        text: stripCommitComments(readFileSync(args[1], 'utf8')),
      },
    ]
  } else if (args[0] === '--pull-request') {
    texts = await pullRequestTexts()
    help = HELP_PULL_REQUEST
  } else {
    console.error(
      'Usage: check-ai-attribution.mjs --file <path> | --pull-request',
    )
    process.exit(2)
  }

  const problems = texts.flatMap(({ where, text }) =>
    findAttribution(text).map((finding) => ({ where, ...finding })),
  )
  if (problems.length === 0) {
    console.log(`No AI attribution found (${texts.length} text(s) checked).`)
    return
  }

  for (const { where, rule, line, text } of problems) {
    const message = `${where}, line ${line}: ${rule}: ${text}`
    console.error(
      process.env.GITHUB_ACTIONS
        ? `::error title=AI attribution::${message}`
        : message,
    )
  }
  console.error(`\n${help}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = problems
      .map(
        ({ where, rule, text }) =>
          `| ${where} | ${rule} | \`${text.replaceAll('|', '\\|').replaceAll('`', "'")}\` |`,
      )
      .join('\n')
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### AI attribution found\n\n| Where | Rule | Text |\n| --- | --- | --- |\n${rows}\n\n${help}\n`,
    )
  }
  process.exit(1)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error)
    process.exit(2)
  })
}
