import type { BriefPoint, PointCategory } from "./types";

/**
 * Requests in Indian languages. BriefReady always writes the brief in English for the
 * user, but keeps every quote in the client's own words and script, and can write the
 * client questions in the client's language. All client-language text here is fixed,
 * hand-written wording (no live machine translation), so nothing is guessed.
 */

export const clientLanguages = ["en", "hi", "hinglish", "ml", "ta"] as const;
export type ClientLanguage = (typeof clientLanguages)[number];

export const languageName: Record<ClientLanguage, string> = {
  en: "English",
  hi: "Hindi",
  hinglish: "Hinglish",
  ml: "Malayalam",
  ta: "Tamil",
};

const scripts: [ClientLanguage, RegExp][] = [
  ["hi", /[ऀ-ॿ]/g],
  ["ml", /[ഀ-ൿ]/g],
  ["ta", /[஀-௿]/g],
];

// Common Hindi words written in English letters. Two or more mark a message as Hinglish.
const hinglishWords = /\b(?:hai|hain|chahiye|chahte|mujhe|humein|hume|hamein|hamara|hamari|mera|meri|apna|apni|aapka|aapki|karna|karni|karo|kar|kijiye|dena|dijiye|ke liye|wala|wali|nahi|nahin|kya|aur|bhi|thoda|jaldi|accha|achha|bahut|abhi|matlab|toh|lekin|par|se|ka|ki|ko|mein|hoga|hogi|chalega|bhai|yaar|sa)\b/gi;

export function detectLanguage(text: string): ClientLanguage {
  const letters = (text.match(/\p{L}/gu) ?? []).length || 1;
  for (const [language, pattern] of scripts) {
    if ((text.match(pattern) ?? []).length / letters > 0.2) return language;
  }
  const words = text.split(/\s+/).filter(Boolean).length || 1;
  const hinglish = (text.match(hinglishWords) ?? []).length;
  return hinglish >= 2 && hinglish / words >= 0.12 ? "hinglish" : "en";
}

export function isClientLanguage(value: unknown): value is ClientLanguage {
  return typeof value === "string" && (clientLanguages as readonly string[]).includes(value);
}

/** Hindi, Malayalam and Tamil digits read as 0–9, for numbered replies such as "१. …". */
export function toAsciiDigits(text: string): string {
  return text.replace(/[०-९൦-൯௦-௯]/g, (digit) => {
    const code = digit.charCodeAt(0);
    const base = code >= 0x0BE6 && code <= 0x0BEF ? 0x0BE6 : code >= 0x0D66 ? 0x0D66 : 0x0966;
    return String(code - base);
  });
}

interface Wording {
  titles: Partial<Record<PointCategory, string>>;
  questions: Partial<Record<PointCategory, string>>;
  budgetCurrency: string;
  mentioned: (quote: string) => string;
  /** After quoting two statements that contradict each other. */
  whichIsRight: string;
  meaning: (quote: string) => string;
  greeting: string;
  soFar: string;
  intro: string;
  replyHint: string;
  subject: string;
  emailGreeting: string;
  signOff: string;
  /** Wording for the agreed brief the client signs. */
  doc: {
    title: string;
    date: string;
    sections: Record<"Scope" | "Design and content" | "Timeline and budget" | "Technical" | "Definition of done", string>;
    toBeConfirmed: string;
    assumptions: string;
    checklist: string;
    approval: string;
    clientName: string;
    signature: string;
    approveReply: string;
    emailSubject: string;
    emailIntro: string;
  };
}

