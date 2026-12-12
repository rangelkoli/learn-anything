import { parseAnswer } from './board.js'
import { textOf } from './outline.js'

export function revisionCards(chat) {
  const cards = []
  for (const exchange of chat.exchanges) {
    const question = textOf(exchange.messages[0]?.content).trim()
    const reply = exchange.messages.filter(message => message.role === 'assistant')
      .map(message => textOf(message.content)).join('\n\n')
    const { chunks } = parseAnswer(reply)
    const explanation = chunks.map(chunk => chunk.text).filter(Boolean).join('\n\n')
    if (question && explanation) cards.push({ question, explanation })
  }
  return cards
}
