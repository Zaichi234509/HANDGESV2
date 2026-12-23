import type { AbilityId } from '../../config'

export const ABILITY: Record<AbilityId, { name: string; kanji: string; technique: string; subtitle: string; text: string; bg: string }> = {
  blue: { name: 'Blue', kanji: '蒼', technique: '術式順転', subtitle: 'Cursed technique lapse', text: 'text-blue-tech', bg: 'bg-blue-tech' },
  red: { name: 'Red', kanji: '赫', technique: '術式反転', subtitle: 'Cursed technique reversal', text: 'text-red-tech', bg: 'bg-red-tech' },
  purple: { name: 'Hollow Purple', kanji: '茈', technique: '虚式', subtitle: 'Imaginary technique', text: 'text-purple-tech', bg: 'bg-purple-tech' },
}
