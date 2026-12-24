import type { IconName } from "../sbi/icons";
import type { Desk } from "./riya";
import type { Line } from "./lang";

/** The people who work here. Each answers questions about their own work. */
export type Job =
  | "reception" | "teller1" | "teller2" | "teller3" | "teller4" | "teller5"
  | "acc_open" | "loan" | "cservice" | "insur" | "yono"
  | "rm1" | "rm2" | "rm3" | "mgr" | "credit" | "cash" | "ops"
  | "premium" | "forex" | "trainer";

export interface Answer {
  /** Words in a typed question that lead to this answer. */
  key: RegExp;
  ask: Line;
  say: Line;
}
export interface Officer {
  name?: Line;
  work: Line;
  icon: IconName;
  hello: Line;
  answers: Answer[];
  desk?: Desk;
  /** Which filled-in slip can be handed over here. */
  takes?: ("in" | "out")[];
}

const q = (key: RegExp, ask: Line, say: Line): Answer => ({ key, ask, say });

const POSITIVE_PAY = q(
  /positive|50,?000|large|big|बड़[ाीे]|मोठ/i,
  ["Why does the bank ask me to confirm a large cheque?", "बड़े चेक की पुष्टि क्यों माँगी जाती है?", "मोठ्या चेकची खात्री का विचारतात?"],
  [
    "That is Positive Pay. For a cheque of ₹50,000 or more you tell us the date, name and amount in YONO, net banking or here. If somebody changes the cheque, the details no longer match and we stop it.",
    "इसे पॉज़िटिव पे कहते हैं। ₹50,000 या उससे बड़े चेक की तारीख, नाम और राशि आप YONO, नेट बैंकिंग या यहाँ बताते हैं। कोई चेक में बदलाव करे तो जानकारी मेल नहीं खाती और हम उसे रोक देते हैं।",
    "याला पॉझिटिव्ह पे म्हणतात. ₹50,000 किंवा त्याहून मोठ्या चेकची तारीख, नाव आणि रक्कम तुम्ही YONO, नेट बँकिंग किंवा इथे सांगता. कोणी चेकमध्ये बदल केला तर माहिती जुळत नाही आणि आम्ही तो थांबवतो.",
  ]
);
const RATE_NOTE = q(
  /rate|interest|ब्याज|दर|व्याज/i,
  ["What is the interest rate today?", "आज की ब्याज दर क्या है?", "आजचा व्याजदर किती आहे?"],
  [
    "Rates change, so I check the day's list on sbi.bank.in with you. Your credit score, the amount and the type of loan decide your own rate. Compare the yearly rate and all fees, not only the EMI.",
    "दरें बदलती रहती हैं, इसलिए हम sbi.bank.in पर उसी दिन की सूची साथ में देखते हैं। आपकी दर क्रेडिट स्कोर, राशि और लोन के प्रकार पर निर्भर करती है। केवल EMI नहीं, सालाना दर और सभी शुल्क भी देखें।",
    "दर बदलत असतात, म्हणून आपण sbi.bank.in वर त्या दिवसाची यादी सोबत पाहू. तुमचा दर क्रेडिट स्कोर, रक्कम आणि कर्जाच्या प्रकारावर ठरतो. फक्त EMI नाही, तर वार्षिक दर आणि सर्व शुल्कही पाहा.",
  ]
);

