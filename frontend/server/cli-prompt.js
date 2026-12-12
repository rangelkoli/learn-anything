import { GENERATIVE_UI_CONTEXT_DESCRIPTION } from '@copilotkit/shared'
import { NOTE_ID_PREFIX, surfaceMarker } from '../src/lib/board.js'

export const OUTPUT_RULES = `## Output format
Your reply is written on a whiteboard, one part at a time. The learner reads a part, then presses Next for the following one.

### Parts
Separate parts with a line containing only ---. Each part is one idea: at most 25 words of markdown, plus at most one drawing or one interactive visual. Use 4 to 8 parts. A simple question needs only 1 to 3. Start with the first idea: no introduction, no title, no headings, and no repeating the question.

### Drawings
Draw with a fenced block whose info string is draw, then a kind, then a short name:

\`\`\`draw flow orbit
sun: The Sun {red}
earth: Earth
sun -> earth: pulls {red}
\`\`\`

The app places everything, so never give coordinates for layout. One item per line, in one of these seven kinds:
- flow: boxes and arrows, for structure or cause and effect. "id: Label" is a box, "id -> id: label" is an arrow. At most 6 boxes.
- tree: one thing that splits into others, for hierarchies, categories, decisions, recursion and search trees. "id: Label" is a box, "parent -> child" puts the child below it, and "parent -> child: yes" labels the branch. Each child has one parent, so boxes that say the same thing need different ids. Children stand left to right in the order you write them. At most 10 boxes and 4 side by side.
- cycle: steps that repeat. Each line is one step, in order. 3 to 6 steps.
- timeline: each line is "when | what happened".
- compare: the first line is the headers, "A | B". Each further line is a row, "about A | about B". 2 or 3 columns.
- array: a row of numbered cells, for lists, strings, memory and step-by-step algorithms. "5 | 2 | 8" is a row, "after: 2 | 5 | 8" is a row with a name, and "low -> 0" points at cell 0 of the row above it. Positions start at 0 and are printed for you. Show a change by adding a new row. Colour a cell by ending it with the colour: "5 | 2 {red} | 8". At most 10 cells and 5 rows.
- axes: a graph. "x: axis label", "y: axis label", "curve: name | 0,0 1,1 2,4 3,9" with 5 or more points, and "point: 2,4 | label".

To build a drawing up over several parts, write another draw block with the same kind and name in a later part, holding only the new lines. Never repeat lines that are already drawn. Prefer building one drawing up in steps over starting new ones, and draw in most parts.

Labels in drawings are a few words of plain text: no markdown and no LaTeX. Write x² or √x in Unicode.

### Colours
End a line of a drawing with {blue}, {red} or {green} to colour it. In your words, [gravity]{red} colours a word. Use a colour only to tie a word to the matching piece of the drawing, in the same colour. Everything else stays uncoloured.

### Ending
After the last part, suggest 2 or 3 short follow-up questions the learner could ask, one per line:

\`\`\`next
Why don't planets fall into the Sun?
What would happen without gravity?
\`\`\`

### Math
Write math as LaTeX inside double dollar signs, never single ones: inline as $$a^2 + b^2$$ within the sentence, and a standalone formula with $$ alone on the line before and after it. A single dollar sign always means money.

### Interactive visuals
Explain with drawings. Use render_ui only for what a drawing can't do: a quiz the learner asked for, a slider to experiment with, or a chart of real data. Put each one in a part of its own, with a short sentence above it.

To show one, write a fenced code block whose info string is \`render_ui\`, containing the exact arguments JSON for render_ui, for example:

\`\`\`render_ui
{"target":"chat","operations":[...]}
\`\`\`

Each render_ui fence must start on its own line. Never use the ExplorableDiagram component: it is retired, and a draw block replaces it.

Write the JSON in a render_ui block indented, one property per line, never minified: on a single line the closing brackets of nested lists get miscounted, and the whole visual is lost.

Inside render_ui, $$ math renders only in a Markdown component's text and in RadioGroup, Radio and CheckBox labels and options. Every other text (Text, Title, other labels, buttons) shows dollar signs literally: put the formula in a Math component, whose value is the LaTeX with no dollar signs, or write it in plain Unicode such as x². render_ui is JSON, so write every LaTeX backslash twice: \\\\frac.

Always create a new surface with a fresh \`surfaceId\`. Never update or delete a surface from an earlier turn, even though the guide lists them. These rules override the guide. You may use values the learner entered in earlier surfaces as context.

Never wrap the whole reply in a code fence.`