export const wording: Record<Exclude<ClientLanguage, "en">, Wording> = {
  hi: {
    titles: {
      goal: "प्रोजेक्ट का उद्देश्य", deliverable: "क्या देना है", scope: "पेज या स्क्रीन", feature: "मुख्य फीचर",
      style: "डिज़ाइन", content: "कंटेंट कौन देगा", deadline: "डेडलाइन", budget: "बजट", platform: "प्लेटफ़ॉर्म",
      integration: "पेमेंट और इंटीग्रेशन", domain: "डोमेन और होस्टिंग", acceptance: "काम पूरा कब माना जाएगा", language: "वेबसाइट की भाषा", exclusion: "शामिल नहीं",
    },
    questions: {
      goal: "इस प्रोजेक्ट से आप सबसे ज़्यादा क्या हासिल करना चाहते हैं?",
      deliverable: "आपको आख़िर में ठीक-ठीक क्या चाहिए?",
      scope: "कौन-कौन से पेज या स्क्रीन चाहिए?",
      feature: "कौन-से फीचर ज़रूर होने चाहिए?",
      style: "क्या आप 2-3 वेबसाइट या उदाहरण भेज सकते हैं जिनका लुक आपको पसंद है?",
      content: "टेक्स्ट, फ़ोटो और बाकी कंटेंट कौन देगा?",
      deadline: "आपको यह किस तारीख तक चाहिए?",
      budget: "आपका बजट कितना है, और उसमें क्या-क्या शामिल होना चाहिए?",
      platform: "यह वेबसाइट होनी चाहिए, वेब ऐप या मोबाइल ऐप?",
      integration: "क्या ऑनलाइन पेमेंट या कोई और इंटीग्रेशन चाहिए?",
      domain: "डोमेन और होस्टिंग कौन संभालेगा?",
      acceptance: "किस बात से आप मानेंगे कि काम पूरा हो गया?",
      language: "वेबसाइट किस भाषा में होनी चाहिए: अंग्रेज़ी, हिंदी या दोनों?",
    },
    budgetCurrency: "यह किस करेंसी में है, और इसमें क्या-क्या शामिल है?",
    mentioned: (quote) => `आपने लिखा “${quote}”।`,
    whichIsRight: "इनमें से कौन-सा सही है?",
    meaning: (quote) => `आपने लिखा “${quote}”। क्या आप थोड़ा और बता सकते हैं कि इससे आपका क्या मतलब है?`,
    greeting: "नमस्ते! अपने प्रोजेक्ट की जानकारी भेजने के लिए धन्यवाद।",
    soFar: "अब तक मैंने यह समझा है:",
    intro: "कोटेशन और टाइमलाइन भेजने से पहले, क्या आप इन कुछ सवालों के जवाब दे सकते हैं?",
    replyHint: "आप सवाल का नंबर लिखकर जवाब दे सकते हैं। धन्यवाद!",
    subject: "आपके प्रोजेक्ट के बारे में कुछ सवाल",
    emailGreeting: "नमस्ते,",
    signOff: "धन्यवाद,\n[आपका नाम]",
    doc: {
      title: "प्रोजेक्ट ब्रीफ़", date: "तारीख",
      sections: { "Scope": "दायरा", "Design and content": "डिज़ाइन और कंटेंट", "Timeline and budget": "समय और बजट", "Technical": "तकनीकी", "Definition of done": "काम पूरा होने की शर्त" },
      toBeConfirmed: "तय होना बाकी", assumptions: "सहमत बातें", checklist: "देने वाली चीज़ों की सूची", approval: "मंज़ूरी",
      clientName: "क्लाइंट का नाम", signature: "हस्ताक्षर",
      approveReply: "अगर सब कुछ सही लगे, तो कृपया \"Approved\" लिखकर जवाब दें, फिर काम शुरू हो जाएगा।",
      emailSubject: "मंज़ूरी के लिए प्रोजेक्ट ब्रीफ़", emailIntro: "कृपया नीचे तय हुआ प्रोजेक्ट ब्रीफ़ देखें। अगर सब कुछ सही है, तो \"Approved\" लिखकर जवाब दें।",
    },
  },
  hinglish: {
    titles: {
      goal: "Project ka goal", deliverable: "Kya deliver karna hai", scope: "Pages ya screens", feature: "Main features",
      style: "Design ka look", content: "Content kaun dega", deadline: "Deadline", budget: "Budget", platform: "Platform",
      integration: "Payment aur integrations", domain: "Domain aur hosting", acceptance: "Kaam complete kab maana jayega", language: "Website ki language", exclusion: "Shamil nahi",
    },
    questions: {
      goal: "Is project se aap sabse zyada kya chahte hain?",
      deliverable: "Aapko end mein exactly kya chahiye?",
      scope: "Kaun-kaun se pages ya screens chahiye?",
      feature: "Kaun-se features zaroor hone chahiye?",
      style: "Kya aap 2-3 websites ya examples bhej sakte hain jinka look aapko pasand hai?",
      content: "Text, photos aur baaki content kaun dega?",
      deadline: "Aapko yeh kis date tak chahiye?",
      budget: "Aapka budget kitna hai, aur usme kya-kya include hona chahiye?",
      platform: "Yeh website honi chahiye, web app ya mobile app?",
      integration: "Kya online payment ya koi aur integration chahiye?",
      domain: "Domain aur hosting kaun handle karega?",
      acceptance: "Kis baat se aap maanenge ki kaam complete ho gaya?",
      language: "Website kis language mein honi chahiye: English, Hindi ya dono?",
    },
    budgetCurrency: "Yeh kis currency mein hai, aur isme kya-kya include hai?",
    mentioned: (quote) => `Aapne likha “${quote}”.`,
    whichIsRight: "Inmein se kaunsa sahi hai?",
    meaning: (quote) => `Aapne likha “${quote}”. Kya aap thoda aur bata sakte hain ki iska matlab kya hai?`,
    greeting: "Hi! Apne project ki details bhejne ke liye thank you.",
    soFar: "Ab tak maine yeh samjha hai:",
    intro: "Quote aur timeline bhejne se pehle, kya aap in kuch sawaalon ka jawaab de sakte hain?",
    replyHint: "Aap sawaal ka number likhkar jawaab de sakte hain. Thank you!",
    subject: "Aapke project ke baare mein kuch sawaal",
    emailGreeting: "Hi,",
    signOff: "Thank you,\n[Aapka naam]",
    doc: {
      title: "Project brief", date: "Date",
      sections: { "Scope": "Scope", "Design and content": "Design aur content", "Timeline and budget": "Timeline aur budget", "Technical": "Technical", "Definition of done": "Kaam complete hone ki shart" },
      toBeConfirmed: "Abhi tay hona baaki hai", assumptions: "Agreed baatein", checklist: "Deliverables ki list", approval: "Approval",
      clientName: "Client ka naam", signature: "Signature",
      approveReply: "Agar sab sahi lage, toh please \"Approved\" likhkar reply karein, phir kaam shuru ho jayega.",
      emailSubject: "Approval ke liye project brief", emailIntro: "Neeche final project brief hai. Agar sab sahi hai, toh \"Approved\" likhkar reply karein.",
    },
  },
  ml: {
    titles: {
      goal: "പ്രോജക്റ്റിന്റെ ലക്ഷ്യം", deliverable: "നൽകേണ്ടത്", scope: "പേജുകൾ / സ്ക്രീനുകൾ", feature: "പ്രധാന ഫീച്ചറുകൾ",
      style: "ഡിസൈൻ", content: "കണ്ടന്റ് ആര് നൽകും", deadline: "ഡെഡ്‌ലൈൻ", budget: "ബജറ്റ്", platform: "പ്ലാറ്റ്‌ഫോം",
      integration: "പേയ്‌മെന്റും ഇന്റഗ്രേഷനുകളും", domain: "ഡൊമെയ്നും ഹോസ്റ്റിംഗും", acceptance: "ജോലി പൂർത്തിയായി എന്ന് എപ്പോൾ കണക്കാക്കും", language: "വെബ്സൈറ്റിന്റെ ഭാഷ", exclusion: "ഉൾപ്പെടുത്തേണ്ടാത്തവ",
    },
    questions: {
      goal: "ഈ പ്രോജക്റ്റിലൂടെ പ്രധാനമായും എന്താണ് നേടാൻ ആഗ്രഹിക്കുന്നത്?",
      deliverable: "അവസാനം കൃത്യമായി എന്താണ് വേണ്ടത്?",
      scope: "ഏതൊക്കെ പേജുകളോ സ്ക്രീനുകളോ വേണം?",
      feature: "ഏതൊക്കെ ഫീച്ചറുകൾ നിർബന്ധമായും വേണം?",
      style: "നിങ്ങൾക്ക് ഇഷ്ടപ്പെട്ട ലുക്കുള്ള 2-3 വെബ്സൈറ്റുകളോ ഉദാഹരണങ്ങളോ അയയ്ക്കാമോ?",
      content: "ടെക്സ്റ്റ്, ഫോട്ടോകൾ, മറ്റ് കണ്ടന്റ് എന്നിവ ആര് നൽകും?",
      deadline: "ഏത് തീയതിക്കുള്ളിലാണ് ഇത് വേണ്ടത്?",
      budget: "ബജറ്റ് എത്രയാണ്, അതിൽ എന്തൊക്കെ ഉൾപ്പെടണം?",
      platform: "ഇത് വെബ്സൈറ്റോ വെബ് ആപ്പോ മൊബൈൽ ആപ്പോ ആകണം?",
      integration: "ഓൺലൈൻ പേയ്‌മെന്റോ മറ്റ് ഇന്റഗ്രേഷനുകളോ വേണോ?",
      domain: "ഡൊമെയ്നും ഹോസ്റ്റിംഗും ആര് കൈകാര്യം ചെയ്യും?",
      acceptance: "എന്ത് കണ്ടാലാണ് ജോലി പൂർത്തിയായി എന്ന് നിങ്ങൾ കണക്കാക്കുക?",
      language: "വെബ്സൈറ്റ് ഏത് ഭാഷയിലായിരിക്കണം: ഇംഗ്ലീഷ്, മലയാളം, അതോ രണ്ടും?",
    },
    budgetCurrency: "ഇത് ഏത് കറൻസിയിലാണ്, അതിൽ എന്തൊക്കെ ഉൾപ്പെടുന്നു?",
    mentioned: (quote) => `നിങ്ങൾ എഴുതിയത് “${quote}” എന്നാണ്.`,
    whichIsRight: "ഇതിൽ ഏതാണ് ശരി?",
    meaning: (quote) => `നിങ്ങൾ എഴുതിയത് “${quote}” എന്നാണ്. ഇതുകൊണ്ട് എന്താണ് ഉദ്ദേശിക്കുന്നതെന്ന് കുറച്ചുകൂടി വിശദമാക്കാമോ?`,
    greeting: "നമസ്കാരം! നിങ്ങളുടെ പ്രോജക്റ്റിന്റെ വിവരങ്ങൾ അയച്ചതിന് നന്ദി.",
    soFar: "ഇതുവരെ ഞാൻ മനസ്സിലാക്കിയത്:",
    intro: "ക്വോട്ടും സമയക്രമവും അയയ്ക്കുന്നതിന് മുമ്പ്, ഈ ചില ചോദ്യങ്ങൾക്ക് മറുപടി തരാമോ?",
    replyHint: "ചോദ്യത്തിന്റെ നമ്പർ എഴുതി മറുപടി നൽകിയാൽ മതി. നന്ദി!",
    subject: "നിങ്ങളുടെ പ്രോജക്റ്റിനെക്കുറിച്ച് ചില ചോദ്യങ്ങൾ",
    emailGreeting: "നമസ്കാരം,",
    signOff: "നന്ദി,\n[നിങ്ങളുടെ പേര്]",
    doc: {
      title: "പ്രോജക്റ്റ് ബ്രീഫ്", date: "തീയതി",
      sections: { "Scope": "പരിധി", "Design and content": "ഡിസൈനും കണ്ടന്റും", "Timeline and budget": "സമയവും ബജറ്റും", "Technical": "സാങ്കേതികം", "Definition of done": "ജോലി പൂർത്തിയായി എന്നതിന്റെ നിബന്ധന" },
      toBeConfirmed: "ഇനിയും തീരുമാനിക്കാനുണ്ട്", assumptions: "അംഗീകരിച്ച കാര്യങ്ങൾ", checklist: "നൽകേണ്ടവയുടെ പട്ടിക", approval: "അംഗീകാരം",
      clientName: "ക്ലയന്റിന്റെ പേര്", signature: "ഒപ്പ്",
      approveReply: "എല്ലാം ശരിയാണെങ്കിൽ \"Approved\" എന്ന് മറുപടി അയയ്ക്കുക, തുടർന്ന് ജോലി ആരംഭിക്കും.",
      emailSubject: "അംഗീകാരത്തിനായുള്ള പ്രോജക്റ്റ് ബ്രീഫ്", emailIntro: "അന്തിമമാക്കിയ പ്രോജക്റ്റ് ബ്രീഫ് താഴെ നൽകുന്നു. എല്ലാം ശരിയാണെങ്കിൽ \"Approved\" എന്ന് മറുപടി അയയ്ക്കുക.",
    },
  },
  ta: {
    titles: {
      goal: "திட்டத்தின் நோக்கம்", deliverable: "வழங்க வேண்டியவை", scope: "பக்கங்கள் / திரைகள்", feature: "முக்கிய அம்சங்கள்",
      style: "வடிவமைப்பு", content: "உள்ளடக்கத்தை யார் தருவார்கள்", deadline: "காலக்கெடு", budget: "பட்ஜெட்", platform: "தளம்",
      integration: "பணம் செலுத்துதல் மற்றும் இணைப்புகள்", domain: "டொமைன் மற்றும் ஹோஸ்டிங்", acceptance: "வேலை முடிந்ததாக எப்போது கருதப்படும்", language: "இணையதளத்தின் மொழி", exclusion: "சேர்க்க வேண்டாதவை",
    },
    questions: {
      goal: "இந்தத் திட்டத்தின் மூலம் முக்கியமாக என்ன அடைய விரும்புகிறீர்கள்?",
      deliverable: "இறுதியில் உங்களுக்கு சரியாக என்ன வேண்டும்?",
      scope: "எந்தெந்தப் பக்கங்கள் அல்லது திரைகள் வேண்டும்?",
      feature: "எந்த அம்சங்கள் கட்டாயம் இருக்க வேண்டும்?",
      style: "உங்களுக்குப் பிடித்த தோற்றம் உள்ள 2-3 இணையதளங்கள் அல்லது உதாரணங்களை அனுப்ப முடியுமா?",
      content: "உரை, புகைப்படங்கள் மற்றும் பிற உள்ளடக்கத்தை யார் தருவார்கள்?",
      deadline: "இது எந்தத் தேதிக்குள் வேண்டும்?",
      budget: "உங்கள் பட்ஜெட் எவ்வளவு, அதில் என்னென்ன சேர்க்கப்பட வேண்டும்?",
      platform: "இது இணையதளமா, வெப் ஆப்பா, அல்லது மொபைல் ஆப்பா?",
      integration: "ஆன்லைன் பணம் செலுத்துதல் அல்லது வேறு இணைப்புகள் தேவையா?",
      domain: "டொமைன் மற்றும் ஹோஸ்டிங்கை யார் கவனிப்பார்கள்?",
      acceptance: "எதைப் பார்த்தால் வேலை முடிந்ததாக நீங்கள் கருதுவீர்கள்?",
      language: "இணையதளம் எந்த மொழியில் இருக்க வேண்டும்: ஆங்கிலம், தமிழ், அல்லது இரண்டும்?",
    },
    budgetCurrency: "இது எந்த நாணயத்தில், அதில் என்னென்ன அடங்கும்?",
    mentioned: (quote) => `நீங்கள் “${quote}” என்று குறிப்பிட்டீர்கள்.`,
    whichIsRight: "இவற்றில் எது சரி?",
    meaning: (quote) => `நீங்கள் “${quote}” என்று குறிப்பிட்டீர்கள். இதன் மூலம் நீங்கள் என்ன சொல்ல வருகிறீர்கள் என்று இன்னும் கொஞ்சம் விளக்க முடியுமா?`,
    greeting: "வணக்கம்! உங்கள் திட்டத்தின் விவரங்களை அனுப்பியதற்கு நன்றி.",
    soFar: "இதுவரை நான் புரிந்துகொண்டது:",
    intro: "விலை மதிப்பீடும் கால அட்டவணையும் அனுப்புவதற்கு முன், இந்தச் சில கேள்விகளுக்குப் பதில் சொல்ல முடியுமா?",
    replyHint: "கேள்வியின் எண்ணைக் குறிப்பிட்டு பதில் அனுப்பலாம். நன்றி!",
    subject: "உங்கள் திட்டம் குறித்து சில கேள்விகள்",
    emailGreeting: "வணக்கம்,",
    signOff: "நன்றி,\n[உங்கள் பெயர்]",
    doc: {
      title: "திட்ட விவரம்", date: "தேதி",
      sections: { "Scope": "வரம்பு", "Design and content": "வடிவமைப்பு மற்றும் உள்ளடக்கம்", "Timeline and budget": "காலம் மற்றும் பட்ஜெட்", "Technical": "தொழில்நுட்பம்", "Definition of done": "வேலை முடிந்ததற்கான நிபந்தனை" },
      toBeConfirmed: "இன்னும் உறுதிசெய்யப்படவில்லை", assumptions: "ஒப்புக்கொண்டவை", checklist: "வழங்க வேண்டியவை பட்டியல்", approval: "ஒப்புதல்",
      clientName: "வாடிக்கையாளர் பெயர்", signature: "கையொப்பம்",
      approveReply: "எல்லாம் சரியாக இருந்தால் \"Approved\" என்று பதில் அனுப்புங்கள், பிறகு வேலை தொடங்கும்.",
      emailSubject: "ஒப்புதலுக்கான திட்ட விவரம்", emailIntro: "இறுதி செய்யப்பட்ட திட்ட விவரம் கீழே உள்ளது. எல்லாம் சரியாக இருந்தால் \"Approved\" என்று பதில் அனுப்புங்கள்.",
    },
  },
};

