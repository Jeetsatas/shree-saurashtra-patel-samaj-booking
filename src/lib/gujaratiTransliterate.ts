const GU_DIGITS = ["૦", "૧", "૨", "૩", "૪", "૫", "૬", "૭", "૮", "૯"];

export function toGujaratiDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => GU_DIGITS[Number(d)] ?? d);
}

const WORD_DICTIONARY: Record<string, string> = {
  shri: "શ્રી",
  shree: "શ્રી",
  smt: "શ્રીમતી",
  patel: "પટેલ",
  nakrani: "નાકરાણી",
  akbari: "અકબરી",
  ramani: "રામાણી",
  pansuriya: "પાનસુરીયા",
  vaghasiya: "વઘાસીયા",
  vasiyani: "વસીયાણી",
  gondaliya: "ગોંડલીયા",
  gopani: "ગોપાણી",
  kakadiya: "કાકડીયા",
  kathiriya: "કથીરીયા",
  savaliya: "સાવલીયા",
  gajera: "ગજેરા",
  dobariya: "ડોબરીયા",
  zalavadiya: "ઝાલાવડીયા",
  zala: "ઝાલા",
  zadafiya: "ઝડફીયા",
  bhuva: "ભુવા",
  borad: "બોરડ",
  khunt: "ખુંટ",
  sangani: "સાંગાણી",
  kotadiya: "કોટડીયા",
  radadiya: "રાદડીયા",
  sheladiya: "શેલડીયા",
  hirpara: "હિરપરા",
  korat: "કોરાટ",
  anadani: "આણદાણી",
  antala: "અંટાળા",
  dholariya: "ઢોલરીયા",
  panchal: "પંચાલ",
  mayurbhai: "મયુરભાઈ",
  ramanbhai: "રમણભાઈ",
  jagdishbhai: "જગદીશભાઈ",
  rakeshbhai: "રાકેશભાઈ",
  pareshbhai: "પરેશભાઈ",
  kartikbhai: "કાર્તિકભાઈ",
  dineshbhai: "દિનેશભાઈ",
  harshadbhai: "હર્ષદભાઈ",
  dhirubhai: "ધીરુભાઈ",
  satishbhai: "સતીષભાઈ",
  sureshbhai: "સુરેશભાઈ",
  hiteshbhai: "હિતેશભાઈ",
  chetanbhai: "ચેતનભાઈ",
  manharbhai: "મનહરભાઈ",
  nareshbhai: "નરેશભાઈ",
  mansukhbhai: "મનસુખભાઈ",
  bhanubhai: "ભાનુભાઈ",
  gordhanbhai: "ગોરધનભાઈ",
  dhanjibhai: "ધનજીભાઈ",
  vasharambhai: "વશરામભાઈ",
  ramjibhai: "રામજીભાઈ",
  rameshbhai: "રમેશભાઈ",
  maheshbhai: "મહેશભાઈ",
  jayantibhai: "જયંતીભાઈ",
  vinubhai: "વિનુભાઈ",
  arvindbhai: "અરવિંદભાઈ",
  ashokbhai: "અશોકભાઈ",
  keshubhai: "કેશુભાઈ",
  babubhai: "બાબુભાઈ",
  pravinbhai: "પ્રવીણભાઈ",
  vipulbhai: "વિપુલભાઈ",
  kamleshbhai: "કમલેશભાઈ",
  bharatbhai: "ભરતભાઈ",
  mukeshbhai: "મુકેશભાઈ",
  nileshbhai: "નિલેશભાઈ",
  rajeshbhai: "રાજેશભાઈ",
  sanjaybhai: "સંજયભાઈ",
  prakashbhai: "પ્રકાશભાઈ",
  ghanshyambhai: "ઘનશ્યામભાઈ",
  bhaveshbhai: "ભાવેશભાઈ",
  kiritbhai: "કિરીટભાઈ",
  jatinbhai: "જતીનભાઈ",
  kalubhai: "કાળુભાઈ",
  manishbhai: "મનીષભાઈ",
};

