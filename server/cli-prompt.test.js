import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GENERATIVE_UI_CONTEXT_DESCRIPTION } from '@copilotkit/shared'
import { buildSystemPrompt, buildTranscript, summarizeRenderUI } from './cli-prompt.js'

const renderCall = (components) => ({
  id: 'c1',
  type: 'function',
  function: {
    name: 'render_ui',
    arguments: JSON.stringify({
      target: 'chat',
      operations: [{ createSurface: { surfaceId: 's1', components } }],
    }),
  },
})

test('buildSystemPrompt orders tutor, guide, rules and appends other context', () => {
  const prompt = buildSystemPrompt({
    tutorPrompt: 'TUTOR',
    context: [
      { description: 'Extra', value: 'EXTRA VALUE' },
      { description: GENERATIVE_UI_CONTEXT_DESCRIPTION, value: 'GUIDE VALUE' },
    ],
  })
  const at = (s) => prompt.indexOf(s)
  assert.ok(at('TUTOR') >= 0 && at('TUTOR') < at('GUIDE VALUE'))
  assert.ok(at('GUIDE VALUE') < at('Never update or delete a surface'))
  assert.ok(prompt.includes('## Extra\nEXTRA VALUE'))
  assert.ok(prompt.includes('render_ui'))
})

test('buildTranscript with one message is its text', () => {
  assert.equal(buildTranscript([{ id: '1', role: 'user', content: 'Hi' }]), 'Hi')
})

test('buildTranscript renders a conversation', () => {
  const out = buildTranscript([
    { id: '1', role: 'user', content: 'Hi' },
    { id: '2', role: 'assistant', content: 'Hello' },
    { id: '3', role: 'user', content: 'More' },
  ])
  assert.equal(
    out,
    'Conversation so far:\n\nUser: Hi\n\nAssistant: Hello\n\nUser: More\n\nReply to the last User message.',
  )
})

test('buildTranscript summarizes render_ui calls', () => {
  const out = buildTranscript([
    { id: '1', role: 'user', content: 'Hi' },
    {
      id: '2',
      role: 'assistant',
      content: 'Here',
      toolCalls: [renderCall([{ id: 'a', component: 'ExplorableDiagram', title: 'Photosynthesis' }])],
    },
    { id: '3', role: 'user', content: 'More' },
  ])
  assert.ok(out.includes('[rendered: ExplorableDiagram "Photosynthesis"]'))
})

test('buildTranscript puts a visual where its marker stood', () => {
  const call = renderCall([{ id: 'a', component: 'Slider' }])
  const out = buildTranscript([
    { id: '1', role: 'user', content: 'Hi' },
    { id: '2', role: 'assistant', content: 'Try it.\n[[surface:c1]]\n---\nDone', toolCalls: [call] },
    { id: '3', role: 'user', content: 'More' },
  ])
  assert.ok(out.includes('Assistant: Try it.\n[rendered: Slider]\n---\nDone\n\nUser: More'))
})

test('buildTranscript passes on board notes and no other system message', () => {
  const out = buildTranscript([
    { id: '1', role: 'user', content: 'Hi' },
    { id: '2', role: 'assistant', content: 'Hello' },
    { id: 'board-note:a', role: 'system', content: 'Seen parts 1 to 2.' },
    { id: 'x', role: 'system', content: 'SECRET' },
    { id: '3', role: 'user', content: 'More' },
  ])
  assert.ok(out.includes('Assistant: Hello\n\n[Seen parts 1 to 2.]\n\nUser: More'))
  assert.ok(!out.includes('SECRET'))
})

test('buildTranscript reads text parts of array content', () => {
  const out = buildTranscript([
    { id: '1', role: 'assistant', content: 'x' },
    { id: '2', role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image', url: 'u' }, { type: 'text', text: 'b' }] },
  ])
  assert.ok(out.includes('User: a\nb'))
})

test('buildTranscript skips tool and activity messages', () => {
  const out = buildTranscript([
    { id: '1', role: 'user', content: 'Hi' },
    { id: '2', role: 'tool', content: 'TOOLRESULT', toolCallId: 'c' },
    { id: '3', role: 'activity', content: 'ACT' },
    { id: '4', role: 'user', content: 'Yo' },
  ])
  assert.ok(!out.includes('TOOLRESULT') && !out.includes('ACT'))
})

test('summarizeRenderUI', () => {
  assert.equal(summarizeRenderUI('not json'), '[rendered a visual]')
  assert.equal(summarizeRenderUI('{}'), '[rendered a visual]')
  const args = renderCall([{ id: 'a', component: 'Card' }, { id: 'b', component: 'Text' }, { id: 'c', component: 'Card' }]).function.arguments
  assert.equal(summarizeRenderUI(args), '[rendered: Card, Text]')
})

test('summarizeRenderUI lists the text a visual showed, so later turns can refer to it', () => {
  const args = renderCall([
    { id: 'card', component: 'Card', child: 'q1' },
    {
      id: 'q1',
      component: 'RadioGroup',
      label: '1. Which planet is the largest?',
      value: { '@path': '/answers/q1' },
      direction: 'col',
      options: ['Saturn', 'Jupiter'],
    },
    { id: 'go', component: 'Button', label: 'Submit', variant: 'primary', onClick: { event: { name: 'submit' } } },
    {
      id: 'd',
      component: 'ExplorableDiagram',
      title: 'Leaf',
      parts: [{ name: 'Stomata', summary: 'Pores', linksTo: [{ target: 'x', label: 'lets in CO2' }] }],
    },
  ]).function.arguments
  const out = summarizeRenderUI(args)
  assert.ok(out.startsWith('[rendered: Card, RadioGroup, Button, ExplorableDiagram "Leaf"]\n'))
  assert.ok(out.includes('- RadioGroup: 1. Which planet is the largest? | Saturn | Jupiter'))
  assert.ok(out.includes('- Button: Submit'))
  assert.ok(out.includes('- ExplorableDiagram: Leaf | Stomata | Pores | lets in CO2'))
  assert.ok(!/primary|col|answers|submit\b|card|q1/.test(out.split('\n').slice(1).join('\n')))
})

test('summarizeRenderUI caps a huge visual', () => {
  const big = renderCall([{ id: 't', component: 'Text', text: 'x'.repeat(10000) }]).function.arguments
  assert.ok(summarizeRenderUI(big).length <= 4000)
})

test('buildTranscript ignores non-chat messages when deciding the first turn', () => {
  const user = { id: '2', role: 'user', content: 'Hi' }
  assert.equal(buildTranscript([{ id: '1', role: 'system', content: 'S' }, user]), 'Hi')
  assert.equal(buildTranscript([{ id: '1', role: 'activity', content: 'A' }, user]), 'Hi')
})