const trimQuote = (quote: string) => quote.trim().replace(/[.!?।]+$/, "");

/** One client question in the client's language, quoting their own words where something was vague. */
export function localQuestion(point: BriefPoint, language: Exclude<ClientLanguage, "en">): string {
  const words = wording[language];
  const quote = trimQuote(point.quotedSpan);
  if (point.needsMeaning && quote) return words.meaning(quote);
  if (point.conflictsWith && quote) return `${words.mentioned(trimQuote(point.conflictsWith))} ${words.mentioned(quote)} ${words.whichIsRight}`;
  const question = point.category === "budget" && point.label === "Unclear" && quote
    ? words.budgetCurrency
    : words.questions[point.category] ?? words.questions.goal ?? "";
  return point.label === "Unclear" && quote ? `${words.mentioned(quote)} ${question}` : question;
}

const scriptLetters = /[\u0900-\u097F\u0B80-\u0BFF\u0D00-\u0D7F]/;

/** Text that is not already English: written in an Indian script, or Hinglish. */
export function needsEnglish(text: string): boolean {
  return scriptLetters.test(text) || detectLanguage(text) === "hinglish";
}

const dateLocale: Record<ClientLanguage, string> = { en: "en-GB", hi: "hi-IN", hinglish: "en-IN", ml: "ml-IN", ta: "ta-IN" };

