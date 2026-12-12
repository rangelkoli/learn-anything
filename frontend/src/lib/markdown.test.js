import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Streamdown } from 'streamdown'
import { REHYPE_PLUGINS, renderInlineMath } from './markdown.js'

const render = (markdown) =>
  renderToStaticMarkup(createElement(Streamdown, { mode: 'static', rehypePlugins: REHYPE_PLUGINS }, markdown))

test('display math is typeset by KaTeX', () => {
  const html = render('Formula:\n\n$$\nA = P\\left(1 + \\frac{r}{n}\\right)^{nt}\n$$')
  assert.match(html, /class="katex-display"/)
  assert.match(html, /class="katex-mathml"/)
})

test('inline math in double dollars is typeset, and single dollars stay money', () => {
  const html = render('Here $$A$$ is the amount. It costs $5 and then $10.')
  assert.match(html, /class="katex"/)
  assert.doesNotMatch(html, /katex-display/)
  assert.match(html, /\$5 and then \$10/)
})

test('a formula alone on one line is typeset as a display formula', () => {
  const html = render('The formula is\n\n$$A = P(1 + r)^n$$\n\nwhere $$A$$ is the amount.')
  assert.equal(html.match(/class="katex-display"/g)?.length, 1)
  assert.equal(html.match(/class="katex"/g)?.length, 2)
})

test('raw HTML from the model is still sanitized', () => {
  const html = render('<img src="x" onerror="alert(1)"> <script>alert(1)</script> ok')
  assert.doesNotMatch(html, /onerror|<script/)
})

test('renderInlineMath typesets $$ spans in plain strings and keeps money', () => {
  const html = renderToStaticMarkup(renderInlineMath('Power $$P = \\frac{V^2}{R}$$ costs $5'))
  assert.equal(html.match(/class="katex"/g)?.length, 1)
  assert.match(html, /^Power <span>.*<\/span> costs \$5$/)
  assert.equal(renderToStaticMarkup(renderInlineMath('<b>plain</b>')), '&lt;b&gt;plain&lt;/b&gt;')
})
