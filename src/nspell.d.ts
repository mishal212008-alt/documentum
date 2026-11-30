declare module 'nspell' {
  export default function nspell(affix: string, dictionary: string): {
    correct(word: string): boolean
    suggest(word: string): string[]
  }
}