export const STAFF: Record<Job, Officer> = {
  reception: {
    name: ["Sneha", "स्नेहा", "स्नेहा"],
    work: ["Reception", "रिसेप्शन", "स्वागत कक्ष"],
    icon: "users",
    hello: ["Namaste, welcome. Tell me what you came for and I will show you the right desk.", "नमस्ते, आपका स्वागत है। बताइए किस काम से आए हैं, सही डेस्क बता दूँ।", "नमस्कार, तुमचे स्वागत आहे. कोणत्या कामासाठी आलात ते सांगा, योग्य डेस्क सांगते."],
    desk: "hub",
    answers: [
      q(/token|first|start|टोकन|पहले|आधी|सुरुवात/i, ["What should I do first?", "सबसे पहले क्या करूँ?", "सर्वात आधी काय करू?"], [
        "Take a token from the machine near the main door and have a seat. The boards show the number being served. For the ATM, kiosks and lockers you need no token.",
        "मुख्य दरवाज़े के पास की मशीन से टोकन लेकर बैठिए। बोर्ड पर चालू नंबर दिखता है। ATM, कियोस्क और लॉकर के लिए टोकन की ज़रूरत नहीं है।",
        "मुख्य दाराजवळच्या मशीनमधून टोकन घ्या आणि बसा. बोर्डवर चालू क्रमांक दिसतो. ATM, कियोस्क आणि लॉकरसाठी टोकन लागत नाही.",
      ]),
      q(/time|open|hour|holiday|saturday|समय|बजे|छुट्टी|वेळ|सुट्टी|शनिवार/i, ["When is the branch open?", "शाखा कब खुलती है?", "शाखा कधी सुरू असते?"], [
        "Most branches serve customers from 10 am to 4 pm on working days. Banks are closed on Sundays and on the second and fourth Saturday. The ATM lobby is open day and night. Check your own branch, because hours differ.",
        "ज़्यादातर शाखाएँ कार्य दिवसों में सुबह 10 से शाम 4 बजे तक खुली रहती हैं। रविवार और दूसरे व चौथे शनिवार को बैंक बंद रहते हैं। ATM लॉबी दिन-रात खुली है। समय अलग हो सकता है, इसलिए अपनी शाखा से पूछ लें।",
        "बहुतेक शाखा कामाच्या दिवशी सकाळी 10 ते दुपारी 4 पर्यंत सुरू असतात. रविवारी आणि दुसऱ्या व चौथ्या शनिवारी बँका बंद असतात. ATM लॉबी दिवसरात्र सुरू असते. वेळ वेगळी असू शकते, म्हणून तुमच्या शाखेत विचारा.",
      ]),
      q(/senior|old|disab|wheel|pregnan|बुज़ुर्ग|वरिष्ठ|दिव्यांग|ज्येष्ठ|अपंग/i, ["Is there help for older or disabled visitors?", "बुज़ुर्ग या दिव्यांग लोगों के लिए क्या सुविधा है?", "ज्येष्ठ किंवा दिव्यांग लोकांसाठी काय सोय आहे?"], [
        "Yes. Counter 5 is lower and serves you first. The Priority Lounge is beside the lifts, there is a ramp at the entrance and an accessible washroom on both floors. Staff can also help you fill in a form.",
        "हाँ। काउंटर 5 नीचा है और वहाँ आपको पहले सेवा मिलती है। प्राथमिकता लाउंज लिफ़्ट के पास है, प्रवेश पर रैंप है और दोनों मंज़िलों पर सुगम शौचालय हैं। कर्मचारी फ़ॉर्म भरने में भी मदद करते हैं।",
        "हो. काउंटर 5 कमी उंचीचा आहे आणि तिथे तुम्हाला आधी सेवा मिळते. प्राधान्य लाउंज लिफ्टजवळ आहे, प्रवेशद्वाराशी रॅम्प आहे आणि दोन्ही मजल्यांवर सुलभ स्वच्छतागृह आहे. कर्मचारी फॉर्म भरायलाही मदत करतात.",
      ]),
      q(/form|slip|फ़ॉर्म|फॉर्म|पर्ची|स्लिप/i, ["Where do I find forms?", "फ़ॉर्म कहाँ मिलेंगे?", "फॉर्म कुठे मिळतील?"], [
        "Pay-in and withdrawal slips are on the writing desk in the hall. Fill one in there, then hand it over at counter 1 or 2. The leaflet stands are by the entrance and near the west wall.",
        "जमा और निकासी की पर्चियाँ हॉल की लिखने वाली मेज़ पर हैं। वहीं भरिए और काउंटर 1 या 2 पर दीजिए। पर्चे प्रवेश द्वार के पास और पश्चिमी दीवार पर रखे हैं।",
        "पैसे भरण्याच्या आणि काढण्याच्या स्लिप हॉलमधल्या लिहिण्याच्या टेबलावर आहेत. तिथेच भरा आणि काउंटर 1 किंवा 2 वर द्या. माहितीपत्रके प्रवेशद्वाराजवळ आणि पश्चिमेकडील भिंतीजवळ आहेत.",
      ]),
    ],
  },
  teller1: {
    name: ["Pooja", "पूजा", "पूजा"],
    work: ["Cash withdrawal, counter 1", "नकद निकासी, काउंटर 1", "रोख काढणे, काउंटर 1"],
    icon: "cash",
    hello: ["Good morning. I pay out cash. Do you have a slip or a cheque?", "नमस्ते। यहाँ से नकद मिलता है। पर्ची या चेक है?", "नमस्कार. इथून रोख मिळते. स्लिप किंवा चेक आहे का?"],
    desk: "teller",
    takes: ["out"],
    answers: [
      q(/need|bring|passbook|without|चाहिए|लाना|पासबुक|लागत|आणा/i, ["What do I need to withdraw cash here?", "यहाँ से नकद निकालने के लिए क्या चाहिए?", "इथून रोख काढण्यासाठी काय लागते?"], [
        "A withdrawal slip with your passbook, or a cheque. Sign it the way you signed when you opened the account. For a large amount I also ask for an identity document.",
        "पासबुक के साथ निकासी पर्ची, या चेक। हस्ताक्षर वैसे ही करें जैसे खाता खोलते समय किए थे। बड़ी राशि के लिए पहचान पत्र भी माँगा जाता है।",
        "पासबुकसोबत पैसे काढण्याची स्लिप किंवा चेक. खाते उघडताना केली होती तशीच सही करा. मोठ्या रकमेसाठी ओळखपत्रही विचारले जाते.",
      ]),
      q(/limit|much|lakh|कितना|सीमा|लाख|किती|मर्यादा/i, ["Can I take out a very large amount?", "क्या बहुत बड़ी राशि निकाल सकते हैं?", "खूप मोठी रक्कम काढता येते का?"], [
        "Yes, with a cheque at your own branch. Tell the branch a day before, so the cash is ready. Better still, use a bank transfer: it is safer than carrying notes.",
        "हाँ, अपनी शाखा में चेक से। एक दिन पहले बता दें ताकि नकद तैयार रहे। बैंक ट्रांसफ़र और भी अच्छा है, नोट साथ ले जाने से ज़्यादा सुरक्षित है।",
        "हो, तुमच्या शाखेत चेकने. एक दिवस आधी सांगा, म्हणजे रोख तयार राहील. बँक ट्रान्सफर त्याहून चांगला, नोटा सोबत नेण्यापेक्षा सुरक्षित आहे.",
      ]),
      q(/sign|match|हस्ताक्षर|सही/i, ["What if my signature does not match?", "हस्ताक्षर मेल न खाए तो?", "सही जुळली नाही तर?"], [
        "I cannot pay until I am sure it is you. Show an identity document, and Customer Service can record your new signature.",
        "जब तक पहचान पक्की न हो, भुगतान नहीं होता। पहचान पत्र दिखाएँ। ग्राहक सेवा डेस्क नया हस्ताक्षर दर्ज कर सकता है।",
        "तुमची ओळख पटेपर्यंत पैसे देता येत नाहीत. ओळखपत्र दाखवा. ग्राहक सेवा डेस्क नवीन सही नोंदवू शकतो.",
      ]),
      q(/count|less|short|गिन|कम|मोज|कमी/i, ["Should I count the notes?", "क्या नोट गिनने चाहिए?", "नोटा मोजायला हव्यात का?"], [
        "Always, here at the counter, before you walk away. We cannot settle a difference afterwards. Then put the money away inside, not on the street.",
        "हमेशा, यहीं काउंटर पर, जाने से पहले। बाद में कमी का हिसाब नहीं हो पाता। पैसे अंदर ही रख लें, सड़क पर नहीं।",
        "नेहमी, इथेच काउंटरवर, निघण्यापूर्वी. नंतर फरक मिटवता येत नाही. पैसे आतच नीट ठेवा, रस्त्यावर नाही.",
      ]),
    ],
  },
  teller2: {
    name: ["Amit", "अमित", "अमित"],
    work: ["Cash deposit, counter 2", "नकद जमा, काउंटर 2", "रोख भरणे, काउंटर 2"],
    icon: "deposit",
    hello: ["Good morning. I take cash deposits. Is your pay-in slip ready?", "नमस्ते। यहाँ नकद जमा होता है। जमा पर्ची तैयार है?", "नमस्कार. इथे रोख भरली जाते. पैसे भरण्याची स्लिप तयार आहे का?"],
    desk: "teller",
    takes: ["in"],
    answers: [
      q(/fill|slip|write|भर|पर्ची|लिख|स्लिप|लिहा/i, ["How do I fill in the pay-in slip?", "जमा पर्ची कैसे भरें?", "पैसे भरण्याची स्लिप कशी भरायची?"], [
        "Write the date, the account number and the name of the account holder. Then the amount in figures and in words, and how many notes of each kind. Sign it. You can practise on the slips at the writing desk.",
        "तारीख, खाता नंबर और खाताधारक का नाम लिखें। फिर राशि अंकों और शब्दों में, और हर तरह के नोटों की गिनती। हस्ताक्षर करें। लिखने वाली मेज़ की पर्चियों पर अभ्यास कर सकते हैं।",
        "तारीख, खाते क्रमांक आणि खातेदाराचे नाव लिहा. नंतर रक्कम अंकात आणि अक्षरात, आणि प्रत्येक प्रकारच्या नोटांची संख्या. सही करा. लिहिण्याच्या टेबलावरच्या स्लिपवर सराव करता येतो.",
      ]),
      q(/other|someone|friend|दूसरे|किसी|दुसऱ्या|कोणाच्या/i, ["Can I pay into someone else's account?", "क्या किसी और के खाते में जमा कर सकते हैं?", "दुसऱ्याच्या खात्यात पैसे भरता येतात का?"], [
        "Yes. Write their account number, and your own name, phone number and signature. Never deposit cash for somebody who only phoned you: that is a common trick.",
        "हाँ। उनका खाता नंबर और अपना नाम, फ़ोन नंबर व हस्ताक्षर लिखें। जिसने केवल फ़ोन पर कहा हो, उसके लिए नकद कभी जमा न करें, यह ठगी का आम तरीका है।",
        "हो. त्यांचा खाते क्रमांक आणि तुमचे नाव, फोन क्रमांक व सही लिहा. फक्त फोनवर सांगणाऱ्या व्यक्तीसाठी रोख कधीही भरू नका, ही फसवणुकीची नेहमीची पद्धत आहे.",
      ]),
      q(/pan|tax|limit|पैन|पॅन|सीमा|मर्यादा/i, ["When is PAN needed?", "PAN कब ज़रूरी है?", "PAN कधी लागतो?"], [
        "Large cash deposits need your PAN, and the bank reports very large yearly totals to the tax department. The rules changed in April 2026, so ask for today's limit. If your account already has your PAN, you are fine.",
        "बड़ी नकद राशि जमा करने पर PAN चाहिए, और साल भर की बहुत बड़ी राशि की जानकारी आयकर विभाग को दी जाती है। अप्रैल 2026 में नियम बदले हैं, इसलिए आज की सीमा पूछ लें। खाते में PAN पहले से दर्ज हो तो परेशानी नहीं।",
        "मोठी रोख रक्कम भरताना PAN लागतो, आणि वर्षभराच्या खूप मोठ्या रकमेची माहिती आयकर विभागाला दिली जाते. एप्रिल 2026 मध्ये नियम बदलले, म्हणून आजची मर्यादा विचारा. खात्यात PAN आधीच नोंदलेला असेल तर अडचण नाही.",
      ]),
      q(/torn|damage|dirty|fake|फटे|नकली|फाट|बनावट/i, ["What about torn or fake notes?", "फटे या नकली नोट का क्या होता है?", "फाटक्या किंवा बनावट नोटांचे काय?"], [
        "Torn notes can be exchanged at any bank branch; badly damaged ones may get a part of their value. A fake note is kept by us and you get a receipt, but no money for it. Never pass it on: that is a crime.",
        "फटे नोट किसी भी बैंक शाखा में बदले जाते हैं। बहुत खराब नोट का कुछ मूल्य ही मिल सकता है। नकली नोट हम रख लेते हैं और रसीद देते हैं, पर पैसे नहीं मिलते। उसे आगे न चलाएँ, यह अपराध है।",
        "फाटक्या नोटा कोणत्याही बँक शाखेत बदलून मिळतात. खूप खराब नोटेचे काही मूल्यच मिळू शकते. बनावट नोट आम्ही ठेवून घेतो आणि पावती देतो, पण पैसे मिळत नाहीत. ती पुढे चालवू नका, तो गुन्हा आहे.",
      ]),
    ],
  },
  teller3: {
    name: ["Kavita", "कविता", "कविता"],
    work: ["Transfers and drafts, counter 3", "ट्रांसफ़र और ड्राफ़्ट, काउंटर 3", "ट्रान्सफर आणि ड्राफ्ट, काउंटर 3"],
    icon: "send",
    hello: ["Good morning. I do transfers, drafts and cheques. No cash at this counter.", "नमस्ते। यहाँ ट्रांसफ़र, ड्राफ़्ट और चेक का काम होता है। इस काउंटर पर नकद नहीं।", "नमस्कार. इथे ट्रान्सफर, ड्राफ्ट आणि चेकचे काम होते. या काउंटरवर रोख नाही."],
    answers: [
      q(/neft|rtgs|imps|transfer|send|भेज|ट्रांसफ़र|पाठव|ट्रान्सफर/i, ["NEFT, RTGS or UPI: which one?", "NEFT, RTGS या UPI: कौन सा?", "NEFT, RTGS की UPI: कोणते?"], [
        "UPI for small sums, usually up to ₹1 lakh a day. NEFT for any amount: it goes in batches every half hour. RTGS for ₹2 lakh and more, at once. NEFT and RTGS run day and night.",
        "छोटी राशि के लिए UPI, आम तौर पर दिन में ₹1 लाख तक। NEFT किसी भी राशि के लिए, यह हर आधे घंटे में जाता है। ₹2 लाख या उससे ज़्यादा के लिए RTGS, तुरंत। NEFT और RTGS दिन-रात चलते हैं।",
        "लहान रकमेसाठी UPI, साधारणपणे दिवसाला ₹1 लाखापर्यंत. NEFT कोणत्याही रकमेसाठी, ते दर अर्ध्या तासाने जाते. ₹2 लाख किंवा जास्तीसाठी RTGS, लगेच. NEFT आणि RTGS दिवसरात्र सुरू असतात.",
      ]),
      q(/wrong|mistake|गलत|ग़लत|चुक/i, ["I sent money to the wrong account.", "मैंने गलत खाते में पैसे भेज दिए।", "मी चुकीच्या खात्यात पैसे पाठवले."], [
        "Tell the bank straight away with the date, amount and reference number. We ask the other bank to contact that person. The money comes back only if they agree, so check the name on screen before you confirm.",
        "तुरंत बैंक को तारीख, राशि और संदर्भ संख्या बताएँ। हम दूसरे बैंक से उस व्यक्ति से संपर्क करने को कहते हैं। उनकी सहमति से ही पैसे लौटते हैं, इसलिए भेजने से पहले स्क्रीन पर नाम जाँचें।",
        "लगेच बँकेला तारीख, रक्कम आणि संदर्भ क्रमांक सांगा. आम्ही दुसऱ्या बँकेला त्या व्यक्तीशी संपर्क करायला सांगतो. त्यांच्या संमतीनेच पैसे परत येतात, म्हणून पाठवण्यापूर्वी स्क्रीनवरचे नाव तपासा.",
      ]),
      q(/draft|\bdd\b|ड्राफ़्ट|ड्राफ्ट/i, ["What is a demand draft for?", "डिमांड ड्राफ़्ट किसलिए होता है?", "डिमांड ड्राफ्ट कशासाठी असतो?"], [
        "It is a cheque that the bank itself guarantees, because you pay for it first. Colleges and government offices sometimes ask for one. It is valid for three months.",
        "यह ऐसा चेक है जिसकी गारंटी बैंक देता है, क्योंकि पैसे पहले ही ले लिए जाते हैं। कॉलेज और सरकारी दफ़्तर कभी-कभी इसे माँगते हैं। यह तीन महीने तक मान्य है।",
        "हा असा चेक आहे ज्याची हमी बँक देते, कारण पैसे आधीच घेतले जातात. कॉलेज आणि सरकारी कार्यालये कधीकधी तो मागतात. तो तीन महिने वैध असतो.",
      ]),
      POSITIVE_PAY,
      q(/cheque|clear|bounce|चेक|धनादेश/i, ["How long does a cheque take?", "चेक में कितना समय लगता है?", "चेक जमा व्हायला किती वेळ लागतो?"], [
        "Since October 2025 cheques are cleared through the day, so many are paid on the same working day. A cheque is valid for three months from its date. If it bounces there is a fee, and it can lead to a court case.",
        "अक्टूबर 2025 से चेक दिन भर में पास होते रहते हैं, इसलिए कई चेक उसी कार्य दिवस में जमा हो जाते हैं। चेक अपनी तारीख से तीन महीने तक मान्य है। बाउंस होने पर शुल्क लगता है और मामला अदालत तक जा सकता है।",
        "ऑक्टोबर 2025 पासून चेक दिवसभर वटवले जातात, त्यामुळे बरेच चेक त्याच कामाच्या दिवशी जमा होतात. चेक त्याच्या तारखेपासून तीन महिने वैध असतो. बाउन्स झाल्यास शुल्क लागते आणि प्रकरण कोर्टात जाऊ शकते.",
      ]),
    ],
  },
  teller4: {
    name: ["Nikhil", "निखिल", "निखिल"],
    work: ["Enquiry and KYC, counter 4", "पूछताछ और KYC, काउंटर 4", "चौकशी आणि KYC, काउंटर 4"],
    icon: "id",
    hello: ["Good morning. I help with statements, KYC and passbooks.", "नमस्ते। यहाँ स्टेटमेंट, KYC और पासबुक का काम होता है।", "नमस्कार. इथे स्टेटमेंट, KYC आणि पासबुकचे काम होते."],
    answers: [
      q(/kyc|aadhaar|address|केवाईसी|केवायसी|आधार|पता|पत्ता/i, ["Why do you ask for KYC again?", "KYC दोबारा क्यों माँगते हैं?", "KYC पुन्हा का मागता?"], [
        "Banks must check from time to time that your details are right. If nothing has changed, a simple declaration is enough, also in YONO or net banking. We never send a link by SMS and never ask for your OTP.",
        "बैंक को समय-समय पर जानकारी जाँचनी होती है। कुछ न बदला हो तो साधारण घोषणा काफ़ी है, YONO या नेट बैंकिंग से भी। हम SMS से लिंक नहीं भेजते और OTP कभी नहीं पूछते।",
        "बँकेला वेळोवेळी माहिती तपासावी लागते. काही बदलले नसेल तर साधी घोषणा पुरते, YONO किंवा नेट बँकिंगमधूनही. आम्ही SMS वर लिंक पाठवत नाही आणि OTP कधीही विचारत नाही.",
      ]),
      q(/statement|passbook|स्टेटमेंट|पासबुक|विवरण/i, ["How do I get a statement?", "स्टेटमेंट कैसे मिलेगा?", "स्टेटमेंट कसे मिळेल?"], [
        "The fastest way is YONO or net banking, as a PDF. The kiosk by the east wall prints your passbook. I can print a stamped statement for a visa or a loan.",
        "सबसे जल्दी YONO या नेट बैंकिंग से PDF में। पूर्वी दीवार का कियोस्क पासबुक छापता है। वीज़ा या लोन के लिए मुहर लगा स्टेटमेंट यहाँ से मिलता है।",
        "सर्वात लवकर YONO किंवा नेट बँकिंगमधून PDF. पूर्वेकडील भिंतीजवळचा कियोस्क पासबुक छापतो. व्हिसा किंवा कर्जासाठी शिक्का असलेले स्टेटमेंट इथून मिळते.",
      ]),
      q(/inactive|inoperative|dormant|closed|not used|निष्क्रिय|बंद/i, ["I have not used my account for years.", "मैंने सालों से खाता नहीं चलाया।", "मी अनेक वर्षे खाते वापरले नाही."], [
        "After two years without a transaction the account becomes inoperative. Your money is safe. Bring your identity and address proof to any branch, and we open it again without a fee.",
        "दो साल तक कोई लेनदेन न हो तो खाता निष्क्रिय हो जाता है। पैसे सुरक्षित रहते हैं। पहचान और पते का प्रमाण लेकर किसी भी शाखा में आएँ, खाता बिना शुल्क फिर चालू हो जाता है।",
        "दोन वर्षे व्यवहार झाला नाही तर खाते निष्क्रिय होते. तुमचे पैसे सुरक्षित असतात. ओळख आणि पत्त्याचा पुरावा घेऊन कोणत्याही शाखेत या, खाते शुल्काशिवाय पुन्हा सुरू होते.",
      ]),
    ],
  },
  teller5: {
    name: ["Meenal", "मीनल", "मीनल"],
    work: ["Priority counter, counter 5", "प्राथमिकता काउंटर, काउंटर 5", "प्राधान्य काउंटर, काउंटर 5"],
    icon: "users",
    hello: ["Good morning. Please take your time. I help senior citizens and disabled visitors first.", "नमस्ते। आराम से कीजिए। यहाँ वरिष्ठ नागरिकों और दिव्यांगजनों को पहले सेवा मिलती है।", "नमस्कार. सावकाश करा. इथे ज्येष्ठ नागरिक आणि दिव्यांगांना आधी सेवा मिळते."],
    desk: "teller",
    takes: ["in", "out"],
    answers: [
      q(/home|doorstep|come|घर|दारी/i, ["Can the bank come to my home?", "क्या बैंक घर आ सकता है?", "बँक घरी येऊ शकते का?"], [
        "Yes. People above 70 and people who cannot travel can ask for doorstep banking: cash, cheques, life certificate and more. There is a small fee per visit. Register at the branch or in the app.",
        "हाँ। 70 साल से ऊपर के लोग और जो आ नहीं सकते, वे घर पर बैंकिंग माँग सकते हैं: नकद, चेक, जीवन प्रमाण पत्र आदि। हर बार थोड़ा शुल्क लगता है। शाखा या ऐप में पंजीकरण करें।",
        "हो. 70 वर्षांवरील आणि प्रवास करू न शकणारे लोक घरपोच बँकिंग मागू शकतात: रोख, चेक, हयातीचा दाखला वगैरे. प्रत्येक भेटीला थोडे शुल्क असते. शाखेत किंवा ॲपमध्ये नोंदणी करा.",
      ]),
      q(/pension|life certificate|jeevan|पेंशन|जीवन|पेन्शन|हयात/i, ["How do I give my life certificate for the pension?", "पेंशन के लिए जीवन प्रमाण पत्र कैसे दें?", "पेन्शनसाठी हयातीचा दाखला कसा द्यायचा?"], [
        "Once a year, usually in November. Come here with your pension number and Aadhaar, or do it at home with the Jeevan Pramaan face app. We can also visit you.",
        "साल में एक बार, आम तौर पर नवंबर में। पेंशन नंबर और आधार लेकर यहाँ आएँ, या घर बैठे जीवन प्रमाण के फ़ेस ऐप से दें। हम घर भी आ सकते हैं।",
        "वर्षातून एकदा, साधारणपणे नोव्हेंबरमध्ये. पेन्शन क्रमांक आणि आधार घेऊन इथे या, किंवा घरबसल्या जीवन प्रमाणच्या फेस ॲपने द्या. आम्ही घरीही येऊ शकतो.",
      ]),
      q(/\bfd\b|interest|deposit|ब्याज|जमा|व्याज|ठेव/i, ["Do seniors get more interest?", "क्या वरिष्ठ नागरिकों को ज़्यादा ब्याज मिलता है?", "ज्येष्ठांना जास्त व्याज मिळते का?"], [
        "On fixed deposits, usually half a per cent more, from the age of 60. The Senior Citizens Savings Scheme can also be opened here. If you pay no income tax, one declaration a year stops the tax cut from your interest. Since April 2026 it is Form 121.",
        "60 साल की उम्र से FD पर आम तौर पर आधा प्रतिशत ज़्यादा। वरिष्ठ नागरिक बचत योजना भी यहाँ खुलती है। आयकर नहीं देते तो साल में एक घोषणा से ब्याज पर टैक्स नहीं कटता। अप्रैल 2026 से इसके लिए फ़ॉर्म 121 है।",
        "60 वर्षांपासून FD वर साधारणपणे अर्धा टक्का जास्त. ज्येष्ठ नागरिक बचत योजनाही इथे उघडते. आयकर भरत नसाल तर वर्षातून एका घोषणेने व्याजावरचा कर कापला जात नाही. एप्रिल 2026 पासून त्यासाठी फॉर्म 121 आहे.",
      ]),
    ],
  },
  acc_open: {
    name: ["Rohan", "रोहन", "रोहन"],
    work: ["Account opening", "खाता खोलना", "खाते उघडणे"],
    icon: "id",
    hello: ["Hello, please sit down. Would you like to open an account?", "नमस्ते, बैठिए। खाता खोलना है?", "नमस्कार, बसा. खाते उघडायचे आहे का?"],
    desk: "account",
    answers: [
      q(/document|need|bring|paper|दस्तावेज|काग़ज़|कागज|चाहिए|कागदपत्र|लागत/i, ["Which documents do I need?", "कौन से दस्तावेज़ चाहिए?", "कोणती कागदपत्रे लागतात?"], [
        "Your PAN, one document with your address, such as Aadhaar, passport or voter ID, and a photo. No PAN? There is a declaration form for that. With Aadhaar and your mobile number it takes about 15 minutes.",
        "PAN, पते वाला एक दस्तावेज़, जैसे आधार, पासपोर्ट या वोटर ID, और एक फ़ोटो। PAN नहीं है तो उसके लिए घोषणा फ़ॉर्म है। आधार और मोबाइल नंबर हों तो लगभग 15 मिनट लगते हैं।",
        "PAN, पत्ता असलेले एक कागदपत्र, जसे आधार, पासपोर्ट किंवा मतदार ओळखपत्र, आणि एक फोटो. PAN नसेल तर त्यासाठी घोषणा फॉर्म आहे. आधार आणि मोबाइल नंबर असेल तर साधारण 15 मिनिटे लागतात.",
      ]),
      q(/which|type|kind|savings|current|कौन|बचत|चालू|कोणत/i, ["Which account is right for me?", "मेरे लिए कौन सा खाता सही है?", "माझ्यासाठी कोणते खाते योग्य आहे?"], [
        "A savings account for salary and daily money. A current account for a business with many payments. A basic savings account if you want a free card and few transactions. Children can have one too, with a parent.",
        "वेतन और रोज़ के पैसों के लिए बचत खाता। ज़्यादा लेनदेन वाले व्यवसाय के लिए चालू खाता। मुफ़्त कार्ड और कम लेनदेन चाहिए तो बेसिक बचत खाता। माता-पिता के साथ बच्चों का खाता भी खुलता है।",
        "पगार आणि रोजच्या पैशांसाठी बचत खाते. जास्त व्यवहार असलेल्या व्यवसायासाठी चालू खाते. मोफत कार्ड आणि कमी व्यवहार हवे असतील तर बेसिक बचत खाते. पालकांसोबत मुलांचेही खाते उघडते.",
      ]),
      q(/minimum|balance|charge|न्यूनतम|शुल्क|किमान/i, ["Must I keep a minimum balance?", "क्या न्यूनतम राशि रखनी होती है?", "किमान रक्कम ठेवावी लागते का?"], [
        "Not in an ordinary SBI savings account: there is no charge for a low balance. A current account does have a monthly minimum. Ask for the list of charges before you sign.",
        "SBI के साधारण बचत खाते में नहीं, कम राशि पर कोई शुल्क नहीं है। चालू खाते में हर महीने की न्यूनतम राशि होती है। हस्ताक्षर से पहले शुल्क की सूची माँग लें।",
        "SBI च्या साध्या बचत खात्यात नाही, कमी रकमेवर शुल्क नाही. चालू खात्यात दर महिन्याची किमान रक्कम असते. सही करण्यापूर्वी शुल्कांची यादी मागा.",
      ]),
      q(/nominee|death|नामांकित|नॉमिनी|नामनिर्देश|वारस/i, ["Why should I name a nominee?", "नॉमिनी क्यों बनाएँ?", "नॉमिनी का नेमावा?"], [
        "So that your family gets the money quickly if something happens to you. Since November 2025 you can name up to four people and give each a share. It is free, and you can change it at any time.",
        "ताकि कुछ हो जाने पर परिवार को पैसे जल्दी मिलें। नवंबर 2025 से आप चार लोगों तक के नाम दे सकते हैं और हर एक का हिस्सा तय कर सकते हैं। यह मुफ़्त है और कभी भी बदल सकते हैं।",
        "म्हणजे काही झाल्यास कुटुंबाला पैसे लवकर मिळतात. नोव्हेंबर 2025 पासून तुम्ही चार जणांपर्यंत नावे देऊ शकता आणि प्रत्येकाचा हिस्सा ठरवू शकता. हे मोफत आहे आणि कधीही बदलता येते.",
      ]),
      q(/safe|insur|bank fail|सुरक्षित|बीमा|विमा/i, ["Is my money safe in a bank?", "क्या बैंक में पैसे सुरक्षित हैं?", "बँकेत पैसे सुरक्षित आहेत का?"], [
        "Yes. Deposits in each bank are insured up to ₹5 lakh per person by the DICGC, a part of the Reserve Bank. You pay nothing for it. Your own part is to keep your PIN and OTP to yourself.",
        "हाँ। हर बैंक में एक व्यक्ति की ₹5 लाख तक की जमा राशि का बीमा रिज़र्व बैंक की संस्था DICGC करती है। इसका कोई शुल्क नहीं। आपका काम है PIN और OTP किसी को न बताना।",
        "हो. प्रत्येक बँकेत एका व्यक्तीच्या ₹5 लाखांपर्यंतच्या ठेवीचा विमा रिझर्व्ह बँकेची संस्था DICGC करते. त्यासाठी पैसे लागत नाहीत. तुमचे काम म्हणजे PIN आणि OTP कोणालाही न सांगणे.",
      ]),
    ],
  },
  loan: {
    name: ["Suresh", "सुरेश", "सुरेश"],
    work: ["Loans", "लोन", "कर्ज"],
    icon: "percent",
    hello: ["Hello, please sit down. What do you need the loan for?", "नमस्ते, बैठिए। लोन किस काम के लिए चाहिए?", "नमस्कार, बसा. कर्ज कशासाठी हवे आहे?"],
    desk: "loan",
    answers: [
      q(/how much|eligib|salary|income|कितना|वेतन|आय|किती|पगार|उत्पन्न/i, ["How much can I borrow?", "कितना लोन मिल सकता है?", "किती कर्ज मिळू शकते?"], [
        "As a rule of thumb, all your EMIs together should stay below half of your monthly income. Your credit score and your age count as well. Try your own numbers in the loan calculator.",
        "मोटे तौर पर, आपकी सभी EMI मिलाकर मासिक आय के आधे से कम होनी चाहिए। क्रेडिट स्कोर और उम्र भी देखी जाती है। लोन कैलकुलेटर में अपनी संख्या डालकर देखें।",
        "साधारण नियम असा की तुमचे सर्व EMI मिळून मासिक उत्पन्नाच्या निम्म्यापेक्षा कमी असावेत. क्रेडिट स्कोर आणि वयही पाहिले जाते. कर्ज कॅल्क्युलेटरमध्ये तुमचे आकडे टाकून पाहा.",
      ]),
      RATE_NOTE,
      q(/document|paper|दस्तावेज|काग़ज़|कागदपत्र/i, ["Which papers should I bring?", "कौन से काग़ज़ लाऊँ?", "कोणते कागद आणू?"], [
        "PAN, Aadhaar, three months of salary slips, six months of bank statements and your latest tax return. For a home or a car also the papers of what you are buying.",
        "PAN, आधार, तीन महीने की वेतन पर्ची, छह महीने का बैंक स्टेटमेंट और पिछला आयकर रिटर्न। घर या गाड़ी के लिए उसके काग़ज़ भी।",
        "PAN, आधार, तीन महिन्यांच्या पगार स्लिप, सहा महिन्यांचे बँक स्टेटमेंट आणि मागचे आयकर रिटर्न. घर किंवा गाडीसाठी त्याचे कागदही.",
      ]),
      q(/score|cibil|credit|स्कोर|सिबिल/i, ["What is a credit score?", "क्रेडिट स्कोर क्या है?", "क्रेडिट स्कोर म्हणजे काय?"], [
        "A number from 300 to 900 that shows how well you repaid so far. Above 750 is good. Pay EMIs and cards on time and it goes up. You can see your report once a year for free.",
        "300 से 900 के बीच की संख्या, जो बताती है कि आपने अब तक उधार कैसे चुकाया। 750 से ऊपर अच्छा है। EMI और कार्ड समय पर भरें तो बढ़ता है। साल में एक बार रिपोर्ट मुफ़्त मिलती है।",
        "300 ते 900 मधला आकडा, जो तुम्ही आतापर्यंत कर्ज कसे फेडले ते दाखवतो. 750 च्या वर चांगला. EMI आणि कार्ड वेळेवर भरा, म्हणजे तो वाढतो. वर्षातून एकदा अहवाल मोफत मिळतो.",
      ]),
      q(/gold|सोना|गोल्ड|सोने|सोन्या/i, ["How does a gold loan work?", "गोल्ड लोन कैसे मिलता है?", "सोने तारण कर्ज कसे मिळते?"], [
        "We weigh and test your gold in front of you and lend a part of its value. The gold stays in our strong room and comes back when you repay. It is quick, but if you do not pay, the gold can be sold.",
        "सोने का वज़न और जाँच आपके सामने होती है और उसके मूल्य का एक हिस्सा लोन मिलता है। सोना हमारे स्ट्रॉन्ग रूम में रहता है और चुकाने पर वापस मिलता है। यह जल्दी मिलता है, पर न चुकाने पर सोना बिक सकता है।",
        "सोन्याचे वजन आणि तपासणी तुमच्यासमोर होते आणि त्याच्या किमतीचा काही भाग कर्ज मिळतो. सोने आमच्या स्ट्राँग रूममध्ये राहते आणि फेडल्यावर परत मिळते. हे लवकर मिळते, पण फेडले नाही तर सोने विकले जाऊ शकते.",
      ]),
    ],
  },
  cservice: {
    name: ["Farah", "फ़राह", "फराह"],
    work: ["Customer service", "ग्राहक सेवा", "ग्राहक सेवा"],
    icon: "call",
    hello: ["Hello, please sit down. What went wrong, or what should we change?", "नमस्ते, बैठिए। क्या परेशानी है, या क्या बदलना है?", "नमस्कार, बसा. काय अडचण आहे, किंवा काय बदलायचे आहे?"],
    desk: "card",
    answers: [
      q(/lost|stolen|block|card|खो|चोरी|कार्ड|हरव/i, ["I lost my card.", "मेरा कार्ड खो गया।", "माझे कार्ड हरवले."], [
        "Block it now, before anything else: call 1800 1234 or 1800 2100, or use YONO. Then I order a new card for you. Report payments you did not make within three days, and you should not lose that money.",
        "सबसे पहले अभी ब्लॉक करें: 1800 1234 या 1800 2100 पर कॉल करें, या YONO में। फिर यहाँ से नया कार्ड मँगाते हैं। जो भुगतान आपने नहीं किए, उनकी शिकायत तीन दिन में करें, तब आम तौर पर पैसे का नुकसान नहीं होता।",
        "सर्वात आधी आत्ता ब्लॉक करा: 1800 1234 किंवा 1800 2100 वर फोन करा, किंवा YONO मध्ये. मग इथून नवीन कार्ड मागवू. तुम्ही न केलेल्या पेमेंटची तक्रार तीन दिवसांत करा, म्हणजे साधारणपणे पैशांचे नुकसान होत नाही.",
      ]),
      q(/complain|ombudsman|शिकायत|लोकपाल|तक्रार/i, ["How do I make a complaint?", "शिकायत कैसे करें?", "तक्रार कशी करायची?"], [
        "Tell me, and you get a number for it. If it is not solved, write to the branch manager. After 30 days without a proper answer you can go to the RBI Ombudsman at cms.rbi.org.in, free of charge.",
        "यहाँ बताइए, आपको शिकायत संख्या मिलेगी। हल न हो तो शाखा प्रबंधक को लिखें। 30 दिन में ठीक उत्तर न मिले तो cms.rbi.org.in पर RBI लोकपाल के पास जा सकते हैं, बिना शुल्क।",
        "इथे सांगा, तुम्हाला तक्रार क्रमांक मिळेल. सुटली नाही तर शाखा व्यवस्थापकांना लिहा. 30 दिवसांत योग्य उत्तर मिळाले नाही तर cms.rbi.org.in वर RBI लोकपालाकडे जाता येते, शुल्क नाही.",
      ]),
      q(/mobile|phone|number|मोबाइल|नंबर|मोबाईल/i, ["I have a new phone number.", "मेरा फ़ोन नंबर बदल गया है।", "माझा फोन नंबर बदलला आहे."], [
        "Change it as soon as you can, because your OTPs go to the old number. Bring your passbook and an identity document here, or do it at an SBI ATM with your card and PIN.",
        "जितना जल्दी हो सके बदलवाएँ, क्योंकि OTP पुराने नंबर पर जाते हैं। पासबुक और पहचान पत्र लेकर यहाँ आएँ, या SBI ATM पर कार्ड और PIN से करें।",
        "शक्य तितक्या लवकर बदला, कारण OTP जुन्या नंबरवर जातात. पासबुक आणि ओळखपत्र घेऊन इथे या, किंवा SBI ATM वर कार्ड आणि PIN ने करा.",
      ]),
      q(/fraud|cheat|scam|1930|ठग|धोखा|फसव/i, ["Someone took money from my account.", "किसी ने मेरे खाते से पैसे निकाल लिए।", "कोणीतरी माझ्या खात्यातून पैसे काढले."], [
        "Call 1930, the national cybercrime line, at once, and our number 1800 1234. The first hour matters most, because the money can still be stopped. Then report it at cybercrime.gov.in and bring me that number.",
        "तुरंत राष्ट्रीय साइबर अपराध हेल्पलाइन 1930 और हमारे नंबर 1800 1234 पर कॉल करें। पहला घंटा सबसे ज़रूरी है, तब पैसे रुक सकते हैं। फिर cybercrime.gov.in पर शिकायत करें और वह संख्या यहाँ लाएँ।",
        "लगेच राष्ट्रीय सायबर गुन्हे हेल्पलाइन 1930 आणि आमच्या 1800 1234 वर फोन करा. पहिला तास सर्वात महत्त्वाचा, तेव्हा पैसे थांबवता येतात. नंतर cybercrime.gov.in वर तक्रार करा आणि तो क्रमांक इथे आणा.",
      ]),
    ],
  },
  insur: {
    name: ["Anjali", "अंजलि", "अंजली"],
    work: ["Insurance and investment", "बीमा और निवेश", "विमा आणि गुंतवणूक"],
    icon: "shield",
    hello: ["Hello, please sit down. Do you want to protect your family, or let money grow?", "नमस्ते, बैठिए। परिवार की सुरक्षा चाहिए, या पैसे बढ़ाने हैं?", "नमस्कार, बसा. कुटुंबाचे संरक्षण हवे आहे, की पैसे वाढवायचे आहेत?"],
    answers: [
      q(/cheap|jeevan|suraksha|436|सस्ता|योजना|स्वस्त|जीवन|सुरक्षा/i, ["What is the cheapest cover?", "सबसे सस्ता बीमा कौन सा है?", "सर्वात स्वस्त विमा कोणता?"], [
        "Two government schemes. PMSBY costs ₹20 a year and pays ₹2 lakh after a fatal accident, for ages 18 to 70. PMJJBY costs ₹436 a year and pays ₹2 lakh after death from any cause, for ages 18 to 50. Both are paid from your account.",
        "दो सरकारी योजनाएँ। PMSBY साल का ₹20, दुर्घटना में मृत्यु पर ₹2 लाख, उम्र 18 से 70। PMJJBY साल का ₹436, किसी भी कारण से मृत्यु पर ₹2 लाख, उम्र 18 से 50। दोनों का पैसा खाते से कटता है।",
        "दोन सरकारी योजना. PMSBY वर्षाला ₹20, अपघाती मृत्यूनंतर ₹2 लाख, वय 18 ते 70. PMJJBY वर्षाला ₹436, कोणत्याही कारणाने मृत्यूनंतर ₹2 लाख, वय 18 ते 50. दोन्हीचे पैसे खात्यातून जातात.",
      ]),
      q(/must|force|loan|compul|ज़रूरी|जरूरी|मजबूर|सक्ती|आवश्यक/i, ["Must I buy insurance to get a loan or a locker?", "क्या लोन या लॉकर के लिए बीमा लेना ज़रूरी है?", "कर्ज किंवा लॉकरसाठी विमा घेणे आवश्यक आहे का?"], [
        "No. It can be useful, but nobody may force you to buy it. If you did buy a life policy, you have 30 days from getting the papers to return it.",
        "नहीं। यह उपयोगी हो सकता है, पर कोई मजबूर नहीं कर सकता। जीवन बीमा ले लिया हो तो काग़ज़ मिलने के 30 दिन के अंदर लौटा सकते हैं।",
        "नाही. तो उपयोगी असू शकतो, पण कोणीही सक्ती करू शकत नाही. जीवन विमा घेतला असेल तर कागद मिळाल्यापासून 30 दिवसांत परत करता येतो.",
      ]),
      q(/sip|mutual|fund|invest|म्यूचुअल|निवेश|म्युच्युअल|गुंतवणूक/i, ["What is an SIP?", "SIP क्या है?", "SIP म्हणजे काय?"], [
        "A fixed sum that goes into a mutual fund every month, from about ₹500. Prices go up and down, so you can also lose money. Use it for goals five years away or more, and keep your emergency money in the bank.",
        "हर महीने एक तय राशि म्यूचुअल फ़ंड में जाती है, लगभग ₹500 से। दाम ऊपर-नीचे होते हैं, इसलिए नुकसान भी हो सकता है। पाँच साल या उससे दूर के लक्ष्य के लिए लें, और ज़रूरत का पैसा बैंक में रखें।",
        "दर महिन्याला ठरावीक रक्कम म्युच्युअल फंडात जाते, साधारण ₹500 पासून. किमती वर-खाली होतात, त्यामुळे नुकसानही होऊ शकते. पाच वर्षे किंवा त्याहून दूरच्या उद्दिष्टांसाठी वापरा, आणि अडचणीचे पैसे बँकेत ठेवा.",
      ]),
      q(/pension|atal|retire|पेंशन|अटल|पेन्शन|निवृत्त/i, ["How can I get a pension later?", "आगे चलकर पेंशन कैसे मिले?", "पुढे पेन्शन कशी मिळेल?"], [
        "With Atal Pension Yojana you pay a little every month and get ₹1,000 to ₹5,000 a month from the age of 60. You can join from 18 to 40 if you do not pay income tax. The National Pension System suits larger savings.",
        "अटल पेंशन योजना में हर महीने थोड़ा जमा करें और 60 साल से हर महीने ₹1,000 से ₹5,000 पाएँ। 18 से 40 साल के वे लोग जुड़ सकते हैं जो आयकर नहीं देते। बड़ी बचत के लिए राष्ट्रीय पेंशन प्रणाली ठीक है।",
        "अटल पेन्शन योजनेत दर महिन्याला थोडे भरा आणि 60 व्या वर्षापासून दरमहा ₹1,000 ते ₹5,000 मिळवा. आयकर न भरणारे 18 ते 40 वर्षांचे लोक सामील होऊ शकतात. मोठ्या बचतीसाठी राष्ट्रीय पेन्शन प्रणाली योग्य आहे.",
      ]),
    ],
  },
  yono: {
    name: ["Arjun", "अर्जुन", "अर्जुन"],
    work: ["YONO and digital help", "YONO और डिजिटल मदद", "YONO आणि डिजिटल मदत"],
    icon: "phone",
    hello: ["Hi! Bring out your phone. I will help you set up the app and UPI.", "नमस्ते! फ़ोन निकालिए, ऐप और UPI चालू करते हैं।", "नमस्कार! फोन काढा, ॲप आणि UPI सुरू करूया."],
    answers: [
      q(/start|install|register|yono|शुरू|चालू|योनो|सुरू/i, ["How do I start with YONO?", "YONO कैसे शुरू करें?", "YONO कसे सुरू करायचे?"], [
        "Install it only from the Play Store or App Store. Register with your account number and debit card, or your net banking login, on the phone that has your registered SIM. Choose an MPIN that nobody can guess.",
        "केवल Play Store या App Store से इंस्टॉल करें। जिस फ़ोन में पंजीकृत सिम है, उसी पर खाता नंबर और डेबिट कार्ड, या नेट बैंकिंग लॉगिन से पंजीकरण करें। ऐसा MPIN चुनें जो कोई अंदाज़ा न लगा सके।",
        "फक्त Play Store किंवा App Store वरून इन्स्टॉल करा. नोंदणीकृत सिम असलेल्या फोनवर खाते क्रमांक आणि डेबिट कार्ड, किंवा नेट बँकिंग लॉगिनने नोंदणी करा. कोणाला ओळखता येणार नाही असा MPIN निवडा.",
      ]),
      q(/receive|collect|qr|upi|scan|यूपीआई|स्कैन|पाने|यूपीआय|स्कॅन|मिळ/i, ["Do I need my PIN to receive money?", "क्या पैसे पाने के लिए PIN चाहिए?", "पैसे मिळवण्यासाठी PIN लागतो का?"], [
        "Never. The UPI PIN and scanning a QR code are only for paying. If someone says \"enter your PIN to get the money\", it is a trick. End the call.",
        "कभी नहीं। UPI PIN और QR कोड स्कैन करना केवल पैसे देने के लिए है। कोई कहे कि पैसे पाने के लिए PIN डालो, तो यह ठगी है। कॉल काट दें।",
        "कधीच नाही. UPI PIN आणि QR कोड स्कॅन करणे फक्त पैसे देण्यासाठी आहे. पैसे मिळवण्यासाठी PIN टाका असे कोणी म्हटले तर ती फसवणूक आहे. फोन बंद करा.",
      ]),
      q(/lost|phone|stolen|खो|फ़ोन|हरव|फोन/i, ["My phone was stolen. What now?", "मेरा फ़ोन चोरी हो गया। अब क्या करूँ?", "माझा फोन चोरीला गेला. आता काय करू?"], [
        "Block the SIM with your mobile company, then call 1800 1234 to stop YONO and UPI. Change your net banking password from another device. When you have the new SIM, register again.",
        "मोबाइल कंपनी से सिम ब्लॉक कराएँ, फिर 1800 1234 पर कॉल करके YONO और UPI रुकवाएँ। दूसरे डिवाइस से नेट बैंकिंग का पासवर्ड बदलें। नया सिम मिलने पर फिर पंजीकरण करें।",
        "मोबाइल कंपनीकडून सिम ब्लॉक करा, मग 1800 1234 वर फोन करून YONO आणि UPI थांबवा. दुसऱ्या उपकरणावरून नेट बँकिंगचा पासवर्ड बदला. नवीन सिम मिळाल्यावर पुन्हा नोंदणी करा.",
      ]),
      q(/screen|share|anydesk|apk|ऐप|ॲप|शेयर|शेअर/i, ["A caller wants me to install an app.", "कॉल करने वाला ऐप इंस्टॉल करने को कहता है।", "फोन करणारा ॲप इन्स्टॉल करायला सांगतो."], [
        "Do not. Screen-sharing apps and files sent in a chat let a thief see your OTPs. The bank never asks for that. Hang up, and if you already did it, switch the phone off and call 1930.",
        "न करें। स्क्रीन शेयर करने वाले ऐप और चैट में भेजी फ़ाइलों से ठग आपका OTP देख लेता है। बैंक ऐसा कभी नहीं कहता। कॉल काट दें। कर चुके हों तो फ़ोन बंद करें और 1930 पर कॉल करें।",
        "करू नका. स्क्रीन शेअर करणारी ॲप्स आणि चॅटवर पाठवलेल्या फाइल्समधून चोर तुमचा OTP पाहतो. बँक असे कधीही सांगत नाही. फोन बंद करा. आधीच केले असेल तर मोबाइल बंद करा आणि 1930 वर फोन करा.",
      ]),
    ],
  },
  rm1: {
    name: ["Vikram", "विक्रम", "विक्रम"],
    work: ["Relationship manager, wealth", "रिलेशनशिप मैनेजर, संपत्ति", "रिलेशनशिप मॅनेजर, संपत्ती"],
    icon: "cash",
    hello: ["Welcome, please have a seat. Shall we look at your plans for the next years?", "स्वागत है, बैठिए। आगे के सालों की योजना देखें?", "स्वागत आहे, बसा. पुढच्या वर्षांची योजना पाहूया का?"],
    answers: [
      q(/fd|fixed|deposit|जमा|ठेव/i, ["Is one large fixed deposit a good idea?", "क्या एक बड़ी FD ठीक है?", "एक मोठी FD योग्य आहे का?"], [
        "Better make several with different end dates. Then some money is free every year, and you do not break the whole deposit when you need a little. Taking an FD out early costs a small part of the interest.",
        "अलग-अलग अवधि की कई FD बनाना बेहतर है। तब हर साल कुछ पैसे खुलते हैं और थोड़ी ज़रूरत पर पूरी FD नहीं तोड़नी पड़ती। FD समय से पहले तोड़ने पर ब्याज का कुछ हिस्सा कम मिलता है।",
        "वेगवेगळ्या मुदतीच्या अनेक FD करणे चांगले. मग दरवर्षी काही पैसे मोकळे होतात आणि थोड्या गरजेसाठी पूर्ण FD मोडावी लागत नाही. FD मुदतीपूर्वी मोडल्यास व्याजाचा काही भाग कमी मिळतो.",
      ]),
      q(/demat|share|stock|डीमैट|शेयर|डिमॅट|शेअर/i, ["What is a demat account?", "डीमैट खाता क्या है?", "डिमॅट खाते म्हणजे काय?"], [
        "It keeps your shares and bonds in electronic form. You need it with a trading account and your bank account to buy shares. Prices can fall, so invest only what you can leave alone for years.",
        "इसमें शेयर और बॉन्ड इलेक्ट्रॉनिक रूप में रहते हैं। शेयर ख़रीदने के लिए इसके साथ ट्रेडिंग खाता और बैंक खाता चाहिए। दाम गिर सकते हैं, इसलिए उतना ही लगाएँ जितना सालों तक छोड़ सकें।",
        "त्यात शेअर आणि बाँड इलेक्ट्रॉनिक स्वरूपात राहतात. शेअर घेण्यासाठी त्यासोबत ट्रेडिंग खाते आणि बँक खाते लागते. किमती पडू शकतात, म्हणून वर्षानुवर्षे बाजूला ठेवता येतील तेवढेच गुंतवा.",
      ]),
      q(/guarantee|double|return|गारंटी|दोगुन|हमी|दुप्पट/i, ["Someone promises to double my money.", "कोई पैसे दोगुने करने का वादा करता है।", "कोणीतरी पैसे दुप्पट करण्याचे वचन देतो."], [
        "Walk away. High profit without risk does not exist. Check on sebi.gov.in or sachet.rbi.org.in whether the company is registered, and never pay into a person's private account.",
        "दूर रहें। बिना जोखिम के ज़्यादा मुनाफ़ा नहीं होता। sebi.gov.in या sachet.rbi.org.in पर देखें कि कंपनी पंजीकृत है या नहीं, और किसी के निजी खाते में पैसे कभी न डालें।",
        "दूर राहा. जोखमीशिवाय मोठा नफा नसतो. sebi.gov.in किंवा sachet.rbi.org.in वर कंपनी नोंदणीकृत आहे का ते पाहा, आणि कोणाच्या खासगी खात्यात पैसे कधीही भरू नका.",
      ]),
    ],
  },
  rm2: {
    name: ["Leena", "लीना", "लीना"],
    work: ["Relationship manager, NRI", "रिलेशनशिप मैनेजर, NRI", "रिलेशनशिप मॅनेजर, NRI"],
    icon: "globe",
    hello: ["Welcome. I look after customers who live abroad and their families here.", "स्वागत है। यहाँ विदेश में रहने वाले ग्राहकों और उनके परिवारों का काम होता है।", "स्वागत आहे. इथे परदेशात राहणाऱ्या ग्राहकांचे आणि त्यांच्या कुटुंबांचे काम होते."],
    answers: [
      q(/nre|nro|difference|एनआरई|अंतर|फ़र्क|फरक/i, ["NRE or NRO: what is the difference?", "NRE और NRO में क्या अंतर है?", "NRE आणि NRO मध्ये काय फरक आहे?"], [
        "NRE is for money you earn abroad: the interest is free of tax in India, and you can send it all back. NRO is for income in India, such as rent. Its interest is taxed, and you can send out up to one million US dollars a year.",
        "NRE विदेश की कमाई के लिए है: ब्याज पर भारत में टैक्स नहीं और पूरा पैसा वापस भेज सकते हैं। NRO भारत की आय, जैसे किराए के लिए है। उसके ब्याज पर टैक्स लगता है और साल में दस लाख अमेरिकी डॉलर तक बाहर भेज सकते हैं।",
        "NRE परदेशातल्या कमाईसाठी आहे: व्याजावर भारतात कर नाही आणि सर्व पैसे परत पाठवता येतात. NRO भारतातल्या उत्पन्नासाठी, जसे भाडे. त्याच्या व्याजावर कर लागतो आणि वर्षाला दहा लाख अमेरिकी डॉलरपर्यंत बाहेर पाठवता येतात.",
      ]),
      q(/move|abroad|convert|existing|विदेश|परदेश/i, ["I am moving abroad. What about my savings account?", "मैं विदेश जा रहा हूँ। बचत खाते का क्या होगा?", "मी परदेशात जात आहे. बचत खात्याचे काय?"], [
        "Tell us, and we change it into an NRO account. An ordinary savings account is not allowed for someone who lives abroad. You need your passport, visa and proof of your address there.",
        "हमें बताएँ, हम उसे NRO खाते में बदल देंगे। विदेश में रहने वाले के लिए साधारण बचत खाता मान्य नहीं है। पासपोर्ट, वीज़ा और वहाँ के पते का प्रमाण चाहिए।",
        "आम्हाला सांगा, आम्ही ते NRO खात्यात बदलू. परदेशात राहणाऱ्यासाठी साधे बचत खाते चालत नाही. पासपोर्ट, व्हिसा आणि तिथल्या पत्त्याचा पुरावा लागतो.",
      ]),
      q(/swift|receive|send|remit|भेज|स्विफ्ट|पाठव/i, ["What does my family abroad need to send money?", "विदेश से पैसे भेजने के लिए क्या चाहिए?", "परदेशातून पैसे पाठवण्यासाठी काय लागते?"], [
        "Your full name as in the bank, the account number, the branch IFSC and our SWIFT code. Compare the exchange rate and the fee of the sender's bank with other services before sending.",
        "बैंक में लिखा आपका पूरा नाम, खाता नंबर, शाखा का IFSC और हमारा SWIFT कोड। भेजने से पहले विनिमय दर और शुल्क की दूसरी सेवाओं से तुलना करें।",
        "बँकेतले तुमचे पूर्ण नाव, खाते क्रमांक, शाखेचा IFSC आणि आमचा SWIFT कोड. पाठवण्यापूर्वी विनिमय दर आणि शुल्काची इतर सेवांशी तुलना करा.",
      ]),
    ],
  },
  rm3: {
    name: ["Deepak", "दीपक", "दीपक"],
    work: ["Home loans", "गृह लोन", "गृहकर्ज"],
    icon: "home",
    hello: ["Welcome, please have a seat. Have you already found a home?", "स्वागत है, बैठिए। घर देख लिया है?", "स्वागत आहे, बसा. घर पाहिले आहे का?"],
    desk: "loan",
    answers: [
      q(/own|down|margin|percent|अपना|डाउन|स्वतः|भाग/i, ["How much must I pay myself?", "अपनी तरफ़ से कितना देना होगा?", "स्वतः किती भरावे लागेल?"], [
        "At least 10 per cent up to a loan of ₹30 lakh, 20 per cent up to ₹75 lakh and 25 per cent above. Stamp duty and registration come on top, so plan for these too.",
        "₹30 लाख तक के लोन में कम से कम 10 प्रतिशत, ₹75 लाख तक 20 प्रतिशत और उससे ऊपर 25 प्रतिशत। स्टाम्प ड्यूटी और रजिस्ट्री अलग से, इसका भी इंतज़ाम रखें।",
        "₹30 लाखांपर्यंतच्या कर्जात किमान 10 टक्के, ₹75 लाखांपर्यंत 20 टक्के आणि त्यावर 25 टक्के. मुद्रांक शुल्क आणि नोंदणी वेगळी, त्याचीही तयारी ठेवा.",
      ]),
      q(/early|prepay|close|जल्दी|पहले|लवकर|आधी/i, ["Can I repay early?", "क्या समय से पहले चुका सकते हैं?", "मुदतीपूर्वी फेडता येते का?"], [
        "Yes, and with a floating rate there is no penalty for a person. One extra EMI a year shortens a 20-year loan by about three years. When it is paid off, you get your property papers back within 30 days.",
        "हाँ, फ़्लोटिंग दर पर व्यक्ति को कोई जुर्माना नहीं लगता। साल में एक अतिरिक्त EMI से 20 साल का लोन लगभग तीन साल घट जाता है। पूरा चुकाने पर 30 दिन में संपत्ति के काग़ज़ वापस मिलते हैं।",
        "हो, फ्लोटिंग दरावर व्यक्तीला दंड नसतो. वर्षातून एक जास्तीचा EMI भरल्यास 20 वर्षांचे कर्ज साधारण तीन वर्षांनी कमी होते. पूर्ण फेडल्यावर 30 दिवसांत मालमत्तेचे कागद परत मिळतात.",
      ]),
      RATE_NOTE,
      q(/check|title|builder|rera|जाँच|बिल्डर|तपास/i, ["What should I check before I buy?", "ख़रीदने से पहले क्या जाँचूँ?", "घेण्यापूर्वी काय तपासू?"], [
        "The RERA number of the project on your state's website, a clear title, approved plans and no old loan on the property. Our lawyer and valuer check the papers too, before the loan is paid.",
        "राज्य की वेबसाइट पर प्रोजेक्ट का RERA नंबर, साफ़ मालिकाना हक़, मंज़ूर नक्शा और संपत्ति पर कोई पुराना लोन न हो। लोन देने से पहले हमारे वकील और मूल्यांकनकर्ता भी काग़ज़ जाँचते हैं।",
        "राज्याच्या वेबसाइटवर प्रकल्पाचा RERA क्रमांक, स्पष्ट मालकी हक्क, मंजूर आराखडा आणि मालमत्तेवर जुने कर्ज नसणे. कर्ज देण्यापूर्वी आमचे वकील आणि मूल्यांकनकर्तेही कागद तपासतात.",
      ]),
    ],
  },
  mgr: {
    name: ["Mrs Rao", "श्रीमती राव", "श्रीमती राव"],
    work: ["Branch manager", "शाखा प्रबंधक", "शाखा व्यवस्थापक"],
    icon: "home",
    hello: ["Good to see you. How can the branch do better for you?", "आपसे मिलकर अच्छा लगा। शाखा आपके लिए और क्या बेहतर करे?", "तुम्हाला भेटून आनंद झाला. शाखेने तुमच्यासाठी आणखी काय चांगले करावे?"],
    answers: [
      q(/complain|unhappy|शिकायत|नाराज़|तक्रार/i, ["My complaint was not solved.", "मेरी शिकायत हल नहीं हुई।", "माझी तक्रार सुटली नाही."], [
        "Give me the complaint number. I look at it today and you get my answer in writing. If you are still not satisfied after 30 days, the RBI Ombudsman at cms.rbi.org.in decides, free of charge.",
        "शिकायत संख्या दीजिए। आज ही देखकर लिखित उत्तर दिया जाएगा। 30 दिन बाद भी संतुष्ट न हों तो cms.rbi.org.in पर RBI लोकपाल बिना शुल्क फ़ैसला करता है।",
        "तक्रार क्रमांक द्या. आजच पाहून लेखी उत्तर दिले जाईल. 30 दिवसांनंतरही समाधान झाले नाही तर cms.rbi.org.in वर RBI लोकपाल शुल्काशिवाय निर्णय देतो.",
      ]),
      q(/locker|लॉकर/i, ["How do I get a locker?", "लॉकर कैसे मिलेगा?", "लॉकर कसा मिळेल?"], [
        "Apply here. If none is free, you get a number on the waiting list. You pay a yearly rent by size and sign an agreement. If the bank is at fault for a loss, it pays up to 100 times the yearly rent.",
        "यहाँ आवेदन करें। कोई खाली न हो तो प्रतीक्षा सूची में नंबर मिलता है। आकार के अनुसार सालाना किराया और एक समझौता होता है। नुकसान बैंक की गलती से हो तो सालाना किराए के 100 गुना तक मिलता है।",
        "इथे अर्ज करा. रिकामा नसेल तर प्रतीक्षा यादीत क्रमांक मिळतो. आकारानुसार वार्षिक भाडे आणि एक करार असतो. नुकसान बँकेच्या चुकीने झाल्यास वार्षिक भाड्याच्या 100 पटीपर्यंत मिळते.",
      ]),
      q(/job|work|career|नौकरी|काम|नोकरी/i, ["How can I work at a bank?", "बैंक में नौकरी कैसे मिले?", "बँकेत नोकरी कशी मिळेल?"], [
        "Through the yearly written exams, for clerks and for probationary officers. All notices are on the bank's own careers page. Nobody can sell you a job, so never pay for one.",
        "हर साल होने वाली लिखित परीक्षा से, क्लर्क और प्रोबेशनरी अधिकारी दोनों के लिए। सभी सूचनाएँ बैंक के अपने करियर पेज पर आती हैं। नौकरी कोई बेच नहीं सकता, इसलिए पैसे कभी न दें।",
        "दरवर्षी होणाऱ्या लेखी परीक्षांतून, लिपिक आणि प्रोबेशनरी अधिकारी दोन्हीसाठी. सर्व सूचना बँकेच्या स्वतःच्या करिअर पानावर येतात. नोकरी कोणी विकू शकत नाही, म्हणून पैसे कधीही देऊ नका.",
      ]),
    ],
  },
  credit: {
    work: ["Loan processing", "लोन प्रोसेसिंग", "कर्ज प्रक्रिया"],
    icon: "percent",
    hello: ["Hello. We check the loan files that come from the desks downstairs.", "नमस्ते। यहाँ नीचे के डेस्क से आई लोन की फ़ाइलें जाँची जाती हैं।", "नमस्कार. इथे खालच्या डेस्कवरून आलेल्या कर्जाच्या फाइल्स तपासल्या जातात."],
    desk: "loan",
    answers: [
      q(/long|time|days|समय|दिन|वेळ|दिवस/i, ["How long does a loan take?", "लोन में कितना समय लगता है?", "कर्जाला किती वेळ लागतो?"], [
        "A personal loan for a salaried customer can be ready in a day or two. A home loan often takes one to three weeks, because a lawyer and a valuer check the property. A missing paper is the most common delay.",
        "वेतनभोगी ग्राहक का व्यक्तिगत लोन एक-दो दिन में हो सकता है। गृह लोन में अक्सर एक से तीन हफ़्ते लगते हैं, क्योंकि वकील और मूल्यांकनकर्ता संपत्ति जाँचते हैं। देरी ज़्यादातर अधूरे काग़ज़ से होती है।",
        "पगारदार ग्राहकाचे वैयक्तिक कर्ज एक-दोन दिवसांत होऊ शकते. गृहकर्जाला बहुधा एक ते तीन आठवडे लागतात, कारण वकील आणि मूल्यांकनकर्ते मालमत्ता तपासतात. उशीर बहुतेक वेळा अपूर्ण कागदांमुळे होतो.",
      ]),
      q(/reject|refus|why|मना|अस्वीकार|नाकार/i, ["Why is a loan refused?", "लोन क्यों मना होता है?", "कर्ज का नाकारले जाते?"], [
        "Mostly a low credit score, too many EMIs already, or income that the papers do not show. You can ask for the reason. Repair that first: many applications in a short time lower your score further.",
        "ज़्यादातर कम क्रेडिट स्कोर, पहले से ज़्यादा EMI, या काग़ज़ों में आय न दिखने से। आप कारण पूछ सकते हैं। पहले उसे ठीक करें, कम समय में कई आवेदन करने से स्कोर और घटता है।",
        "बहुतेक वेळा कमी क्रेडिट स्कोर, आधीच जास्त EMI, किंवा कागदांत उत्पन्न न दिसणे. तुम्ही कारण विचारू शकता. आधी ते सुधारा, थोड्या वेळात अनेक अर्ज केल्यास स्कोर आणखी कमी होतो.",
      ]),
      q(/business|msme|mudra|व्यवसाय|मुद्रा/i, ["Is there a loan for a small business?", "छोटे व्यवसाय के लिए लोन है?", "लहान व्यवसायासाठी कर्ज आहे का?"], [
        "Yes. MUDRA loans go up to ₹20 lakh without security for small shops and workshops. Bring your bank statements, registration and a simple plan of what you earn and spend.",
        "हाँ। छोटी दुकानों और कारख़ानों के लिए मुद्रा लोन बिना गिरवी ₹20 लाख तक मिलता है। बैंक स्टेटमेंट, पंजीकरण और आय-खर्च की साधारण योजना लाएँ।",
        "हो. लहान दुकाने आणि कारखान्यांसाठी मुद्रा कर्ज तारणाशिवाय ₹20 लाखांपर्यंत मिळते. बँक स्टेटमेंट, नोंदणी आणि उत्पन्न-खर्चाची साधी योजना आणा.",
      ]),
    ],
  },
  cash: {
    work: ["Cash office", "कैश ऑफ़िस", "रोख कार्यालय"],
    icon: "lock",
    hello: ["Hello. Visitors do not usually come in here. We count the cash and fill the ATMs.", "नमस्ते। यहाँ आम तौर पर ग्राहक नहीं आते। यहाँ नकद गिना जाता है और ATM भरे जाते हैं।", "नमस्कार. इथे साधारणपणे ग्राहक येत नाहीत. इथे रोख मोजली जाते आणि ATM भरले जातात."],
    answers: [
      q(/how|count|fake|गिन|मोज/i, ["How do you count so much money?", "इतने पैसे कैसे गिनते हैं?", "इतके पैसे कसे मोजता?"], [
        "Machines count and test every note, and two people check each bundle. At the end of the day the cash must agree with the computer to the last rupee.",
        "मशीन हर नोट गिनती और जाँचती है, और हर गड्डी दो लोग देखते हैं। दिन के अंत में नकद और कंप्यूटर का हिसाब एक-एक रुपये तक मिलना चाहिए।",
        "मशीन प्रत्येक नोट मोजते आणि तपासते, आणि प्रत्येक बंडल दोन जण पाहतात. दिवसाच्या शेवटी रोख आणि संगणकाचा हिशेब एका रुपयापर्यंत जुळला पाहिजे.",
      ]),
      q(/open|vault|key|तिजोरी|चाबी|किल्ली/i, ["Who can open the vault?", "तिजोरी कौन खोल सकता है?", "तिजोरी कोण उघडू शकते?"], [
        "Never one person alone. Two officers hold different keys, and both must be there. Cameras record it.",
        "अकेला कोई नहीं। दो अधिकारियों के पास अलग-अलग चाबियाँ होती हैं और दोनों का होना ज़रूरी है। कैमरे सब रिकॉर्ड करते हैं।",
        "एकटा कोणीही नाही. दोन अधिकाऱ्यांकडे वेगवेगळ्या किल्ल्या असतात आणि दोघेही हजर लागतात. कॅमेरे सर्व नोंदवतात.",
      ]),
    ],
  },
  ops: {
    work: ["Branch operations", "शाखा संचालन", "शाखा कामकाज"],
    icon: "cpu",
    hello: ["Hello. We do the work behind the counters: records, cheques and reports.", "नमस्ते। यहाँ काउंटर के पीछे का काम होता है: रिकॉर्ड, चेक और रिपोर्ट।", "नमस्कार. इथे काउंटरमागचे काम होते: नोंदी, चेक आणि अहवाल."],
    answers: [
      q(/privacy|data|see|जानकारी|गोपनीय|माहिती|खासगी/i, ["Who can see my account?", "मेरा खाता कौन देख सकता है?", "माझे खाते कोण पाहू शकते?"], [
        "Only staff who need it for your request, and every look is recorded. We never share it with callers. If someone on the phone already knows your balance, that still does not make them the bank.",
        "केवल वे कर्मचारी जिन्हें आपके काम के लिए ज़रूरत हो, और हर बार का रिकॉर्ड रहता है। फ़ोन करने वालों को जानकारी नहीं दी जाती। फ़ोन पर कोई आपका बैलेंस जानता हो, तब भी वह बैंक नहीं हो जाता।",
        "फक्त तुमच्या कामासाठी गरज असलेले कर्मचारी, आणि प्रत्येक वेळेची नोंद राहते. फोन करणाऱ्यांना माहिती दिली जात नाही. फोनवर कोणाला तुमची शिल्लक माहीत असली, तरी तो बँक ठरत नाही.",
      ]),
      q(/cheque|stop|चेक|रोक|थांबव/i, ["Can you stop a cheque I wrote?", "क्या मेरा दिया चेक रोक सकते हैं?", "मी दिलेला चेक थांबवता येतो का?"], [
        "Yes, if it has not been paid yet. Give the cheque number in YONO, in net banking or at counter 4. There is a small fee.",
        "हाँ, अगर अभी भुगतान न हुआ हो। YONO, नेट बैंकिंग या काउंटर 4 पर चेक नंबर दें। थोड़ा शुल्क लगता है।",
        "हो, अजून पैसे दिले गेले नसतील तर. YONO, नेट बँकिंग किंवा काउंटर 4 वर चेक क्रमांक द्या. थोडे शुल्क लागते.",
      ]),
    ],
  },
  premium: {
    name: ["Ritu", "ऋतु", "ऋतू"],
    work: ["Relationship manager, premium lounge", "रिलेशनशिप मैनेजर, प्रीमियम लाउंज", "रिलेशनशिप मॅनेजर, प्रीमियम लाउंज"],
    icon: "seat",
    hello: ["Welcome to the lounge. Take a coffee, choose a sofa and enjoy the sea. What are you saving for?", "लाउंज में स्वागत है। कॉफ़ी लीजिए, आराम से बैठिए और समुद्र देखिए। आप किस चीज़ के लिए बचत कर रहे हैं?", "लाउंजमध्ये स्वागत आहे. कॉफी घ्या, आरामात बसा आणि समुद्र पाहा. तुम्ही कशासाठी बचत करत आहात?"],
    desk: "plan",
    answers: [
      q(/emergency|sudden|job|आपात|अचानक|आणीबाणी/i, ["How much should I keep for an emergency?", "मुसीबत के लिए कितना पैसा रखें?", "अडचणीसाठी किती पैसे ठेवावे?"], [
        "Keep what your home needs for three to six months where you can reach it in a day, such as a savings account or a short fixed deposit. Only then put money away for longer.",
        "घर के तीन से छह महीने के खर्च जितना पैसा ऐसी जगह रखें जहाँ से एक दिन में मिल जाए, जैसे बचत खाता या छोटी अवधि की FD। उसके बाद ही लंबी अवधि के लिए पैसा लगाएँ।",
        "घराच्या तीन ते सहा महिन्यांच्या खर्चाइतके पैसे एका दिवसात मिळतील अशा ठिकाणी ठेवा, जसे बचत खाते किंवा कमी मुदतीची FD. त्यानंतरच जास्त मुदतीसाठी पैसे ठेवा.",
      ]),
      q(/safe|insur|dicgc|fail|सुरक्षित|बीमा|विमा|बुड/i, ["Is my money in a bank safe?", "क्या बैंक में मेरा पैसा सुरक्षित है?", "बँकेत माझे पैसे सुरक्षित आहेत का?"], [
        "Deposits in every bank here are insured up to ₹5 lakh for each person in each bank, with the interest counted in. Mutual funds and shares are not insured, even when you buy them through a bank.",
        "हर बैंक में हर व्यक्ति की जमा राशि, ब्याज मिलाकर, ₹5 लाख तक बीमित है। म्यूचुअल फ़ंड और शेयर का बीमा नहीं होता, चाहे वे बैंक से ही ख़रीदे हों।",
        "प्रत्येक बँकेत प्रत्येक व्यक्तीची ठेव, व्याजासह, ₹5 लाखांपर्यंत विमा संरक्षित आहे. म्युच्युअल फंड आणि शेअरना विमा नसतो, ते बँकेतून घेतले तरीही.",
      ]),
      q(/who|join|lounge|premium|wealth|कौन|लाउंज|कोण/i, ["Who may use this lounge?", "यह लाउंज किसके लिए है?", "हे लाउंज कोणासाठी आहे?"], [
        "In this practice branch, everybody. In a real branch a lounge like this is usually for customers who keep larger savings, and the branch tells you what is needed. The advice about saving is the same for all.",
        "इस अभ्यास शाखा में सबके लिए। असली शाखा में ऐसा लाउंज आम तौर पर बड़ी बचत रखने वाले ग्राहकों के लिए होता है और शर्तें शाखा बताती है। बचत की सलाह सबके लिए एक जैसी है।",
        "या सराव शाखेत सर्वांसाठी. खऱ्या शाखेत असे लाउंज साधारणपणे मोठी बचत ठेवणाऱ्या ग्राहकांसाठी असते आणि अटी शाखा सांगते. बचतीचा सल्ला सर्वांसाठी सारखाच आहे.",
      ]),
    ],
  },
  forex: {
    name: ["Imran", "इमरान", "इमरान"],
    work: ["Foreign exchange", "विदेशी मुद्रा", "परकीय चलन"],
    icon: "globe",
    hello: ["Good day. Are you travelling, or sending money abroad?", "नमस्ते। आप यात्रा पर जा रहे हैं या विदेश पैसे भेजने हैं?", "नमस्कार. तुम्ही प्रवासाला जात आहात की परदेशात पैसे पाठवायचे आहेत?"],
    desk: "forex",
    answers: [
      q(/card|cash|carry|travel|नकद|यात्रा|रोख|प्रवास/i, ["Card or cash for a trip abroad?", "विदेश यात्रा में कार्ड लें या नकद?", "परदेश प्रवासात कार्ड घ्यावे की रोख?"], [
        "A prepaid travel card for most of it, because the rate is fixed when you load it and you can block it if it is lost. Take a little cash for the taxi and tips. You may carry up to 3,000 US dollars in notes for one trip.",
        "ज़्यादातर पैसा प्रीपेड ट्रैवल कार्ड में रखें, क्योंकि दर कार्ड में पैसे डालते समय तय हो जाती है और खोने पर कार्ड ब्लॉक हो सकता है। टैक्सी जैसे खर्च के लिए थोड़ा नकद रखें। एक यात्रा में 3,000 अमेरिकी डॉलर तक के नोट ले जा सकते हैं।",
        "बहुतेक पैसे प्रीपेड ट्रॅव्हल कार्डमध्ये ठेवा, कारण पैसे भरताना दर ठरतो आणि कार्ड हरवल्यास ब्लॉक करता येते. टॅक्सीसारख्या खर्चासाठी थोडी रोख ठेवा. एका प्रवासात 3,000 अमेरिकी डॉलरपर्यंतच्या नोटा नेता येतात.",
      ]),
      q(/limit|much|send|250|कितना|सीमा|भेज|किती|मर्यादा|पाठव/i, ["How much may I send abroad?", "विदेश कितना पैसा भेज सकते हैं?", "परदेशात किती पैसे पाठवता येतात?"], [
        "A resident may send up to 250,000 US dollars in a financial year for things like study, travel, treatment or family. We need your PAN and the reason for the payment. Some tax may be collected on large amounts, and you can claim it in your tax return.",
        "भारत में रहने वाला व्यक्ति पढ़ाई, यात्रा, इलाज या परिवार के लिए एक वित्त वर्ष में 2,50,000 अमेरिकी डॉलर तक भेज सकता है। PAN और भुगतान का कारण बताना होता है। बड़ी राशि पर कुछ टैक्स कट सकता है, जिसका हिसाब आयकर रिटर्न में मिल जाता है।",
        "भारतात राहणारी व्यक्ती शिक्षण, प्रवास, उपचार किंवा कुटुंबासाठी एका आर्थिक वर्षात 2,50,000 अमेरिकी डॉलरपर्यंत पाठवू शकते. PAN आणि पैसे पाठवण्याचे कारण द्यावे लागते. मोठ्या रकमेवर काही कर घेतला जाऊ शकतो, जो आयकर विवरणपत्रात दाखवता येतो.",
      ]),
      q(/rate|why|differ|charge|दर|फ़र्क|फरक|शुल्क/i, ["Why is your rate not the one on the news?", "समाचार वाली दर और आपकी दर अलग क्यों है?", "बातम्यांतला दर आणि तुमचा दर वेगळा का?"], [
        "The news shows the price between banks. A customer pays a little more when buying currency and gets a little less when selling it. That difference is our cost, so ask for both the rate and the fee before you agree.",
        "समाचार में बैंकों के बीच का भाव दिखता है। ग्राहक मुद्रा ख़रीदते समय थोड़ा ज़्यादा देता है और बेचते समय थोड़ा कम पाता है। वही अंतर बैंक का खर्च है, इसलिए हाँ कहने से पहले दर और शुल्क दोनों पूछें।",
        "बातम्यांत बँकांमधला भाव दिसतो. ग्राहक चलन घेताना थोडे जास्त देतो आणि विकताना थोडे कमी मिळवतो. तोच फरक बँकेचा खर्च असतो, म्हणून होकार देण्यापूर्वी दर आणि शुल्क दोन्ही विचारा.",
      ]),
    ],
  },
  trainer: {
    name: ["Sanjay", "संजय", "संजय"],
    work: ["Safe banking class", "सुरक्षित बैंकिंग की कक्षा", "सुरक्षित बँकिंगचा वर्ग"],
    icon: "practice",
    hello: ["Come in, the class is open to everyone. Today we talk about tricks on the phone.", "आइए, यह कक्षा सबके लिए खुली है। आज हम फ़ोन पर होने वाली ठगी की बात कर रहे हैं।", "या, हा वर्ग सर्वांसाठी खुला आहे. आज आपण फोनवरच्या फसवणुकीबद्दल बोलत आहोत."],
    desk: "call",
    answers: [
      q(/arrest|police|cbi|court|video|गिरफ़्तार|पुलिस|अटक|पोलीस/i, ["A caller says I am under digital arrest.", "कॉल करने वाला कहता है कि मैं डिजिटल अरेस्ट में हूँ।", "फोन करणारा म्हणतो मी डिजिटल अरेस्टमध्ये आहे."], [
        "There is no such thing. No police officer or judge arrests anyone over a video call or asks for money to close a case. Hang up, tell someone in your family, and call 1930.",
        "ऐसा कुछ होता ही नहीं। कोई पुलिस अधिकारी या जज वीडियो कॉल पर गिरफ़्तार नहीं करता और केस बंद करने के लिए पैसे नहीं माँगता। कॉल काटें, घर में किसी को बताएँ और 1930 पर कॉल करें।",
        "असे काहीच नसते. कोणताही पोलीस अधिकारी किंवा न्यायाधीश व्हिडिओ कॉलवर अटक करत नाही आणि केस बंद करण्यासाठी पैसे मागत नाही. फोन बंद करा, घरात कोणाला तरी सांगा आणि 1930 वर फोन करा.",
      ]),
      q(/already|paid|lost|cheat|1930|hour|ठग|गए|फसव|गेले/i, ["I have already sent the money. What now?", "मैं पैसे भेज चुका हूँ। अब क्या करूँ?", "मी पैसे पाठवले आहेत. आता काय करू?"], [
        "Be quick. Call 1930 in the first hour, then your bank on 1800 1234, and write the complaint on cybercrime.gov.in. The sooner you report, the better the chance to stop the money on its way.",
        "जल्दी करें। पहले घंटे में 1930 पर कॉल करें, फिर 1800 1234 पर बैंक को, और cybercrime.gov.in पर शिकायत लिखें। जितनी जल्दी बताएँगे, पैसा रास्ते में रुकने की उम्मीद उतनी ज़्यादा है।",
        "लवकर करा. पहिल्या तासात 1930 वर फोन करा, मग 1800 1234 वर बँकेला, आणि cybercrime.gov.in वर तक्रार नोंदवा. जितक्या लवकर कळवाल, तितकी पैसे वाटेत थांबण्याची शक्यता जास्त.",
      ]),
      q(/pin|password|strong|remember|पासवर्ड|पिन|लक्षात/i, ["How do I choose a good PIN?", "अच्छा PIN कैसे चुनें?", "चांगला PIN कसा निवडावा?"], [
        "Not your birthday, not 1234 and not the end of your phone number. Use a different one for the card and for UPI. Do not write it on the card or save it in the phone under the name of the bank.",
        "जन्मदिन, 1234 या फ़ोन नंबर के आख़िरी अंक न रखें। कार्ड और UPI के लिए अलग-अलग PIN रखें। उसे कार्ड पर न लिखें और फ़ोन में बैंक के नाम से सेव न करें।",
        "वाढदिवस, 1234 किंवा फोन नंबरचे शेवटचे अंक ठेवू नका. कार्ड आणि UPI साठी वेगळे PIN ठेवा. तो कार्डवर लिहू नका आणि फोनमध्ये बँकेच्या नावाने सेव्ह करू नका.",
      ]),
    ],
  },
};