const CONSONANTS: Array<[string, string]> = [
  ["ksh", "ક્ષ"],
  ["gny", "જ્ઞ"],
  ["dny", "જ્ઞ"],
  ["chh", "છ"],
  ["shh", "ષ"],
  ["kh", "ખ"],
  ["gh", "ઘ"],
  ["ch", "ચ"],
  ["jh", "ઝ"],
  ["th", "થ"],
  ["dh", "ધ"],
  ["ph", "ફ"],
  ["bh", "ભ"],
  ["sh", "શ"],
  ["k", "ક"],
  ["g", "ગ"],
  ["c", "ક"],
  ["j", "જ"],
  ["z", "ઝ"],
  ["t", "ત"],
  ["d", "દ"],
  ["n", "ન"],
  ["p", "પ"],
  ["f", "ફ"],
  ["b", "બ"],
  ["m", "મ"],
  ["y", "ય"],
  ["r", "ર"],
  ["l", "લ"],
  ["v", "વ"],
  ["w", "વ"],
  ["s", "સ"],
  ["h", "હ"],
];

const VOWELS_INIT: Array<[string, string]> = [
  ["aa", "આ"],
  ["ee", "ઈ"],
  ["oo", "ઊ"],
  ["ai", "ઐ"],
  ["au", "ઔ"],
  ["a", "અ"],
  ["i", "ઇ"],
  ["u", "ઉ"],
  ["e", "એ"],
  ["o", "ઓ"],
];

const MATRAS: Array<[string, string]> = [
  ["aa", "ા"],
  ["ee", "ી"],
  ["oo", "ૂ"],
  ["ai", "ૈ"],
  ["au", "ૌ"],
  ["a", "ા"],
  ["i", "િ"],
  ["u", "ુ"],
  ["e", "ે"],
  ["o", "ો"],
];

function transliterateWord(rawWord: string): string {
  const clean = rawWord.replace(/[^a-zA-Z]/g, "").toLowerCase();
  if (!clean) return rawWord;
  if (WORD_DICTIONARY[clean]) return WORD_DICTIONARY[clean];

  // Handle common suffixes like -bhai, -ben, -kumar
  for (const [suf, guSuf] of [
    ["bhai", "ભાઈ"],
    ["ben", "બેન"],
    ["kumar", "કુમાર"],
    ["lal", "લાલ"],
    ["das", "દાસ"],
  ]) {
    if (clean.endsWith(suf) && clean.length > suf.length + 1) {
      const stem = clean.slice(0, -suf.length);
      return transliterateWord(stem) + guSuf;
    }
  }

  let out = "";
  let i = 0;
  const len = clean.length;

  while (i < len) {
    // Check consonant match
    let matchedCons: [string, string] | null = null;
    for (const pair of CONSONANTS) {
      if (clean.startsWith(pair[0], i)) {
        matchedCons = pair;
        break;
      }
    }

    if (matchedCons) {
      const [enC, guC] = matchedCons;
      i += enC.length;

      // Check vowel after consonant
      let matchedVowel: [string, string] | null = null;
      for (const vp of MATRAS) {
        if (clean.startsWith(vp[0], i)) {
          matchedVowel = vp;
          break;
        }
      }

      if (matchedVowel) {
        const [enV, guM] = matchedVowel;
        i += enV.length;
        // Single 'a' in middle/end is usually inherent schwa (no 'ા' unless 'aa' or final -a in some names)
        if (enV === "a") {
          out += guC;
        } else {
          out += guC + guM;
        }
      } else {
        // Consonant followed by another consonant or end of word
        if (i < len) {
          // If 'n' or 'm' before consonant -> anusvara if previous char wasn't halant
          out += guC;
        } else {
          out += guC;
        }
      }
      continue;
    }

    // Initial/standalone vowel
    let matchedInitV: [string, string] | null = null;
    for (const vp of VOWELS_INIT) {
      if (clean.startsWith(vp[0], i)) {
        matchedInitV = vp;
        break;
      }
    }
    if (matchedInitV) {
      out += matchedInitV[1];
      i += matchedInitV[0].length;
      continue;
    }

    out += clean[i];
    i += 1;
  }

  return out;
}

/**
 * Converts English/mixed names or text into readable Gujarati script.
 * If text already has no ASCII letters, returns it unchanged.
 */
export function transliterateEnglishToGujarati(text?: string | null): string {
  const s = String(text || "").trim();
  if (!s) return "";
  if (!/[a-zA-Z]/.test(s)) return s;

  return s
    .split(/(\s+|[.,\-/()]+)/)
    .map((part) => {
      if (!/[a-zA-Z]/.test(part)) return part;
      return transliterateWord(part);
    })
    .join("");
}