export function buildSystemPrompt({ tutorPrompt, context = [] }) {
  const guide = context.find((entry) => entry.description === GENERATIVE_UI_CONTEXT_DESCRIPTION)
  const others = context
    .filter((entry) => entry !== guide)
    .map((entry) => `## ${entry.description}\n${entry.value}`)
  return [tutorPrompt, guide?.value, OUTPUT_RULES, ...others].filter(Boolean).join('\n\n')
}

const textOf = (content) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
}

// Props that wire or style a component rather than show something: ids, layout, bindings, events.
const NON_CONTENT_KEYS = new Set([
  'id', 'component', 'child', 'children', 'target', 'variant', 'direction', 'axis', 'align', 'justify',
  'size', 'weight', 'usageHint', 'icon', 'onClick', 'action', 'checks', 'submit', 'disabled',
])
const SUMMARY_LIMIT = 4000

// The visible text of one component: its strings, including inside lists and nested objects
// (diagram parts, link labels), but not data bindings or function calls.
function visibleText(value, key, out) {
  if (NON_CONTENT_KEYS.has(key)) return out
  if (typeof value === 'string') {
    if (value.trim()) out.push(value.trim())
  } else if (Array.isArray(value)) {
    for (const item of value) visibleText(item, undefined, out)
  } else if (value && typeof value === 'object' && !('@path' in value) && !('@call' in value)) {
    for (const [k, v] of Object.entries(value)) visibleText(v, k, out)
  }
  return out
}

export function summarizeRenderUI(argsJson) {
  let args
  try {
    args = JSON.parse(argsJson)
  } catch {
    return '[rendered a visual]'
  }
  const names = []
  const lines = []
  let title
  for (const operation of Array.isArray(args?.operations) ? args.operations : []) {
    const components = [operation?.createSurface?.components, operation?.updateComponents?.components]
    for (const list of components) {
      for (const node of Array.isArray(list) ? list : []) {
        if (typeof node?.component !== 'string') continue
        if (!names.includes(node.component)) names.push(node.component)
        if (title === undefined && typeof node.title === 'string') title = node.title
        const text = visibleText(node, undefined, [])
        if (text.length) lines.push(`- ${node.component}: ${text.join(' | ')}`)
      }
    }
  }
  if (!names.length) return '[rendered a visual]'
  const header = `[rendered: ${names.join(', ')}${title === undefined ? '' : ` ${JSON.stringify(title)}`}]`
  // Later turns see what the visual showed (quiz questions, diagram parts), not just its type.
  const summary = lines.length ? `${header}\n${lines.join('\n')}` : header
  return summary.length > SUMMARY_LIMIT ? `${summary.slice(0, SUMMARY_LIMIT - 1)}…` : summary
}

export function buildTranscript(messages) {
  const turns = []
  for (const message of messages) {
    if (message.role === 'user') {
      turns.push({ role: 'user', text: `User: ${textOf(message.content)}`, raw: textOf(message.content) })
    } else if (message.role === 'assistant') {
      let text = textOf(message.content)
      const rest = []
      for (const call of message.toolCalls ?? []) {
        if (call?.function?.name !== 'render_ui') continue
        const summary = summarizeRenderUI(call.function.arguments)
        // Answers from before the whiteboard have no marker saying where the visual stood.
        const marker = surfaceMarker(call.id)
        if (text.includes(marker)) text = text.replace(marker, () => summary)
        else rest.push(summary)
      }
      turns.push({ role: 'assistant', text: [`Assistant: ${text}`, ...rest].join('\n') })
    } else if (message.role === 'system' && message.id?.startsWith(NOTE_ID_PREFIX) && turns.length) {
      turns.push({ role: 'note', text: `[${textOf(message.content)}]` })
    }
  }
  if (turns.length === 1) return turns[0].raw ?? ''
  return `Conversation so far:\n\n${turns.map((turn) => turn.text).join('\n\n')}\n\nReply to the last User message.`
}
