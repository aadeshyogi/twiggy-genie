export function hindi(text: string) {
  return /[\u0900-\u097f]|\b(haan?|han|nahi|nahin|karo|karna|kar do|chahiye|dikha\w*|andar|teekha|kam|bina|bilkul|isko|mujhe|badal\w*|agar|wala|waala|shayad|mat|kuch|tak|jagah|badle|daalo|laga|mangao|mirch|teekhi|laga do)\b/i.test(
    text,
  );
}
export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[०-९]/g, (n) => String(n.charCodeAt(0) - 2406))
    .replace(/मूंगफली|मूँगफली|moongfali|mungfali/g, "peanut")
    .replace(/दूध|doodh/g, "milk")
    .replace(/अंडा|अंडे|anda\b/g, "egg")
    .replace(/जैन/g, "jain")
    .replace(/शाकाहारी|वेज|shakahari/g, "veg")
    .replace(/बिना/g, "bina")
    .replace(/नहीं|नही|nahin/g, "nahi")
    .replace(/बिल्कुल|बिलकुल/g, "bilkul")
    .replace(
      /(\d+)\s*(?:रुपये|रुपए|rupees|rs\.?)?\s*(?:ke andar|se kam|तक|तक में|के अंदर|से कम|tak\b)/g,
      "under $1",
    )
    .replace(
      /कम तीखा|kam (?:teekha|tikha|spicy)|(?:spicy|teekha|tikha|तीखा) (?:nahi|kam)/g,
      "mild",
    )
    .replace(/तीखा|तीखी|teekh[ai]|tikh[ai]/g, "spicy")
    .replace(/(?:bina|without)\s+(\w+)/g, "without $1")
    .replace(
      /(\w+)\s+(?:bilkul\s+)?(?:nahi|mat daal\w*|से एलर्जी)/g,
      "without $1",
    );
}
export function quantityEdit(s: string) {
  const match = normalize(s).match(
    /^(?:isko|ise|isey|इसे|इसको|quantity)\s+(ek|do|teen|chaar|char|paanch|एक|दो|तीन|चार|पांच|\d+)\s+(?:kar do|kardo|karo|कर दो|करो)[.!।]?$/,
  );
  if (!match) return;
  const words: Record<string, number> = {
    ek: 1,
    do: 2,
    teen: 3,
    chaar: 4,
    char: 4,
    paanch: 5,
    एक: 1,
    दो: 2,
    तीन: 3,
    चार: 4,
    पांच: 5,
  };
  return words[match[1]!] ?? Number(match[1]);
}
export const acceptHindi =
  /^(?:haan|han|हाँ|हां)(?:[, ]+(?:(?:order |ऑर्डर )?(?:kar do|karo|कर दो|करो)))?[.!।]?$/i;
export const stopHindi =
  /^(?:nahi+n?|नहीं|नही|रुको|ruko|(?:nahi+n?[, ]+|नहीं[, ]+)?(?:order |ऑर्डर )?(?:mat (?:karo|karna|kar)|मत करो|मत करना|nahi karna))[.!।]?$/i;
