import assert from "node:assert/strict"
import test from "node:test"
import { a2uiTheme } from "./a2ui-theme.js"
import { isBlockedByChecks, isSafeHref, resolveButtonProps } from "./button-behavior.js"
import {
  DIAGRAM_CENTER,
  DIAGRAM_RADIUS,
  buildDiagramModel,
  explorableDiagramSchema,
} from "./explorable-diagram-schema.js"

test("explorableDiagramSchema validates valid diagrams and enforces part bounds", () => {
  const valid = {
    title: "Photosynthesis",
    parts: [
      {
        label: "Chloroplast",
        summary: "Captures light",
        details: "Converts solar energy into chemical intermediates.",
        linksTo: ["Calvin Cycle"],
      },
      {
        label: "Calvin Cycle",
        summary: "Fixes carbon",
        details: "Uses ATP and NADPH to build sugars.",
      },
    ],
  }

  assert.equal(explorableDiagramSchema.safeParse(valid).success, true)
  assert.equal(
    explorableDiagramSchema.safeParse({ title: "Too small", parts: [valid.parts[0]] }).success,
    false,
  )
  assert.equal(
    explorableDiagramSchema.safeParse({
      title: "Too many",
      parts: Array.from({ length: 11 }, (_, i) => ({
        label: `Part ${i}`,
        summary: "Summary",
        details: "Details",
      })),
    }).success,
    false,
  )
})

test("buildDiagramModel computes ring spots, normalizes links, and returns linkedIndices", () => {
  const parts = [
    { label: "Heart", summary: "Pumps blood", details: "...", linksTo: [" arteries ", "HEART", "Missing"] },
    { label: "Arteries", summary: "Carry away", details: "...", linksTo: ["Capillaries", "capillaries"] },
    { label: "Capillaries", summary: "Exchange", details: "..." },
  ]

  const model = buildDiagramModel(parts)
  assert.equal(model.spots.length, 3)
  assert.equal(Math.round(model.spots[0].x), DIAGRAM_CENTER)
  assert.equal(Math.round(model.spots[0].y), DIAGRAM_CENTER - DIAGRAM_RADIUS)

  assert.deepEqual(model.links, [
    { from: 0, to: 1 },
    { from: 1, to: 2 },
  ])

  assert.deepEqual([...model.linkedIndices(0)], [1])
  assert.deepEqual([...model.linkedIndices(1)].sort(), [0, 2])
  assert.deepEqual([...model.linkedIndices(2)], [1])
  assert.equal(model.linkedIndices(-1).size, 0)
  assert.equal(model.linkedIndices(99).size, 0)
})

test("isSafeHref permits http, https, and mailto while blocking unsafe schemes", () => {
  assert.equal(isSafeHref("https://example.com"), true)
  assert.equal(isSafeHref("  HTTP://example.com/path "), true)
  assert.equal(isSafeHref("mailto:tutor@example.com"), true)
  assert.equal(isSafeHref("javascript:alert(1)"), false)
  assert.equal(isSafeHref("data:text/html,<script>"), false)
  assert.equal(isSafeHref("/relative/path"), false)
  assert.equal(isSafeHref(null), false)
})

test("resolveButtonProps and isBlockedByChecks compute label, icon name, disabled, and solid", () => {
  assert.deepEqual(resolveButtonProps({ children: "Go", variant: "primary" }), {
    label: "Go",
    name: undefined,
    disabled: false,
    solid: true,
  })
  assert.deepEqual(resolveButtonProps({ icon: "send", variant: "solid", loading: true }), {
    label: undefined,
    name: "send",
    disabled: true,
    solid: true,
  })
  assert.equal(isBlockedByChecks([{ valid: false, severity: "warning" }]), false)
  assert.equal(isBlockedByChecks([{ valid: false }]), true)
  assert.equal(isBlockedByChecks([false]), true)
  assert.equal(resolveButtonProps({ label: "Save", checks: [{ valid: false, severity: "error" }] }).disabled, true)
})

test("checks in CopilotKit's resolved shape block only while a condition fails", () => {
  const check = (valid) => ({ condition: valid ? { valid: true } : { valid: false, code: "required" }, message: "Answer" })
  assert.equal(isBlockedByChecks([check(true), check(true)]), false)
  assert.equal(isBlockedByChecks([check(true), check(false)]), true)
})

test("a2uiTheme maps shadcn CSS variables in both light and dark scopes", () => {
  assert.equal(a2uiTheme["--a2ui-font-family"], "'Geist Variable', sans-serif")
  assert.equal(a2uiTheme["--a2ui-color-accent"], "var(--primary)")
  assert.equal(a2uiTheme["--a2ui-color-surface"], "var(--card)")
  assert.equal(a2uiTheme.dark["--a2ui-color-accent"], "var(--primary)")
  assert.equal(a2uiTheme.dark["--a2ui-color-surface"], "var(--card)")
  assert.equal(a2uiTheme.dark["--a2ui-color-border-control"], "var(--input)")
})
