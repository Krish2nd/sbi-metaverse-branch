import { emi, practice, rupees } from "./account";
import { detectLang, say, type Lang, type Line } from "./lang";

/** Practice activities that an answer or a place in the branch can open. */
export type Desk = "hub" | "teller" | "loan" | "account" | "atm" | "cdm" | "kiosk" | "withdraw" | "call" | "card" | "whatsapp" | "plan" | "forex";

export interface Reply {
  text: string;
  lang: Lang;
  hotspotId?: string;
  desk?: Desk;
  /** Checked wording or a sum that no AI answer may replace. */
  fixed?: boolean;
}

interface Intent {
  test: RegExp;
  say: Line;
  hotspotId?: string;
  desk?: Desk;
  /** Also used for English. Without it, the guide's own English answer is kept. */
  english?: boolean;
  fixed?: boolean;
}

/**
 * What visitors ask, matched in English, Hindi, Marathi and Hindi or Marathi typed in
 * Latin letters. The order matters: urgent and specific questions come first.
 */
export const INTENTS: Intent[] = [
  {
    test: /(\b(otp|pin)\b|ओटीपी|पिन).*(\bcalls?\b|caller|asked|asking|someone|shared|kisi|maang|mang|magit|कॉल|फ़ोन|फोन|किसी|माँग|मांग|मागि|मागत|मागतो|कोणी|कुणी)|(\bcalls?\b|caller|someone|kisi|koni|कॉल|फ़ोन|फोन|किसी|कोणी|कुणी).*(\b(otp|pin)\b|ओटीपी|पिन)|fraud|scam|cheat|phish|cyber|unauthori[sz]ed|thagi|dhokha|धोखा|धोखाधड़ी|ठगी|फ्रॉड|फसवणूक|फसवले|फसवलं/i,
    say: [
      "Report it straight away. Call the SBI contact centre on 1800 1234 or 1800 2100 so the account can be secured, then call the national cybercrime helpline on 1930 or report it at cybercrime.gov.in. Bank staff never ask for your PIN, OTP or password.",
      "तुरंत शिकायत करें। पहले SBI संपर्क केंद्र 1800 1234 या 1800 2100 पर कॉल करें ताकि खाता सुरक्षित हो सके। फिर राष्ट्रीय साइबर अपराध हेल्पलाइन 1930 पर कॉल करें या cybercrime.gov.in पर शिकायत दर्ज करें। बैंक कर्मचारी कभी PIN, OTP या पासवर्ड नहीं पूछते।",
      "लगेच तक्रार करा. आधी SBI संपर्क केंद्राला 1800 1234 किंवा 1800 2100 वर फोन करा, म्हणजे खाते सुरक्षित करता येईल. नंतर राष्ट्रीय सायबर गुन्हे हेल्पलाइन 1930 वर फोन करा किंवा cybercrime.gov.in वर तक्रार नोंदवा. बँक कर्मचारी कधीही PIN, OTP किंवा पासवर्ड विचारत नाहीत.",
    ],
    hotspotId: "cservice",
    desk: "call",
    english: true,
    fixed: true,
  },
  {
    test: /((lost|lose|stolen|block|missing|gum|kho|chori|haravl).*(card|kard))|((card|kard).*(lost|stolen|block|missing|gum|kho|chori|haravl))|(कार्ड.*(खो|गुम|चोरी|ब्लॉक|हरव|बंद))|((खो|गुम|चोरी|ब्लॉक|हरव).*कार्ड)/i,
    say: [
      "Block the card first. Call the SBI contact centre on 1800 1234 or 1800 2100, open round the clock, or block it in YONO or net banking. Then ask for a replacement card at the Customer Service desk.",
      "सबसे पहले कार्ड ब्लॉक करें। SBI संपर्क केंद्र 1800 1234 या 1800 2100 पर कॉल करें, यह चौबीसों घंटे खुला है। YONO या नेट बैंकिंग से भी कार्ड ब्लॉक कर सकते हैं। फिर ग्राहक सेवा डेस्क पर नया कार्ड माँगें।",
      "आधी कार्ड ब्लॉक करा. SBI संपर्क केंद्राला 1800 1234 किंवा 1800 2100 वर फोन करा, ते चोवीस तास सुरू असते. YONO किंवा नेट बँकिंगमधूनही कार्ड ब्लॉक करता येते. नंतर ग्राहक सेवा डेस्कवर नवीन कार्ड मागा.",
    ],
    hotspotId: "cservice",
    desk: "card",
    english: true,
    fixed: true,
  },
  {
    test: /^(?!.*(loan|emi\b|insur|लोन|कर्ज|बीमा|विमा)).*(\b(drive|driving|cars?|gaa?di)\b|कार चला|गाड़ी|गाडी)/i,
    say: [
      "You can drive any car in the parking area on the left of the building. Walk up to a car and press the drive button, or the E key. Keep to the left side of the road and stop at the red light.",
      "इमारत के बाईं ओर पार्किंग में खड़ी कोई भी गाड़ी आप चला सकते हैं। गाड़ी के पास जाकर ड्राइव बटन या E दबाएँ। सड़क पर बाईं ओर चलें और लाल बत्ती पर रुकें।",
      "इमारतीच्या डाव्या बाजूला पार्किंगमधली कोणतीही गाडी तुम्ही चालवू शकता. गाडीजवळ जाऊन ड्राइव्ह बटण किंवा E दाबा. रस्त्यावर डाव्या बाजूने चला आणि लाल दिव्याला थांबा.",
    ],
    hotspotId: "parking",
    english: true,
    fixed: true,
  },
  {
    test: /coffee|premium|sofa|sea view|कॉफ़ी|कॉफी|समुद्र|लाउंज/i,
    say: [
      "The premium lounge is upstairs, close to the lifts. Take a coffee, sit by the window and look at the sea. Ritu there helps you plan your savings.",
      "प्रीमियम लाउंज ऊपर, लिफ़्ट के पास है। कॉफ़ी लीजिए, खिड़की के पास बैठिए और समुद्र देखिए। वहाँ ऋतु बचत की योजना बनाने में मदद करती हैं।",
      "प्रीमियम लाउंज वरच्या मजल्यावर, लिफ्टजवळ आहे. कॉफी घ्या, खिडकीजवळ बसा आणि समुद्र पाहा. तिथे ऋतू बचतीची योजना करायला मदत करते.",
    ],
    hotspotId: "premium",
    english: true,
    fixed: true,
  },
  {
    test: /forex|foreign (exchange|currency)|exchange rate|travel card|dollar|विदेशी मुद्रा|डॉलर|परकीय चलन/i,
    say: [
      "Imran at the foreign exchange desk upstairs explains travel cards and sending money abroad. You can also try the currency calculator there.",
      "ऊपर विदेशी मुद्रा डेस्क पर इमरान ट्रैवल कार्ड और विदेश पैसे भेजने के बारे में बताते हैं। वहाँ मुद्रा कैलकुलेटर भी आज़मा सकते हैं।",
      "वरच्या मजल्यावर परकीय चलन डेस्कवर इमरान ट्रॅव्हल कार्ड आणि परदेशात पैसे पाठवण्याबद्दल सांगतो. तिथे चलन कॅल्क्युलेटरही वापरून पाहता येतो.",
    ],
    hotspotId: "forex",
    desk: "forex",
    english: true,
    fixed: true,
  },
  {
    test: /whats\s?-?app|वॉट्स|व्हाट्स|व्हॉट्स|वाट्सऐप|missed call|मिस्ड? कॉल|(real|actual|asli|khari?)\b.*(balance|account)|(असली|खरी|खरे).*(बैलेंस|बैलन्स|शेष|शिल्लक|खात)/i,
    say: [
      "SBI answers on WhatsApp at +91 90226 90226. Say Hi from your registered mobile number to see your real balance and mini statement there. Practise the chat here first with pretend money. I never see your real account.",
      "SBI व्हाट्सऐप पर +91 90226 90226 से जवाब देता है। अपने पंजीकृत मोबाइल नंबर से Hi भेजें और वहीं असली बैलेंस और मिनी स्टेटमेंट देखें। पहले यहाँ नकली पैसों से चैट का अभ्यास करें। आपका असली खाता मुझे कभी नहीं दिखता।",
      "SBI व्हॉट्सॲपवर +91 90226 90226 वरून उत्तर देते. तुमच्या नोंदणीकृत मोबाइल क्रमांकावरून Hi पाठवा आणि तिथेच खरी शिल्लक व मिनी स्टेटमेंट पाहा. आधी इथे खोट्या पैशांनी चॅटचा सराव करा. तुमचे खरे खाते मला कधीही दिसत नाही.",
    ],
    hotspotId: "yono",
    desk: "whatsapp",
    english: true,
    fixed: true,
  },
  {
    test: /mission|learn|practi[cs]e|quiz|certificate|seekh|sikh|shik|सीख|अभ्यास|शिक|सराव|प्रमाणपत्र/i,
    say: [
      "Learn by doing. Withdraw ₹500 at the ATM, spot a fake bank call and block a lost card. Everything uses a practice account, so no real money moves. Finish all three to get your practice certificate.",
      "करके सीखिए। ATM से ₹500 निकालिए, नकली बैंक कॉल पहचानिए और खोया हुआ कार्ड ब्लॉक कीजिए। यह सब अभ्यास खाते से होता है, असली पैसा नहीं लगता। तीनों पूरे करने पर अभ्यास प्रमाणपत्र मिलेगा।",
      "करून शिका. ATM मधून ₹500 काढा, बनावट बँक कॉल ओळखा आणि हरवलेले कार्ड ब्लॉक करा. हे सर्व सराव खात्यावर होते, खरे पैसे लागत नाहीत. तिन्ही पूर्ण केल्यावर सराव प्रमाणपत्र मिळेल.",
    ],
    desk: "hub",
    english: true,
    fixed: true,
  },
  {
    test: /(my|practice).*balance|balance.*(my|check|kitna|kiti)|बैलेंस|बैलंस|शेष|शिल्लक|kitna paisa|कितना पैसा|किती पैसे/i,
    say: ["", "", ""], // filled in below from the practice account
    hotspotId: "atm1",
    desk: "whatsapp",
    english: true,
    fixed: true,
  },
  {
    test: /kyc|aadhaar|aadhar|address|केवाईसी|केवायसी|आधार|पता बदल|पत्ता|mobile number|मोबाइल नंबर|मोबाईल नंबर/i,
    say: [
      "To update your KYC, bring your PAN and one identity document with your current address, such as Aadhaar, passport, voter ID or driving licence. The Customer Service desk checks them and updates your record.",
      "KYC अपडेट करने के लिए PAN और वर्तमान पते वाला एक पहचान पत्र लाएँ, जैसे आधार, पासपोर्ट, वोटर ID या ड्राइविंग लाइसेंस। ग्राहक सेवा डेस्क इन्हें जाँचकर आपका रिकॉर्ड अपडेट करता है।",
      "KYC अपडेट करण्यासाठी PAN आणि सध्याचा पत्ता असलेले एक ओळखपत्र आणा, जसे आधार, पासपोर्ट, मतदार ओळखपत्र किंवा ड्रायव्हिंग लायसन्स. ग्राहक सेवा डेस्क ते तपासून तुमची नोंद अपडेट करते.",
    ],
    hotspotId: "cservice",
    english: true,
  },
  {
    test: /\bpin\b|\botp\b|पिन|ओटीपी/i,
    say: [
      "You can set a new debit card PIN at an ATM with an OTP sent to your registered mobile number. Keep both to yourself. Bank staff never ask for a PIN or OTP.",
      "ATM पर आपके पंजीकृत मोबाइल पर आए OTP से डेबिट कार्ड का नया PIN बना सकते हैं। PIN और OTP किसी को न बताएँ। बैंक कर्मचारी इन्हें कभी नहीं पूछते।",
      "नोंदणीकृत मोबाइलवर आलेल्या OTP ने ATM वर डेबिट कार्डचा नवीन PIN तयार करता येतो. PIN आणि OTP कोणालाही सांगू नका. बँक कर्मचारी ते कधीही विचारत नाहीत.",
    ],
    hotspotId: "atm1",
    english: true,
    fixed: true,
  },
  {
    test: /statement|passbook|transaction history|पासबुक|स्टेटमेंट|विवरण|लेनदेन|व्यवहार/i,
    say: [
      "Print a mini statement at an ATM, or use a Self-Service Kiosk on the east wall. For every entry in one place, update your passbook at the kiosk next to them. YONO and net banking also show your statement.",
      "ATM से मिनी स्टेटमेंट निकालें या पूर्वी दीवार पर लगे सेल्फ-सर्विस कियोस्क का उपयोग करें। पूरी एंट्री के लिए पास के पासबुक कियोस्क में पासबुक अपडेट करें। YONO और नेट बैंकिंग में भी स्टेटमेंट मिलता है।",
      "ATM वर मिनी स्टेटमेंट काढा किंवा पूर्वेकडील भिंतीवरील सेल्फ-सर्व्हिस कियोस्क वापरा. सर्व नोंदींसाठी शेजारच्या पासबुक कियोस्कवर पासबुक अपडेट करा. YONO आणि नेट बँकिंगमध्येही स्टेटमेंट मिळते.",
    ],
    hotspotId: "passbook",
    desk: "kiosk",
    english: true,
  },
  {
    test: /cheque|धनादेश|चेक(?!\s*कर)/i,
    say: [
      "",
      "चेक जमा करने के लिए 24×7 ATM लॉबी में चेक ड्रॉप बॉक्स है। चेक क्रॉस करें और पीछे अपना खाता नंबर और मोबाइल नंबर लिखें। नई चेकबुक के लिए सेल्फ-सर्विस कियोस्क या ग्राहक सेवा डेस्क पर जाएँ।",
      "चेक भरण्यासाठी 24×7 ATM लॉबीत चेक ड्रॉप बॉक्स आहे. चेक क्रॉस करा आणि मागे तुमचा खाते क्रमांक आणि मोबाइल क्रमांक लिहा. नवीन चेकबुकसाठी सेल्फ-सर्व्हिस कियोस्क किंवा ग्राहक सेवा डेस्कवर जा.",
    ],
    hotspotId: "cheque",
  },
  {
    test: /open.*account|new account|account.*open|khata|khaata|khate|खाता|खाते|अकाउंट/i,
    say: [
      "",
      "खाता खोलने के लिए भूतल पर खाता खोलने के डेस्क पर आएँ। PAN या फ़ॉर्म 60, आधार और एक फ़ोटो साथ रखें। यहाँ आप नमूना फ़ॉर्म भरकर अभ्यास भी कर सकते हैं।",
      "खाते उघडण्यासाठी तळमजल्यावरील खाते उघडण्याच्या डेस्कवर या. PAN किंवा फॉर्म 60, आधार आणि एक फोटो सोबत ठेवा. इथे नमुना फॉर्म भरून सरावही करता येतो.",
    ],
    hotspotId: "acc_open",
    desk: "account",
  },
  {
    test: /\bloan|\bemi\b|mortgage|karz|karj|लोन|ऋण|कर्ज|क़र्ज़|ईएमआई|ईएमआय|हप्ता|किस्त/i,
    say: [
      "",
      "लोन डेस्क पर गृह, व्यक्तिगत, गोल्ड, शिक्षा और व्यवसाय लोन की जानकारी मिलती है। PAN, आधार, आय का प्रमाण और बैंक स्टेटमेंट लाएँ। लोन कैलकुलेटर में राशि, दर और अवधि बदलकर EMI देखिए।",
      "कर्ज डेस्कवर गृह, वैयक्तिक, सोने तारण, शिक्षण आणि व्यवसाय कर्जाची माहिती मिळते. PAN, आधार, उत्पन्नाचा पुरावा आणि बँक स्टेटमेंट आणा. कर्ज कॅल्क्युलेटरमध्ये रक्कम, दर आणि मुदत बदलून EMI पाहा.",
    ],
    hotspotId: "loan",
    desk: "loan",
  },
  {
    test: /deposit|\bcdm\b|jama|जमा|भरा|भरणा/i,
    say: [
      "",
      "ATM लॉबी की कैश डिपॉज़िट मशीन (CDM) में कार्ड या खाता नंबर से नकद जमा करें। मशीन नोट गिनकर रसीद देती है। शाखा के समय में काउंटर पर भी जमा कर सकते हैं।",
      "ATM लॉबीतील कॅश डिपॉझिट मशीनमध्ये (CDM) कार्ड किंवा खाते क्रमांकाने रोख भरा. मशीन नोटा मोजून पावती देते. शाखेच्या वेळेत काउंटरवरही रक्कम भरता येते.",
    ],
    hotspotId: "cdm",
    desk: "cdm",
  },
  {
    test: /\batm\b|withdraw|cash|nikal|nikaal|kadha|एटीएम|निकाल|नकद|काढ|रोख/i,
    say: [
      "",
      "नकद निकालने के लिए भूतल के दक्षिण-पूर्व कोने में 24×7 ATM लॉबी में दो ATM हैं। अंदर से और सड़क से, दोनों ओर से जा सकते हैं। PIN डालते समय कीपैड ढकें। काउंटर से निकालने के लिए पहले टोकन लें।",
      "रोख काढण्यासाठी तळमजल्याच्या आग्नेय कोपऱ्यात 24×7 ATM लॉबीत दोन ATM आहेत. आतून आणि रस्त्यावरून, दोन्हीकडून जाता येते. PIN टाकताना कीपॅड झाका. काउंटरवरून काढण्यासाठी आधी टोकन घ्या.",
    ],
    hotspotId: "atm1",
    desk: "atm",
  },
  {
    test: /token|queue|\bline\b|टोकन|कतार|लाइन|रांग/i,
    say: [
      "",
      "मुख्य दरवाज़े के पास दाईं ओर टोकन मशीन है। टोकन लेकर बैठें और 'Now Serving' बोर्ड देखें। आपका नंबर आने पर घोषणा होगी।",
      "मुख्य दरवाजाजवळ उजवीकडे टोकन मशीन आहे. टोकन घेऊन बसा आणि 'Now Serving' बोर्ड पाहा. तुमचा क्रमांक आल्यावर घोषणा होईल.",
    ],
    hotspotId: "token",
    desk: "teller",
  },
  {
    test: /locker|vault|लॉकर|तिजोरी/i,
    say: [
      "",
      "लॉकर भूतल पर उत्तरी दीवार के पास स्ट्रॉन्ग रूम में हैं। इनका सालाना किराया होता है और इन्हें दो चाबियों से खोला जाता है। समय सामान्यतः कार्य दिवसों में सुबह 9 से शाम 5 बजे तक है।",
      "लॉकर तळमजल्यावर उत्तरेकडील भिंतीजवळ स्ट्राँग रूममध्ये आहेत. त्यांचे वार्षिक भाडे असते आणि ते दोन किल्ल्यांनी उघडतात. वेळ साधारणपणे कामाच्या दिवशी सकाळी 9 ते संध्याकाळी 5 आहे.",
    ],
    hotspotId: "vault",
  },
  {
    test: /yono|\bupi\b|net ?banking|योनो|यूपीआई|यूपीआय|नेट बैंकिंग|नेट बँकिंग/i,
    say: [
      "",
      "YONO डेस्क ऐप और UPI चालू करने में मदद करता है। याद रखें, UPI PIN केवल पैसे भेजने के लिए लगता है। पैसे पाने के लिए PIN कभी नहीं डालना पड़ता।",
      "YONO डेस्क ॲप आणि UPI सुरू करण्यास मदत करतो. लक्षात ठेवा, UPI PIN फक्त पैसे पाठवण्यासाठी लागतो. पैसे मिळवण्यासाठी PIN कधीही टाकावा लागत नाही.",
    ],
    hotspotId: "yono",
  },
  {
    test: /interest|\bfd\b|fixed deposit|ब्याज|एफडी|व्याज|byaj|vyaj/i,
    say: [
      "",
      "FD की ब्याज दर अवधि पर निर्भर करती है और बदलती रहती है। वरिष्ठ नागरिकों को आम तौर पर अतिरिक्त दर मिलती है। आज की दर SBI की वेबसाइट पर या खाता डेस्क पर देखें।",
      "FD चा व्याजदर मुदतीवर अवलंबून असतो आणि बदलत राहतो. ज्येष्ठ नागरिकांना साधारणपणे जास्त दर मिळतो. आजचा दर SBI च्या वेबसाइटवर किंवा खाते डेस्कवर पाहा.",
    ],
    hotspotId: "acc_open",
  },
  {
    test: /hours|timing|what time|close|open today|समय|कब खुल|कितने बजे|बंद होत|वेळ|किती वाज|samay|kab khul/i,
    say: [
      "",
      "शाखा सामान्यतः कार्य दिवसों में सुबह 10 से शाम 4 बजे तक खुली रहती है। दूसरे और चौथे शनिवार तथा रविवार को बंद रहती है। ATM और CDM चौबीसों घंटे चालू हैं।",
      "शाखा साधारणपणे कामाच्या दिवशी सकाळी 10 ते दुपारी 4 पर्यंत सुरू असते. दुसऱ्या व चौथ्या शनिवारी आणि रविवारी बंद असते. ATM आणि CDM चोवीस तास सुरू असतात.",
    ],
  },
  {
    test: /washroom|toilet|restroom|शौचालय|टॉयलेट|स्वच्छतागृह|वॉशरूम/i,
    say: [
      "",
      "भूतल पर शौचालय उत्तरी दीवार के पास, वॉल्ट के बाईं ओर हैं। व्हीलचेयर के लिए सुलभ शौचालय भी वहीं है।",
      "तळमजल्यावर स्वच्छतागृहे उत्तरेकडील भिंतीजवळ, व्हॉल्टच्या डावीकडे आहेत. व्हीलचेअरसाठी सुलभ स्वच्छतागृहही तिथेच आहे.",
    ],
    hotspotId: "wc_acc_gf",
  },
  {
    test: /\blift|elevator|first floor|upstairs|लिफ्ट|लिफ़्ट|पहली मंज़िल|पहली मंजिल|पहिला मजला|पहिल्या मजल/i,
    say: [
      "",
      "पश्चिम दिशा में दो लिफ़्ट हैं। बटन दबाएँ, अंदर जाएँ और G या 1 चुनें। पहली मंज़िल पर मैनेजर, लोन सलाहकार और कॉन्फ़्रेंस हॉल हैं।",
      "पश्चिम बाजूला दोन लिफ्ट आहेत. बटण दाबा, आत जा आणि G किंवा 1 निवडा. पहिल्या मजल्यावर व्यवस्थापक, कर्ज सल्लागार आणि कॉन्फरन्स हॉल आहेत.",
    ],
    hotspotId: "lifts_gf",
  },
  {
    test: /manager|complaint|grievance|शिकायत|मैनेजर|प्रबंधक|तक्रार|व्यवस्थापक/i,
    say: [
      "",
      "शिकायत के लिए पहले भूतल पर ग्राहक सेवा डेस्क पर जाएँ। हल न हो तो पहली मंज़िल पर शाखा प्रबंधक से समय लेकर मिलें।",
      "तक्रारीसाठी आधी तळमजल्यावरील ग्राहक सेवा डेस्कवर जा. प्रश्न सुटला नाही तर पहिल्या मजल्यावर शाखा व्यवस्थापकांना वेळ घेऊन भेटा.",
    ],
    hotspotId: "cservice",
  },
  {
    test: /tour|घुमा|टूर|सैर|फिरव|दाखव/i,
    say: ["", "ज़रूर! मेनू से 'Guided tour' शुरू करें। मैं आपको दोनों मंज़िलें दिखाऊँगी।", "नक्की! मेनूमधून 'Guided tour' सुरू करा. मी तुम्हाला दोन्ही मजले दाखवेन."],
  },
  {
    test: /dhanyavaa?d|shukriya|धन्यवाद|शुक्रिया|थैंक|आभार/i,
    say: ["", "आपका स्वागत है! और कुछ जानना हो तो पूछिए।", "आपले स्वागत आहे! आणखी काही हवे असल्यास विचारा."],
  },
  {
    test: /hello|namaste|namaskar|\bhi\b|नमस्ते|नमस्कार|हैलो|हॅलो/i,
    say: ["", "नमस्ते! मैं रिया हूँ। ATM, खाता, लोन, कार्ड या सुरक्षित बैंकिंग के बारे में पूछिए।", "नमस्कार! मी रिया. ATM, खाते, कर्ज, कार्ड किंवा सुरक्षित बँकिंगबद्दल विचारा."],
  },
];