export function formatDateIn(language: ClientLanguage, date = new Date()): string {
  return date.toLocaleDateString(dateLocale[language], { day: "numeric", month: "long", year: "numeric" });
}

const appWords = /\b(?:apps?|android|ios|iphone|mobile)\b|ऐप|एंड्रॉइड|മൊബൈൽ|ആപ്പ്|ആൻഡ്രോയിഡ്|ஆப்|செயலி|ஆண்ட்ராய்டு|மொபைல்/i;
const siteWords = /\b(?:web\s?sites?|web\s?app|site)\b|वेबसाइट|വെബ്സൈറ്റ്|വെബ് ആപ്പ്|இணையதள|வெப்சைட்/i;

/** True when the client has only ever said "app" (never a website), so "website" in our fixed wording would be wrong. */
export function wantsOnlyApp(points: BriefPoint[]): boolean {
  const said = points
    .filter((point) => ["platform", "deliverable", "goal"].includes(point.category) && point.label !== "Missing")
    .map((point) => `${point.editedValue} ${point.quotedSpan}`)
    .join(" ");
  return appWords.test(said) && !siteWords.test(said);
}

/** Our fixed "website" wording and its app version. Only these exact phrases change, never the client's words. */
const appPhrases: [string, string][] = [
  ["Which language should the website be in", "Which language should the app be in"],
  ["Website language", "App language"],
  ["A site in two languages", "An app in two languages"],
  ["वेबसाइट किस भाषा में होनी चाहिए", "ऐप किस भाषा में होना चाहिए"],
  ["वेबसाइट की भाषा", "ऐप की भाषा"],
  ["Website kis language mein honi chahiye", "App kis language mein hona chahiye"],
  ["Website ki language", "App ki language"],
  ["വെബ്സൈറ്റ് ഏത് ഭാഷയിലായിരിക്കണം", "ആപ്പ് ഏത് ഭാഷയിലായിരിക്കണം"],
  ["വെബ്സൈറ്റിന്റെ ഭാഷ", "ആപ്പിന്റെ ഭാഷ"],
  ["இணையதளம் எந்த மொழியில் இருக்க வேண்டும்", "செயலி எந்த மொழியில் இருக்க வேண்டும்"],
  ["இணையதளத்தின் மொழி", "செயலியின் மொழி"],
  // Design examples: other apps, not websites.
  ["2–3 websites or examples", "2–3 apps or examples"],
  ["2-3 वेबसाइट या उदाहरण", "2-3 ऐप या उदाहरण"],
  ["2-3 websites ya examples", "2-3 apps ya examples"],
  ["2-3 വെബ്സൈറ്റുകളോ ഉദാഹരണങ്ങളോ", "2-3 ആപ്പുകളോ ഉദാഹരണങ്ങളോ"],
  ["2-3 இணையதளங்கள் அல்லது உதாரணங்களை", "2-3 செயலிகள் அல்லது உதாரணங்களை"],
];

