import { say, type Lang, type Line } from "../bank/lang";
import type { NPC } from "./npcs";
import type { Waiting } from "./manners";

const WHO: Record<NPC["role"], Line> = {
  staff: ["Bank staff", "बैंक कर्मचारी", "बँक कर्मचारी"],
  guard: ["Security guard", "सुरक्षा गार्ड", "सुरक्षा रक्षक"],
  sitter: ["Customer", "ग्राहक", "ग्राहक"],
  customer: ["Customer", "ग्राहक", "ग्राहक"],
  pedestrian: ["Passer-by", "राहगीर", "वाटसरू"],
};

export const LINES: Record<NPC["role"], Line[]> = {
  staff: [
    ["Namaste. Please take a token, and we will help you.", "नमस्ते। कृपया टोकन लें, हम आपकी मदद करेंगे।", "नमस्कार. कृपया टोकन घ्या, आम्ही तुम्हाला मदत करू."],
    ["Please have a seat while we check this.", "कृपया बैठिए, तब तक हम यह देखते हैं।", "कृपया बसा, तोपर्यंत आम्ही हे तपासतो."],
    ["Please keep your passbook and one ID ready.", "कृपया अपनी पासबुक और एक पहचान पत्र तैयार रखें।", "कृपया तुमचे पासबुक आणि एक ओळखपत्र तयार ठेवा."],
  ],
  guard: [
    ["Namaste. Welcome to the branch.", "नमस्ते। शाखा में आपका स्वागत है।", "नमस्कार. शाखेत तुमचे स्वागत आहे."],
    ["Do not let anyone stand close to you at the ATM.", "ATM पर किसी को अपने पास खड़ा न होने दें।", "ATM वर कोणालाही तुमच्या जवळ उभे राहू देऊ नका."],
  ],
  sitter: [
    ["Hello. My token number has not come up yet.", "नमस्ते। मेरा टोकन नंबर अभी नहीं आया है।", "नमस्कार. माझा टोकन क्रमांक अजून आला नाही."],
    ["There are free seats here if you want to sit.", "यहाँ सीटें खाली हैं, आप बैठ सकते हैं।", "येथे जागा रिकाम्या आहेत, तुम्ही बसू शकता."],
  ],
  customer: [
    ["Hello! The passbook machine is quick today.", "नमस्ते! आज पासबुक मशीन जल्दी काम कर रही है।", "नमस्कार! आज पासबुक मशीन पटकन काम करत आहे."],
    ["Hi. Take your token from the machine near the door.", "नमस्ते। दरवाज़े के पास वाली मशीन से टोकन ले लीजिए।", "नमस्कार. दाराजवळच्या मशीनमधून टोकन घ्या."],
  ],
  pedestrian: [
    ["Good day!", "नमस्ते!", "नमस्कार!"],
    ["Hello! Use the zebra crossing, the cars are fast.", "नमस्ते! ज़ेब्रा क्रॉसिंग से जाइए, गाड़ियाँ तेज़ हैं।", "नमस्कार! झेब्रा क्रॉसिंगवरून जा, गाड्या वेगात आहेत."],
  ],
};

let turn = 0;
/** What someone says when the visitor greets them. */
export function hello(role: NPC["role"], lang: Lang): string {
  const all = LINES[role];
  return `${say(lang, WHO[role])}: ${say(lang, all[turn++ % all.length])}`;
}

export const WAIT: Partial<Record<Waiting, Line>> = {
  washroom: ["I will wait for you out here.", "मैं यहीं बाहर आपका इंतज़ार करूँगी।", "मी इथेच बाहेर तुमची वाट पाहते."],
  private: ["I will wait by the door.", "मैं दरवाज़े के पास इंतज़ार करूँगी।", "मी दाराजवळ थांबते."],
  stairs: ["I will take the lift and meet you there.", "मैं लिफ़्ट से आकर आपसे वहीं मिलूँगी।", "मी लिफ्टने येऊन तुम्हाला तिथेच भेटते."],
  outside: ["I will be at the entrance when you come back.", "आप लौटेंगे तो मैं प्रवेश द्वार पर मिलूँगी।", "तुम्ही परत याल तेव्हा मी प्रवेशद्वारावर असेन."],
};
export const waitLine = (why: Waiting, lang: Lang): string | null => (WAIT[why] ? say(lang, WAIT[why]!) : null);

const STAY = /\b(stop|don'?t|do not|quit) (follow|walk(ing)? (with|behind)|com(e|ing) with)|\b(stay|wait) (here|there|at the (entrance|door))|leave me( alone)?$|let me (walk|look around) alone|पीछे (मत|न)|साथ मत|यहीं (रुक|रुको|ठहर)|अकेल[ाे] (छोड़|घूम)|पाठलाग|मागे (येऊ )?नको|इथेच थांब|एकट(ा|ी|े) (फिर|सोड)|\byahin ruk|\bpeeche mat|\bithech thamb/i;
const COME = /\b(follow me|(come|walk) (along )?with me|come (here|along|back)|join me)\b|मेरे साथ (चल|आ)|साथ (चलो|चलिए|आओ|आइए)|इधर आ(ओ|इए)|माझ्या ?सोबत|माझ्याबरोबर|सोबत (चल|ये)|इकडे ये|\bmere saath|\bmajhya ?(sobat|barobar)/i;

export const REPLY: Record<"stay" | "come", Line> = {
  stay: ["All right. I will be near the entrance. Say \"come with me\" when you want me again.", "ठीक है। मैं प्रवेश द्वार के पास रहूँगी। ज़रूरत हो तो \"मेरे साथ चलो\" कहिए।", "ठीक आहे. मी प्रवेशद्वाराजवळ असेन. गरज वाटली तर \"माझ्यासोबत ये\" असे सांगा."],
  come: ["Coming! I will walk with you.", "आ रही हूँ! मैं आपके साथ चलूँगी।", "येते! मी तुमच्यासोबत चालते."],
};
/** A request about company: to be left alone, or to be joined again. */
export function companyWish(text: string, lang: Lang): { company: boolean; reply: string } | null {
  const stay = STAY.test(text);
  if (!stay && !COME.test(text)) return null;
  return { company: !stay, reply: say(lang, REPLY[stay ? "stay" : "come"]) };
}
