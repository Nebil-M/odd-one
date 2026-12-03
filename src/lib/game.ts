import { promptBank } from './questions'

export type CategoryId =
  | 'geography'
  | 'science'
  | 'nature'
  | 'history'
  | 'culture'
  | 'language'

export type Category = {
  id: CategoryId
  label: string
  description: string
  emoji: string
  color: string
}

export type Answer = {
  text: string
  aliases?: string[]
  rarity: number
}

export type Prompt = {
  id: string
  category: CategoryId
  question: string
  hint: string
  answers: Answer[]
}

export const categories: Category[] = [
  {
    id: 'geography',
    label: 'Geography',
    description: 'Borders, regions, rivers, coasts, and places.',
    emoji: '🌍',
    color: '#F26B5B',
  },
  {
    id: 'science',
    label: 'Science',
    description: 'Elements, space, measurement, and the natural laws.',
    emoji: '🧪',
    color: '#7157D9',
  },
  {
    id: 'nature',
    label: 'Nature',
    description: 'Animals, species, and the living world.',
    emoji: '🌿',
    color: '#9BC53D',
  },
  {
    id: 'history',
    label: 'History',
    description: 'People, expeditions, eras, and turning points.',
    emoji: '🏺',
    color: '#D97941',
  },
  {
    id: 'culture',
    label: 'Culture',
    description: 'Music, film, art, games, and pop culture.',
    emoji: '🎭',
    color: '#B64FC8',
  },
  {
    id: 'language',
    label: 'Language',
    description: 'Words, scripts, grammar, and linguistic patterns.',
    emoji: '💬',
    color: '#4D8D8A',
  },
]

export const prompts: Prompt[] = promptBank

/**
 * Rarity values are curated estimates for game balance, not live player data.
 * A lower rarity means the answer is intended to be harder or less commonly recalled.
 */
export const rarityMethod = 'Curated rarity estimate'

function normalizeAnswer(value: string, preserveDiacritics = false): string {
  const normalized = preserveDiacritics
    ? value.normalize('NFC')
    : value.normalize('NFKD').replace(/\p{M}/gu, '')
  return normalized
    .toLocaleLowerCase(preserveDiacritics ? 'tr-TR' : 'en-US')
    .replace(/&/g, ' and ')
    .replace(/[.'’‘]/g, '')
    .replace(preserveDiacritics ? /[^\p{L}0-9]+/gu : /[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function answerKeys(answer: Answer, preserveDiacritics = false): string[] {
  const values = [answer.text, ...(answer.aliases ?? [])]
  return [...new Set(values.map((value) => normalizeAnswer(value, preserveDiacritics)).filter(Boolean))]
}

function isOneEditAway(left: string, right: string): boolean {
  if (left === right) return false
  if (Math.abs(left.length - right.length) > 1) return false

  if (left.length === right.length) {
    const differences: number[] = []
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) differences.push(index)
      if (differences.length > 2) return false
    }

    if (differences.length === 1) return true
    if (differences.length !== 2) return false

    const [first, second] = differences
    return (
      second === first + 1 &&
      left[first] === right[second] &&
      left[second] === right[first]
    )
  }

  const shorter = left.length < right.length ? left : right
  const longer = left.length < right.length ? right : left
  let shortIndex = 0
  let longIndex = 0
  let skipped = false

  while (shortIndex < shorter.length && longIndex < longer.length) {
    if (shorter[shortIndex] === longer[longIndex]) {
      shortIndex += 1
      longIndex += 1
      continue
    }

    if (skipped) return false
    skipped = true
    longIndex += 1
  }

  return true
}

export function findAnswer(prompt: Prompt, input: string): Answer | null {
  // Some questions test a spelling distinction that accent folding would erase.
  const preserveDiacritics = prompt.id === 'language-turkish-extra-letters'
  const normalizedInput = normalizeAnswer(input, preserveDiacritics)
  if (!normalizedInput) return null

  const exactMatches = prompt.answers.filter((answer) =>
    answerKeys(answer, preserveDiacritics).includes(normalizedInput),
  )

  if (exactMatches.length === 1) return exactMatches[0]
  // An incorrect number cannot be treated as a spelling typo: Apollo 31 is
  // not a valid lunar mission just because it is one character from Apollo 11.
  if (exactMatches.length > 1 || normalizedInput.length < 4 || /\d/.test(normalizedInput)) return null

  const fuzzyMatches = prompt.answers.filter((answer) =>
    answerKeys(answer, preserveDiacritics).some(
      (key) => key.length >= 4 && isOneEditAway(normalizedInput, key),
    ),
  )

  return fuzzyMatches.length === 1 ? fuzzyMatches[0] : null
}

export function scoreAnswer(answer: Answer): number {
  const rarity = Math.min(100, Math.max(1, answer.rarity))
  if (rarity <= 5) return 100
  if (rarity <= 10) return 90
  if (rarity <= 20) return 80
  if (rarity <= 35) return 65
  if (rarity <= 50) return 50
  if (rarity <= 65) return 35
  if (rarity <= 80) return 20
  if (rarity <= 90) return 10
  return 5
}

export function easternDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const byType = new Map(parts.map((part) => [part.type, part.value]))
  return [byType.get('year'), byType.get('month'), byType.get('day')].join('-')
}

function hashString(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(rng() * (index + 1))
    ;[result[index], result[swapWith]] = [result[swapWith], result[index]]
  }
  return result
}

export function pickPrompts({
  mode,
  focus,
  dateKey,
  seed,
  count,
}: {
  mode: 'daily' | 'focus' | 'free'
  focus: CategoryId[]
  dateKey?: string
  seed?: number
  count?: number
}): Prompt[] {
  const requestedCount = Math.max(0, Math.floor(count ?? 7))

  let pool: Prompt[]
  let selectionSeed: number

  if (mode === 'daily') {
    pool = prompts
    selectionSeed = hashString('daily|' + (dateKey ?? easternDateKey()))
  } else if (mode === 'focus') {
    const selectedCategories = new Set(focus)
    pool =
      selectedCategories.size > 0
        ? prompts.filter((prompt) => selectedCategories.has(prompt.category))
        : prompts
    selectionSeed =
      seed === undefined
        ? Math.floor(Math.random() * 0x100000000)
        : (seed >>> 0) ^ hashString('focus|' + [...selectedCategories].sort().join(','))
  } else {
    pool = prompts
    selectionSeed =
      seed === undefined
        ? Math.floor(Math.random() * 0x100000000)
        : seed >>> 0
  }

  return shuffled(pool, createRng(selectionSeed)).slice(
    0,
    Math.min(requestedCount, pool.length),
  )
}
