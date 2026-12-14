import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanCss, describePictures, readPicture } from './picture.js'

const at = (part, text) => text.split('\n').map((line) => ({ text: line, at: part }))

test('a picture has one layer per part, in order', () => {
  const lines = [...at(2, 'desc: A heart.\n<rect/>\n  <circle/>'), ...at(4, '<path/>'), ...at(5, '  DESC:  A heart with valves. \n<text>x</text>')]
  assert.deepEqual(readPicture(lines), [
    { at: 2, desc: 'A heart.', svg: '<rect/>\n  <circle/>' },
    { at: 4, desc: 'A heart.', svg: '<path/>' },
    { at: 5, desc: 'A heart with valves.', svg: '<text>x</text>' },
  ])
})

test('only the first desc line is the description, wherever it stands', () => {
  assert.deepEqual(readPicture(at(1, '<g/>\ndesc: One\ndesc: Two')), [{ at: 1, desc: 'One', svg: '<g/>\ndesc: Two' }])
  assert.deepEqual(readPicture([...at(1, 'desc: One'), ...at(2, 'desc:\n<g/>')])[1], { at: 2, desc: 'One', svg: '<g/>' })
  assert.deepEqual(readPicture(at(1, '<g/>')), [{ at: 1, desc: '', svg: '<g/>' }])
  assert.deepEqual(readPicture([]), [])
})

test('describePictures replaces each picture with what it showed', () => {
  const content = [
    'One', '', '```draw picture heart', 'desc: A heart.', '<style>', 'a > b {}', '</style>', '```', '---', 'Two ',
    '  ````draw PICTURE', '<rect/>', '````', '```draw pictures', 'desc: kept', '```', '```draw flow f', 'a -> b', '```', '',
  ].join('\n')
  assert.equal(
    describePictures(content),
    'One\n\n[You drew a picture here: A heart.]\n---\nTwo \n[You drew a picture here.]\n```draw pictures\ndesc: kept\n```\n```draw flow f\na -> b\n```\n',
  )
})

test('describePictures leaves everything else byte for byte', () => {
  for (const content of ['', '\n', 'A\r\nB\r\n\r\n', '```yaml\n```draw picture x\n---\n```\nend  \n', '```draw axes\n1\n', 'say draw picture']) {
    assert.equal(describePictures(content), content)
  }
  assert.equal(describePictures('A\r\n```draw picture x\r\ndesc: B\r\n```\r\nC\r\n'), 'A\r\n[You drew a picture here: B]\nC\r\n')
})

test('describePictures handles a block that was never closed', () => {
  assert.equal(describePictures('A\n```draw picture x\ndesc: B\n<rect'), 'A\n[You drew a picture here: B]')
  assert.equal(describePictures('A\n```draw picture'), 'A\n[You drew a picture here.]')
})

test('cleanCss drops CSS that could load something or hide from the checks', () => {
  const hostile = [
    'a { background: u\\72l(https://x.test) }',
    'a { content: "\\"" }',
    '@import "https://x.test/a.css";',
    '@IMPORT url(#a);',
    '@font-face { font-family: X; src: local(X) }',
    '@property --x { syntax: "<url>" }',
    '@keyframes-x { }',
    '@mediax { }',
    'a { fill: url(https://x.test) }',
    'a { fill: url("https://x.test/#a") }',
    "a { fill: URL( '//x.test' ) }",
    'a { fill: url(#ok); mask: url(x.svg#a) }',
    'a { fill: url(/*#*/x) }',
    'a { fill: url( #a) }',
    'a { fill: url() }',
    'a { background: image("x.png") }',
    'a { background: image-set("x.png" 1x) }',
    'a { background: -webkit-image-set("x.png" 1x) }',
    'a { background: src("x.png") }',
  ]
  for (const css of hostile) assert.equal(cleanCss(css), '', css)
})

test('cleanCss keeps what a picture needs', () => {
  const fine = [
    '',
    'M0 0L10 10',
    'url(#a)',
    'a { fill: url( "#ok" ); mask: url(\'#b\'); filter: url( #c ) }',
    '@keyframes beat { to { transform: scale(1.1) } }',
    '@-webkit-keyframes beat { to { opacity: 0 } }',
    '@media (min-width: 1px) { a > b { fill: red !important } }',
  ]
  for (const css of fine) assert.equal(cleanCss(css), css)
})

test('cleanCss names the fonts as the app bundles them', () => {
  const names = {
    Geist: '"Geist Variable"',
    'Source Serif 4': '"Source Serif 4 Variable"',
    "'JetBrains Mono', monospace": "'JetBrains Mono Variable', monospace",
    'Shantell Sans, Geist, cursive': '"Shantell Sans Variable", "Geist Variable", cursive',
    'a { font: 600 22px/1.2 "Geist" } b { font-family: geist }': 'a { font: 600 22px/1.2 "Geist Variable" } b { font-family: "geist Variable" }',
    'font-family:Geist!important;fill:red': 'font-family:"Geist Variable"!important;fill:red',
  }
  for (const [css, mapped] of Object.entries(names)) {
    assert.equal(cleanCss(css), mapped)
    assert.equal(cleanCss(mapped), mapped, 'a bundled name is left alone')
  }
  for (const css of ['"Geist Mono"', 'Geist Mono, x', '.geist, .b { fill: red }', '#geist { }', 'Geist Variable, x']) assert.equal(cleanCss(css), css)
})
