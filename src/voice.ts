type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
type Recognition = {
  processLocally?: boolean
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
const browser = window as SpeechWindow
export const RecognitionService = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
export type { Recognition }
