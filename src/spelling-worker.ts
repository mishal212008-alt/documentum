import nspell from 'nspell'
const aff = new URL('../node_modules/dictionary-ru/index.aff', import.meta.url)
const dic = new URL('../node_modules/dictionary-ru/index.dic', import.meta.url)
self.onmessage = async (event: MessageEvent<string[]>) => {
  try {
    const [affix, dictionary] = await Promise.all(
      [aff, dic].map(async (file) => {
        const response = await fetch(file)
        if (!response.ok) throw new Error()
        return response.text()
      }),
    )
    const spell = nspell(affix, dictionary)
    const unknown = event.data.filter((word) => !spell.correct(word)).slice(0, 24)
    self.postMessage({
      words: unknown.map((word, index) => ({
        word,
        suggestions: index < 8 ? spell.suggest(word).slice(0, 4) : [],
      })),
    })
  } catch {
    self.postMessage({ error: 'Не удалось загрузить локальный словарь.' })
  }
}