/** The officer's own answer to a typed question, or null when it is not their work. */
export const answerOf = (job: Job, text: string): Answer | null => STAFF[job].answers.find((a) => a.key.test(text)) ?? null;

/** Who sits at a place in the branch. */
export const jobAt = (hotspotId: string): Job | undefined => (hotspotId in STAFF ? (hotspotId as Job) : ({ staff_cash: "cash", ff_staff: "ops", conf: "trainer" } as Record<string, Job>)[hotspotId]);

/** Whose work a question is about. The first match wins, so narrow subjects come first. */
const SUBJECTS: readonly [RegExp, Job][] = [
  [/forex|foreign (exchange|currency)|exchange rate|dollar|travel card|विदेशी मुद्रा|डॉलर|परकीय चलन/i, "forex"],
  [/scam|fraud|digital arrest|fake call|ठगी|धोखा|फसवणूक/i, "trainer"],
  [/saving goal|financial plan|emergency fund|बचत की योजना|बचतीची योजना/i, "premium"],
  [/\bnri\b|\bnre\b|\bnro\b|abroad|remittance|विदेश|परदेश|एनआरआई/i, "rm2"],
  [/locker|लॉकर|complain|शिकायत|तक्रार/i, "mgr"],
  [/home loan|mortgage|house loan|गृह ?(लोन|ऋण|कर्ज)|घर का लोन/i, "rm3"],
  [/\bloans?\b|\bemi\b|लोन|कर्ज|ऋण/i, "loan"],
  [/insur|\bsip\b|mutual|invest|बीमा|विमा|निवेश|गुंतवणूक/i, "insur"],
  [/\byono\b|\bupi\b|\bapp\b|net ?banking|योनो|यूपीआई/i, "yono"],
  [/(open|new).{0,20}account|खाता (खोल|खुल)|खाते (उघड)/i, "acc_open"],
  [/(lost|stolen|block|new).{0,16}card|card.{0,16}(lost|stolen|block)|nominee|कार्ड (खो|गुम|हरव)|नामिनी|वारस/i, "cservice"],
  [/\bkyc\b|केवाईसी/i, "teller4"],
  [/\bneft\b|\brtgs\b|transfer|draft|ट्रांसफ़?र|ड्राफ्ट/i, "teller3"],
  [/deposit|pay in|जमा|भरा?यचे|भरणे/i, "teller2"],
  [/withdraw|take (out )?(cash|money)|निकाल|काढ/i, "teller1"],
];
export const whoKnows = (text: string, notThis: Job): Job | null => {
  const job = SUBJECTS.find(([k]) => k.test(text))?.[1] ?? null;
  return job === notThis ? null : job;
};