export function forProduct(text: string, points: BriefPoint[]): string {
  return wantsOnlyApp(points) ? appPhrases.reduce((result, [site, app]) => result.split(site).join(app), text) : text;
}

const budgetWord = /^(?:budget|बजट|ബജറ്റ്|பட்ஜெட்)\s*(?:is|hai|है|:|-)?\s*/i;

/** "ബജറ്റ് 40000 രൂപ" under the heading Budget reads "Budget: Budget 40000 rupees"; drop the repeated word. */
export function withoutBudgetWord(text: string): string {
  const rest = text.replace(budgetWord, "");
  return rest && /[0-9०-९൦-൯௦-௯]/.test(rest) ? rest : text;
}

/** The client's own words said back to them: "my shop" becomes "your shop", so it doesn't read as if it were ours. */
const backToYou: [RegExp, string][] = [
  [/(^|\s)मेरी(?=\s|$)/g, "$1आपकी"], [/(^|\s)मेरा(?=\s|$)/g, "$1आपका"], [/(^|\s)मेरे(?=\s|$)/g, "$1आपके"], [/(^|\s)मुझे(?=\s|$)/g, "$1आपको"],
  [/\bmeri\b/gi, "aapki"], [/\bmera\b/gi, "aapka"], [/\bmere\b/gi, "aapke"], [/\bmujhe\b/gi, "aapko"],
  [/എന്റെ/g, "നിങ്ങളുടെ"], [/എനിക്ക്/g, "നിങ്ങൾക്ക്"],
  [/(^|\s)என்(?=\s)/g, "$1உங்கள்"], [/எனது/g, "உங்கள்"], [/எனக்கு/g, "உங்களுக்கு"],
];

export function saidBackToClient(text: string): string {
  return backToYou.reduce((result, [from, to]) => result.replace(from, to), text);
}
