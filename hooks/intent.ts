// Tells by code what a whisper asks for, so that keeping and forgetting never
// hang on what a model or a stored note says.

type Intent =
  | { does: 'keepForever'; words: string }
  | { does: 'forgetAll'; isForeverToo: boolean }
  | { does: 'undo' }
  /** `asked`: words to keep as a note. `mayForget`: the person's own words ask to forget something. */
  | { does: 'chat'; asked?: string; mayForget: boolean }

const DONT = "(?:don't|dont|do not)"
const LEAD = "(?:(?:please|pls|hey|hi|ok|okay|oh|and|also|but|just|actually|now|then|so|wait|no|yes|oops|sorry|(?:can|could|will|would) you|i want you to|i(?:'d| would) like you to|i need you to|you (?:must|should|have to)|@NAME)[\\s,.!:]+)*"
/** Wording strong enough for a forever memory. */
const STRONG = `(?:make sure (?:that )?(?:you |to )*(?:(?:always )?remember|(?:never(?: ever)?|${DONT}(?: ever)?) forget)|always remember|never(?: ever)?(?: you)? forget|${DONT}(?: you)? ever forget|remember (?:(?:this|that|it) )?(?:forever|for ever|for good|always))`
const PLAIN = `(?:remember|${DONT}(?: you)? forget)`
/** "Remember when we..." chats about the past. */
const PAST = "(?!\\s+(?:when|how|what|who|where|why|me|us)\\b)"
const WORDS = "\\b[\\s:,.-]*(?:(?:this|that|it)\\s*[:,]\\s*|that\\b(?!')\\s*)?"

const UNDO =
  /^(?:(?:please|wait|no|oh|oops|sorry|ok|okay|hey|actually|can you|could you)[\s,.!]+)*(?:undo(?: (?:that|it|this))?|(?:bring|put|take|give) (?:it|that|them|those)(?: all)? back|restore (?:it|that|them)|remember (?:it|that|them) (?:again|after all))(?: please)?[\s.!]*$/i
const FORGET = `(?:forget|stop remembering|${DONT} remember)`
const ASKS = new RegExp(`\\b${FORGET}\\b`, 'i')
const ALL = new RegExp(`\\b${FORGET}\\s+(?:about\\s+)?(?:everything|all of (?:it|that|them)|it all|all (?:(?:your|my|the|of your|of my|of the) )?(?:notes|memories|stuff))\\b(.*)$`, 'is')
// Talk about forgetting, and orders not to forget, ask for no removal.
const NO_REQUEST = new RegExp(
  `\\b(?:never|not|${DONT}|won't|can't)\\s+(?:ever |you |want you to |need you to )*forget\\w*|\\b(?:i|we|people|(?:did|do|if|when|why|would) you)\\s+(?:(?:always|often|sometimes|just|might|will|keep|really|ever)\\s+)*(?:forget|don't remember|do not remember)\\b`,
  'gi',
)
const QUOTED = /"[^"]*"|“[^”]*”|`[^`]*`/g

/** Words that may follow "forget everything" without naming one subject. */
const GENERAL = new Set(
  "you your know remember have about me i i've ever said told now please and including include included also even the my all of it that forever permanent pinned stuff ones one things memories memory notes too as well but keep except not don't dont do for leave alone just only plus with touch other than apart from without this in there are any".split(' '),
)
const NAMES_FOREVER = /\b(?:forever|permanent|pinned) (?:stuff|ones?|things|memor\w+|notes)\b|\b(?:including|include|and|also|even|plus|with)\b[^,;.]*\b(?:forever|permanent|pinned)\b/i
const KEEPS = /\b(?:but|except|not|don't|dont|do not|keep|leave|without|apart from|other than)\b/i

function forgetsAll(own: string, lead: string): Extract<Intent, { does: 'forgetAll' }> | undefined {
  const found = ALL.exec(own)
  const tail = found?.[1]
  // An order opens its sentence; "I tend to forget everything" tells about someone.
  const isOrder = found && new RegExp(`(?:^|[.,;:!?-])\\s*${lead}$`, 'iu').test(own.slice(0, found.index))
  if (!isOrder || tail === undefined || (tail.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).some(word => !GENERAL.has(word))) return undefined
  const namesForever = NAMES_FOREVER.test(tail)
  // "Everything but ..." leaves out something this code does not know.
  if (KEEPS.test(tail) && !namesForever) return undefined

  return { does: 'forgetAll', isForeverToo: namesForever && !KEEPS.test(tail) }
}

const isPointer = (words: string) => /^(?:this|that|it|these|those)?[\s.!]*$/i.test(words)

export function intentOf(whisper: string, buddyName: string): Intent {
  const said = whisper.trim().replace(/[’‘]/g, "'")
  if (UNDO.test(said)) return { does: 'undo' }

  const lead = LEAD.replace('@NAME', buddyName.replace(/[^\p{L}\p{N} ]/gu, ''))
  /** What the order `verb` is about: the words after it, or before it in "..., remember that". */
  const ordered = (verb: string): string | undefined => {
    const after = new RegExp(`^${lead}${verb}${PAST}${WORDS}(.*)$`, 'isu').exec(said)?.[1]
    if (after !== undefined && !isPointer(after)) return after.trim()
    // The comma or stop matters: "I always remember that" tells about someone, an order stands alone.
    const before = new RegExp(`^(.*?)\\s*[,.;:!-]+\\s*(?:(?:and|so|please) )*${verb}(?: (?:this|that|it))?(?: please)?[\\s.!]*$`, 'isu').exec(said)?.[1]
    if (before) return before

    return after === undefined ? undefined : ''
  }
  const isQuestion = said.endsWith('?') && !/^(?:please |hey |ok )*(?:can|could|will|would) you\b/i.test(said)
  if (!isQuestion) {
    const forever = ordered(STRONG) ?? new RegExp(`^${lead}${PLAIN}${PAST}${WORDS}(.*?)[\\s,]+(?:forever|for ever|for good|no matter what)[\\s.!]*$`, 'isu').exec(said)?.[1]
    if (forever !== undefined) return { does: 'keepForever', words: isPointer(forever) ? '' : forever }
    const asked = ordered(PLAIN)
    if (asked !== undefined) return { does: 'chat', asked, mayForget: false }
  }
  const own = said.replace(QUOTED, ' ').replace(NO_REQUEST, ' ')

  return forgetsAll(own, lead) ?? { does: 'chat', mayForget: ASKS.test(own) }
}
