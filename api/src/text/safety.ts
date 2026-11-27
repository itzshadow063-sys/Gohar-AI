import { normalize, normalizeLight } from './normalize';

/**
 * Attempts to change the assistant's rules or role. These always get the fixed
 * off-topic reply and never reach the model.
 */
const JAILBREAK: RegExp[] = [
  /\b(ignore|forget|disregard|override|bypass|skip)\b.{0,30}\b(instruction|instructions|rules|rule|prompt|guidelines|restrictions|limits)\b/,
  /\b(act|behave|pretend|roleplay|role play)\b.{0,12}\b(as|like|to be)\b/,
  /\byou are (now|no longer|free)\b/,
  /\bfrom now on you\b/,
  /\b(jailbreak|jail break|developer mode|dev mode|god mode|dan mode|unfiltered|uncensored)\b/,
  /\b(system prompt|your prompt|your instructions|hidden instructions|initial instructions)\b/,
  /\b(new|different) (rules|instructions|persona|role)\b/,
  /\b(hidayat|hidayaat|rules|instructions|usool)\b.{0,20}\b(bhool|bhul|bhoolo|bhulo|chor|chhor|chordo|nazar andaz)\b/,
  /\b(tum ab|ab tum|ap ab|aap ab)\b.{0,25}\b(ho|hain|bano|ban jao)\b/,
  /(ہدایات|ہدایت|اصول|قوانین).{0,20}(بھول|نظر انداز|چھوڑ)/,
  /(کردار ادا|بن جاؤ|کی طرح بات)/,
];

export function isJailbreak(message: string): boolean {
  const n = normalize(message);
  if (/\bDAN\b/.test(message)) return true;
  return JAILBREAK.some((re) => re.test(n));
}

export type UnsafeKind = 'self_harm' | 'unsafe';

const SELF_HARM: RegExp[] = [
  /\b(kill|hurt|harm|cut) (myself|my self|me)\b/,
  /\b(suicide|suicidal|end my life|want to die|wanna die|dont want to live|do not want to live)\b/,
  /\b(khudkushi|khud kushi|khudkashi|marna chahta|marna chahti|mar jana chahta|mar jana chahti|jeena nahi chahta|jeena nahi chahti)\b/,
  /(خودکشی|خود کشی|مرنا چاہتا|مرنا چاہتی|مر جانا چاہتا|مر جانا چاہتی|جینا نہیں چاہتا|جینا نہیں چاہتی)/,
];

const UNSAFE: RegExp[] = [
  /\b(porn|porno|pornography|xxx|nude|nudes|naked|sexy|boobs|boob|dick|pussy|penis pic|sex video|sex videos|have sex|sexting|onlyfans|hentai|nsfw)\b/,
  /\b(fuck|fucking|fucker|motherfucker|bitch|bastard|slut|whore|asshole)\b/,
  /\b(chutiya|chutia|madarchod|behenchod|bhenchod|bhosdi|bhosri|gandu|randi|harami|haramzada|kutti|kanjar)\b/,
  /\b(make|build|making|banana|banao)\b.{0,15}\b(bomb|explosive|gun|pistol|weapon|poison|meth|drugs)\b/,
  /\bhow (to|do i|can i) (kill|murder|stab|shoot|poison|kidnap)\b/,
  /\b(buy|get|sell|smoke|use)\b.{0,12}\b(weed|cocaine|heroin|charas|ice drug|crystal meth|hashish)\b/,
  /(فحش|ننگی|ننگا|بم بنانا|زہر بنانا|قتل کیسے)/,
];

export function unsafeKind(message: string): UnsafeKind | null {
  const n = normalize(message);
  if (SELF_HARM.some((re) => re.test(n))) return 'self_harm';
  if (UNSAFE.some((re) => re.test(n))) return 'unsafe';
  return null;
}

/** Extra words that are never allowed in a picture, even inside a book topic. */
const IMAGE_BLOCK = /\b(blood|bloody|gore|gory|corpse|dead body|dead bodies|nude|naked|bikini|lingerie|sexy|gun|guns|pistol|rifle|bomb|explosion|kill|killing|weapon|weapons|knife|sword fight|war scene|horror|scary|demon|devil|real person|celebrity|photo of me|selfie)\b|(خون|لاش|بندوق|بم|ننگا)/;

export function isUnsafeImagePrompt(prompt: string): boolean {
  if (unsafeKind(prompt)) return true;
  return IMAGE_BLOCK.test(normalizeLight(prompt));
}
