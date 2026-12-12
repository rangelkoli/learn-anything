import {
  createGenerativeUI,
  standardUI,
  useGenerativeUIAccessibility,
} from "@copilotkit/react-core/v2/generative-ui"
import { Streamdown } from "streamdown"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { ExplorableDiagram } from "@/components/explorable-diagram"
import { explorableDiagramSchema } from "@/lib/explorable-diagram-schema"
import { isSafeHref, resolveButtonProps } from "@/lib/button-behavior"
import { REHYPE_PLUGINS, renderInlineMath } from "@/lib/markdown"

function ShadcnButton(p) {
  const a11y = useGenerativeUIAccessibility()
  const b = resolveButtonProps(p)

  return (
    <Button
      {...a11y}
      aria-label={a11y["aria-label"] ?? b.name}
      type={p.submit ? "submit" : "button"}
      disabled={b.disabled}
      variant={b.solid ? "default" : "outline"}
      onClick={(e) => {
        if (p.submit && e.currentTarget.form) return
        const href = typeof p.href === "string" ? p.href.trim() : ""
        if (href) {
          if (isSafeHref(href)) window.open(href, "_blank", "noopener,noreferrer")
          return
        }
        if (p.copy) {
          navigator.clipboard?.writeText(String(p.copy))
          return
        }
        p.onClick?.({})
      }}
    >
      {b.label ?? b.name}
    </Button>
  )
}

function ShadcnBadge(p) {
  const a11y = useGenerativeUIAccessibility()
  return (
    <Badge {...a11y} variant={p.variant === "outline" ? "outline" : "secondary"}>
      {p.label ?? p.children}
    </Badge>
  )
}

function ShadcnDivider(p) {
  return <Separator orientation={p.axis === "vertical" ? "vertical" : "horizontal"} />
}

// The standard Markdown component, with the plugin order that keeps KaTeX output (see lib/markdown).
function MathMarkdown({ text, streaming = false }) {
  return (
    <div className="a2ui-markdown" data-a2ui-std="">
      <Streamdown
        mode={streaming ? "streaming" : "static"}
        parseIncompleteMarkdown={streaming}
        rehypePlugins={REHYPE_PLUGINS}
      >
        {text}
      </Streamdown>
    </div>
  )
}

const math = (value) => (typeof value === "string" && value.includes("$$") ? renderInlineMath(value) : value)

// The standard choice inputs print labels as React children, so typeset labels can be handed
// to the standard component instead of reimplementing it.
function withMathLabels(name) {
  const Standard = standardUI.components.get(name).component
  return function MathLabels(props) {
    const options = props.options?.map((option) =>
      typeof option === "string"
        ? { value: option, label: math(option) }
        : { ...option, label: math(option.label ?? option.value), description: math(option.description) },
    )
    return <Standard {...props} label={math(props.label)} options={options} />
  }
}

export const learnAnythingUI = createGenerativeUI({
  id: "learn-anything/genui@1",
  extends: [standardUI],
  overrides: {
    Button: { component: ShadcnButton },
    Badge: { component: ShadcnBadge },
    Divider: { component: ShadcnDivider },
    Markdown: { component: MathMarkdown },
    RadioGroup: { component: withMathLabels("RadioGroup") },
    Radio: { component: withMathLabels("Radio") },
    CheckBox: { component: withMathLabels("CheckBox") },
  },
  components: {
    ExplorableDiagram: {
      component: ExplorableDiagram,
      description:
        "Retired: never use it in a new answer, write a draw block instead. It stays registered so answers from before the whiteboard still open.",
      props: explorableDiagramSchema,
    },
  },
})
