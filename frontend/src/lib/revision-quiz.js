import { revisionCards } from './revision-lesson.js'

/**
 * @typedef {{ question: string, answer: string, hint: string | null }} QuizQuestion
 * @typedef {'correct' | 'partial' | 'wrong'} Verdict
 */

/** The questions written for this chat's next review, unless the lesson has grown since. */
export const savedQuiz = (chat) =>
  chat.revision?.quiz?.exchangeCount === chat.exchanges.length ? chat.revision.quiz.questions : null

/**
 * The learner's own questions, for when new ones could not be written. The lesson is the answer, and
 * there is nothing to hint with.
 * @returns {QuizQuestion[]}
 */
export const fallbackQuiz = (chat) =>
  revisionCards(chat).map(({ question, explanation }) => ({ question, answer: explanation, hint: null }))

/** How much of one question came back, 0 to 1. Needing the hint costs. */
export function scoreOf(verdict, hinted) {
  if (verdict === 'correct') return hinted ? 0.6 : 1
  if (verdict === 'partial') return hinted ? 0.3 : 0.5
  return 0
}

/** A question counts as recalled when it was answered correctly, with or without the hint. */
export const recalledCount = (scores) => scores.filter((score) => score >= 0.6).length

/**
 * The spaced-repetition rating for a whole topic. Easy takes every question right at the first try.
 * @returns {import('./revision.js').RevisionRating}
 */
export function ratingFor(scores) {
  const mean = scores.reduce((sum, score) => sum + score, 0) / (scores.length || 1)
  if (mean >= 1) return 'easy'
  if (mean >= 0.7) return 'good'
  if (mean >= 0.4) return 'hard'
  return 'again'
}
