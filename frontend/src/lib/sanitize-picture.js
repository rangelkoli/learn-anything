import DOMPurify from 'dompurify'
import { cleanCss } from './picture.js'

// DOMPurify compares tag and attribute names in lower case, whatever case they are written in here.
// The outer svg is the one sanitizeLayer wraps around the layer.
const CONFIG = {
  ALLOWED_TAGS: [
    'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath',
    'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'marker', 'filter', 'use', 'style',
    'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix', 'feDiffuseLighting',
    'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR',
    'feGaussianBlur', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting',
    'feSpotLight', 'feTile', 'feTurbulence',
  ],
  // A picture is one image to the keyboard, so nothing in it takes focus.
  FORBID_ATTR: ['tabindex', 'autofocus'],
  // The result lives in a shadow root, where an id can't hide a property of the page.
  SANITIZE_DOM: false,
  RETURN_DOM_FRAGMENT: true,
}

// Its own instance, so these hooks don't run for Streamdown and mermaid.
const purifier = DOMPurify(window)

purifier.addHook('uponSanitizeElement', (node, { tagName }) => {
  if (tagName === 'style') node.textContent = cleanCss(node.textContent)
})

purifier.addHook('uponSanitizeAttribute', (_, attribute) => {
  const { attrName, attrValue } = attribute
  if (attrName === 'href' || attrName === 'xlink:href') {
    attribute.keepAttr = attrValue.startsWith('#')
    return
  }
  const clean = cleanCss(attrValue)
  if (attrValue && !clean) attribute.keepAttr = false
  else if (attrName === 'style' || attrName === 'font-family') attribute.attrValue = clean
})

const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon, text, use'
const UNPAINTED = 'defs, clipPath, mask, pattern, marker'

/** Whether a cleaned layer paints anything. One that doesn't may still hold gradients or CSS for later layers. */
export const paints = (layer) => [...layer.querySelectorAll(SHAPES)].some((shape) => !shape.closest(UNPAINTED))

/**
 * One layer of a picture as nodes that are safe to put on the page.
 * @returns {DocumentFragment}
 */
export function sanitizeLayer(svg) {
  // A model that writes the svg tag itself would otherwise close this one early.
  const inner = svg.replace(/<\/?svg\b[^>]*>/gi, '')
  const canvas = purifier.sanitize(`<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`, CONFIG).querySelector('svg')
  const layer = document.createDocumentFragment()
  layer.append(...(canvas?.childNodes ?? []))
  return layer
}