const UNKNOWN: Line = [
  "",
  "माफ़ कीजिए, यह मैं समझ नहीं पाई। मैं ATM, नकद जमा, खाता खोलने, लोन और EMI, खोए कार्ड, KYC, लॉकर, टोकन और शाखा के समय में मदद कर सकती हूँ।",
  "माफ करा, हे मला समजले नाही. मी ATM, रोख भरणे, खाते उघडणे, कर्ज आणि EMI, हरवलेले कार्ड, KYC, लॉकर, टोकन आणि शाखेची वेळ याबद्दल मदत करू शकते.",
];

const num = (s: string) => Number(s.replace(/,/g, ""));

/** "EMI for 20 lakh at 9% for 15 years" gets a worked answer instead of a brochure. */
function workOutEmi(q: string, lang: Lang): Reply | null {
  const s = q.toLowerCase();
  if (!/emi|loan|lon|karz|karj|लोन|ऋण|कर्ज|ईएमआ|हप्ता|किस्त|instal/.test(s)) return null;
  const big = s.match(/([\d.,]+)\s*(lakhs?|lacs?|crores?|cr\b|लाख|करोड़|करोड|कोटी|thousand|hazar|hajar|हज़ार|हजार)/);
  const plain = s.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]{4,})/);
  const loan = big ? num(big[1]) * (/cr|करोड|कोटी/.test(big[2]) ? 1e7 : /th|haz|haj|ह/.test(big[2]) ? 1e3 : 1e5) : plain ? num(plain[1]) : NaN;
  const years = s.match(/([\d.]+)\s*(years?|yrs?|saal|sal|varsh|साल|वर्ष|वर्षे)/);
  const mon = s.match(/(\d+)\s*(months?|mahine|महीने|महिने)/);
  const months = years ? Math.round(num(years[1]) * 12) : mon ? num(mon[1]) : NaN;
  if (!(loan >= 1000 && loan <= 1e9 && months >= 1 && months <= 480)) return null;
  const given = s.match(/([\d.]+)\s*(%|per ?cent|percent|प्रतिशत|टक्के)/);
  const rate = given && num(given[1]) > 0 && num(given[1]) <= 40 ? num(given[1]) : 9;
  const each = emi(loan, rate, months);
  const span = (y: string, m: string) => (months % 12 ? `${months} ${m}` : `${months / 12} ${y}`);
  const total = rupees(each * months - loan);
  return {
    lang,
    fixed: true,
    hotspotId: "loan",
    desk: "loan",
    text: say(lang, [
      `For ${rupees(loan)} over ${span("years", "months")} at ${rate}%, the EMI is about ${rupees(each)} a month. Interest over the whole loan comes to about ${total}.${given ? "" : " I used 9% as an example, so ask the Loan Desk for today's rate."}`,
      `${rupees(loan)} के लोन पर ${span("साल", "महीने")} के लिए ${rate}% दर से EMI लगभग ${rupees(each)} प्रति माह होगी। कुल ब्याज लगभग ${total} होगा।${given ? "" : " मैंने 9% केवल उदाहरण के लिए लिया है, आज की दर लोन डेस्क से पूछें।"}`,
      `${rupees(loan)} कर्जावर ${span("वर्षांसाठी", "महिन्यांसाठी")} ${rate}% दराने EMI सुमारे ${rupees(each)} दरमहा होईल. एकूण व्याज सुमारे ${total} होईल.${given ? "" : " मी 9% फक्त उदाहरण म्हणून घेतले आहे, आजचा दर कर्ज डेस्कला विचारा."}`,
    ]),
  };
}

