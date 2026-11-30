declare module 'petrovich' {
  type Person = { gender?: 'male' | 'female'; first: string; middle?: string; last: string }
  export default function petrovich(person: Person, grammaticalCase: string): Person
}
