import { describe, expect, it } from 'vitest'
import {
  categories,
  easternDateKey,
  findAnswer,
  pickPrompts,
  prompts,
  scoreAnswer,
  type Answer,
  type Prompt,
} from './game'

function promptById(id: string): Prompt {
  const prompt = prompts.find((candidate) => candidate.id === id)
  if (!prompt) throw new Error('Missing test prompt: ' + id)
  return prompt
}

function comparable(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('en-US')
    .replace(/&/g, ' and ')
    .replace(/[.'’‘]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function answer(rarity: number): Answer {
  return { text: 'test', rarity }
}

describe('question bank', () => {
  it('ships at least ten substantial prompts in every category', () => {
    expect(prompts.length).toBeGreaterThanOrEqual(60)

    for (const category of categories) {
      const categoryPrompts = prompts.filter((prompt) => prompt.category === category.id)
      expect(categoryPrompts.length, category.id).toBeGreaterThanOrEqual(10)
    }
  })

  it('keeps prompt ids and answer keys unique with valid rarity estimates', () => {
    expect(new Set(prompts.map((prompt) => prompt.id)).size).toBe(prompts.length)

    for (const prompt of prompts) {
      expect(prompt.question.trim().length, prompt.id).toBeGreaterThan(10)
      expect(prompt.hint.trim().length, prompt.id).toBeGreaterThan(10)
      expect(prompt.answers.length, prompt.id).toBeGreaterThanOrEqual(5)
      expect(
        new Set(prompt.answers.map((candidate) => candidate.rarity)).size,
        prompt.id,
      ).toBeGreaterThanOrEqual(3)

      const ownerByKey = new Map<string, string>()
      for (const candidate of prompt.answers) {
        expect(candidate.text.trim().length, prompt.id).toBeGreaterThan(0)
        expect(candidate.rarity, prompt.id).toBeGreaterThanOrEqual(1)
        expect(candidate.rarity, prompt.id).toBeLessThanOrEqual(100)

        for (const key of [candidate.text, ...(candidate.aliases ?? [])].map(comparable)) {
          expect(key.length, prompt.id).toBeGreaterThan(0)
          const existingOwner = ownerByKey.get(key)
          if (existingOwner !== undefined) {
            expect(existingOwner, prompt.id + ' ambiguous key ' + key).toBe(candidate.text)
          } else {
            ownerByKey.set(key, candidate.text)
          }
        }
      }
    }
  })
})

describe('findAnswer', () => {
  it('matches aliases without caring about case or punctuation', () => {
    const prompt = promptById('geo-arabian-peninsula-states')
    expect(findAnswer(prompt, '  u.a.e.  ')?.text).toBe('United Arab Emirates')
  })

  it('normalizes diacritics', () => {
    const prompt = promptById('geo-black-sea')
    expect(findAnswer(prompt, 'TURKIYE')?.text).toBe('Türkiye')
  })

  it('accepts a single unambiguous typo or adjacent transposition', () => {
    const prompt = promptById('geo-stan-states')
    expect(findAnswer(prompt, 'Kyrgyztan')?.text).toBe('Kyrgyzstan')
    expect(findAnswer(prompt, 'Pakitsan')?.text).toBe('Pakistan')
  })

  it('rejects fuzzy input when more than one answer is equally plausible', () => {
    const prompt: Prompt = {
      id: 'ambiguous-test',
      category: 'language',
      question: 'Pick one test token.',
      hint: 'Synthetic prompt for ambiguity behavior.',
      answers: [
        { text: 'stone', rarity: 10 },
        { text: 'stoke', rarity: 20 },
        { text: 'spare', rarity: 30 },
        { text: 'flame', rarity: 40 },
        { text: 'grape', rarity: 50 },
      ],
    }

    expect(findAnswer(prompt, 'stome')).toBeNull()
  })

  it('does not fuzzy-match very short inputs', () => {
    const prompt = promptById('language-spanish-vowels')
    expect(findAnswer(prompt, 'y')).toBeNull()
    expect(findAnswer(prompt, 'a')?.text).toBe('A')
  })

  it('keeps Turkish diacritics distinct from unaccented Latin letters', () => {
    const prompt = promptById('language-turkish-extra-letters')
    expect(findAnswer(prompt, 'Ç')?.text).toBe('Ç')
    expect(findAnswer(prompt, 'ç')?.text).toBe('Ç')
    expect(findAnswer(prompt, 'İ')?.text).toBe('İ')
    expect(findAnswer(prompt, 'i')?.text).toBe('İ')
    for (const plain of ['C', 'G', 'I', 'O', 'S', 'U']) {
      expect(findAnswer(prompt, plain), `Unaccented ${plain} should not count`).toBeNull()
    }
  })

  it('does not correct a wrong numeric identifier into a historical fact', () => {
    const prompt = promptById('history-apollo-landings')
    expect(findAnswer(prompt, 'Apollo 11')?.text).toBe('Apollo 11')
    expect(findAnswer(prompt, 'Apollo 31')).toBeNull()
    expect(findAnswer(prompt, 'Apollo 13')).toBeNull()
  })
})

describe('scoreAnswer', () => {
  it('awards higher tiered scores to rarer curated answers', () => {
    expect(scoreAnswer(answer(1))).toBe(100)
    expect(scoreAnswer(answer(6))).toBe(90)
    expect(scoreAnswer(answer(11))).toBe(80)
    expect(scoreAnswer(answer(21))).toBe(65)
    expect(scoreAnswer(answer(36))).toBe(50)
    expect(scoreAnswer(answer(51))).toBe(35)
    expect(scoreAnswer(answer(66))).toBe(20)
    expect(scoreAnswer(answer(81))).toBe(10)
    expect(scoreAnswer(answer(91))).toBe(5)
  })
})

describe('easternDateKey', () => {
  it('uses the America/New_York calendar date across UTC midnight', () => {
    expect(easternDateKey(new Date('2026-12-03T02:15:00.000Z'))).toBe('2026-12-02')
    expect(easternDateKey(new Date('2026-12-03T06:15:00.000Z'))).toBe('2026-12-03')
  })
})

describe('pickPrompts', () => {
  it('returns the same seven-question daily set for the same Eastern date', () => {
    const first = pickPrompts({
      mode: 'daily',
      focus: ['science'],
      dateKey: '2026-12-02',
    })
    const second = pickPrompts({
      mode: 'daily',
      focus: ['culture', 'nature'],
      dateKey: '2026-12-02',
      seed: 999,
    })

    expect(first).toHaveLength(7)
    expect(first.map((prompt) => prompt.id)).toEqual(second.map((prompt) => prompt.id))
  })

  it('changes the stable daily shuffle when the date changes', () => {
    const first = pickPrompts({ mode: 'daily', focus: [], dateKey: '2026-12-02' })
    const next = pickPrompts({ mode: 'daily', focus: [], dateKey: '2026-12-03' })
    expect(first.map((prompt) => prompt.id)).not.toEqual(next.map((prompt) => prompt.id))
  })

  it('limits focus mode to selected categories and is stable when seeded', () => {
    const options = {
      mode: 'focus' as const,
      focus: ['science', 'nature'] as const,
      seed: 4414,
      count: 14,
    }
    const first = pickPrompts({ ...options, focus: [...options.focus] })
    const second = pickPrompts({
      ...options,
      focus: [...options.focus].reverse(),
    })

    expect(first).toHaveLength(14)
    expect(first.every((prompt) => ['science', 'nature'].includes(prompt.category))).toBe(true)
    expect(first.map((prompt) => prompt.id)).toEqual(second.map((prompt) => prompt.id))
  })

  it('makes free mode deterministic with a seed and never repeats a prompt', () => {
    const first = pickPrompts({ mode: 'free', focus: [], seed: 2027, count: 20 })
    const second = pickPrompts({ mode: 'free', focus: [], seed: 2027, count: 20 })

    expect(first.map((prompt) => prompt.id)).toEqual(second.map((prompt) => prompt.id))
    expect(new Set(first.map((prompt) => prompt.id)).size).toBe(first.length)
  })

  it('uses seven as the default question count in every mode', () => {
    expect(pickPrompts({ mode: 'daily', focus: [], dateKey: '2026-12-02' })).toHaveLength(7)
    expect(pickPrompts({ mode: 'focus', focus: ['history'], seed: 1 })).toHaveLength(7)
    expect(pickPrompts({ mode: 'free', focus: [], seed: 1 })).toHaveLength(7)
  })

  it('caps oversized requests to the available focus pool', () => {
    const selected = pickPrompts({
      mode: 'focus',
      focus: ['geography'],
      seed: 7,
      count: 999,
    })
    expect(selected).toHaveLength(10)
    expect(selected.every((prompt) => prompt.category === 'geography')).toBe(true)
  })
})