/** Words worth correcting when typed slightly wrong. */
const VOCAB = "account passbook statement withdraw withdrawal deposit locker lockers manager complaint interest insurance washroom parking timings holiday balance fraud stolen certificate mission practice elevator cheque token kiosk reception conference address aadhaar loan loans vault".split(" ");
const near = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;
  // One letter added, dropped or changed, or two neighbours swapped
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i);
  const y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
};
const COMMON = new Set("about along above amount count counter tokens state states".split(" "));
export const fixTypos = (q: string): string =>
  q.replace(/[a-z]{5,}/gi, (w) => {
    const s = w.toLowerCase();
    if (COMMON.has(s) || VOCAB.some((v) => s.startsWith(v))) return w;
    return VOCAB.find((v) => v.length >= 5 && near(s, v)) ?? w;
  });

/**
 * Riya's answer when she has one of her own, in the language of the question.
 * Returns null for English questions that the branch guide answers better.
 */
export function riya(question: string, preferred: Lang): Reply | null {
  const lang = detectLang(question, preferred);
  const q = fixTypos(question);
  const sum = workOutEmi(q, lang);
  if (sum) return sum;
  const hit = INTENTS.find((i) => i.test.test(q));
  // The guide's own passbook answer also remembers the topic for "take me there".
  if (lang === "en" && (!hit?.english || /passbook/i.test(q))) return null;
  if (!hit) return { text: say(lang, UNKNOWN), lang };
  let text = say(lang, hit.say);
  if (!hit.say[0] && !hit.say[1]) {
    const p = practice.get();
    text = say(lang, [
      `Your practice account has ${rupees(p.balance)}. I can only see this pretend account. For your real balance, use an ATM, YONO or SBI on WhatsApp, which you can practise here.`,
      `आपके अभ्यास खाते में ${rupees(p.balance)} हैं। मैं केवल यह अभ्यास खाता देख सकती हूँ। असली बैलेंस के लिए ATM, YONO या SBI के व्हाट्सऐप का उपयोग करें, जिसका अभ्यास आप यहाँ कर सकते हैं।`,
      `तुमच्या सराव खात्यात ${rupees(p.balance)} आहेत. मला फक्त हे सराव खाते दिसते. खरी शिल्लक पाहण्यासाठी ATM, YONO किंवा SBI चे व्हॉट्सॲप वापरा, ज्याचा सराव इथे करता येतो.`,
    ]);
  }
  return { text, lang, hotspotId: hit.hotspotId, desk: hit.desk, fixed: hit.fixed };
}

/** For English questions the branch guide answered: the activity that goes with the subject. */
export function deskFor(question: string): Desk | undefined {
  return INTENTS.find((i) => i.test.test(fixTypos(question)))?.desk;
}
