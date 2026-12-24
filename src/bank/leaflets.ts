import type { IconName } from "../sbi/icons";
import type { Line } from "./lang";

export interface Leaflet {
  id: string;
  icon: IconName;
  colour: string;
  title: Line;
  lead: Line;
  points: Line[];
  /** The desk that knows more. */
  ask: string;
  desk: Line;
}

export const LEAFLETS: readonly Leaflet[] = [
  {
    id: "safe",
    icon: "shield",
    colour: "#a62626",
    title: ["Safe banking", "सुरक्षित बैंकिंग", "सुरक्षित बँकिंग"],
    lead: ["Five habits that keep your money yours.", "पाँच आदतें जो आपका पैसा सुरक्षित रखती हैं।", "तुमचे पैसे सुरक्षित ठेवणाऱ्या पाच सवयी."],
    points: [
      ["Never tell anyone your PIN, OTP, password or CVV. The bank does not ask for them, not even its staff.", "PIN, OTP, पासवर्ड या CVV किसी को न बताएँ। बैंक या उसके कर्मचारी कभी नहीं पूछते।", "PIN, OTP, पासवर्ड किंवा CVV कोणालाही सांगू नका. बँक किंवा तिचे कर्मचारी कधीच विचारत नाहीत."],
      ["You type a UPI PIN only to pay. Nobody needs it to send you money.", "UPI PIN सिर्फ़ पैसे भेजने के लिए डालते हैं। पैसे पाने के लिए इसकी ज़रूरत नहीं होती।", "UPI PIN फक्त पैसे देण्यासाठी टाकतात. पैसे मिळण्यासाठी त्याची गरज नसते."],
      ["Take the bank's phone number from your card or sbi.bank.in, never from a message or a search advert.", "बैंक का नंबर अपने कार्ड या sbi.bank.in से लें, किसी संदेश या विज्ञापन से नहीं।", "बँकेचा नंबर तुमच्या कार्डवरून किंवा sbi.bank.in वरून घ्या, संदेश किंवा जाहिरातीतून नाही."],
      ["Do not install an app because a caller says so. It can show them your screen.", "फ़ोन करने वाले के कहने पर कोई ऐप न डालें। उससे वे आपकी स्क्रीन देख सकते हैं।", "फोन करणाऱ्याच्या सांगण्यावरून कोणतेही अ‍ॅप टाकू नका. त्यातून त्यांना तुमची स्क्रीन दिसू शकते."],
      ["Lost money to a fraud? Call 1930 and your bank at once, then report it on cybercrime.gov.in. The first hours matter most.", "ठगी हो गई? तुरंत 1930 और अपने बैंक को फ़ोन करें, फिर cybercrime.gov.in पर शिकायत करें। शुरुआती घंटे सबसे अहम हैं।", "फसवणूक झाली? लगेच 1930 आणि तुमच्या बँकेला फोन करा, मग cybercrime.gov.in वर तक्रार करा. सुरुवातीचे तास सर्वात महत्त्वाचे."],
    ],
    ask: "cservice",
    desk: ["Customer service", "ग्राहक सेवा", "ग्राहक सेवा"],
  },
  {
    id: "save",
    icon: "cash",
    colour: "#1558d6",
    title: ["Savings and deposits", "बचत और जमा", "बचत आणि ठेवी"],
    lead: ["Where to keep money you need soon, and money you do not.", "जल्दी काम आने वाला पैसा और बाकी पैसा कहाँ रखें।", "लवकर लागणारे पैसे आणि बाकीचे पैसे कुठे ठेवावेत."],
    points: [
      ["Savings account: your money is free at any time and earns a little interest.", "बचत खाता: पैसा कभी भी निकालें, थोड़ा ब्याज भी मिलता है।", "बचत खाते: पैसे कधीही काढा, थोडे व्याजही मिळते."],
      ["Fixed deposit: a set amount for 7 days up to 10 years, at a rate fixed on day one. Taking it out early costs part of the interest.", "फ़िक्स्ड डिपॉज़िट: 7 दिन से 10 साल तक एक तय राशि, पहले दिन तय हुई दर पर। समय से पहले निकालने पर कुछ ब्याज कटता है।", "मुदत ठेव: 7 दिवस ते 10 वर्षे ठराविक रक्कम, पहिल्या दिवशी ठरलेल्या दराने. मुदतीपूर्वी काढल्यास काही व्याज कमी होते."],
      ["Recurring deposit: the same amount every month. Good for a school fee or a trip.", "आवर्ती जमा: हर महीने एक ही राशि। स्कूल फ़ीस या यात्रा के लिए अच्छा।", "आवर्ती ठेव: दर महिन्याला तीच रक्कम. शाळेची फी किंवा सहलीसाठी चांगली."],
      ["Deposits are insured for up to ₹5 lakh per person in each bank, interest included.", "हर बैंक में प्रति व्यक्ति ₹5 लाख तक की जमा राशि का बीमा होता है, ब्याज सहित।", "प्रत्येक बँकेत प्रति व्यक्ती ₹5 लाखांपर्यंतच्या ठेवींचा विमा असतो, व्याजासह."],
      ["Name a nominee, so that your family gets the money without a long process. You can name up to four.", "नामिनी ज़रूर लिखें, ताकि परिवार को पैसा आसानी से मिले। चार तक नाम दे सकते हैं।", "वारसदाराचे (नॉमिनी) नाव नक्की द्या, म्हणजे कुटुंबाला पैसे सहज मिळतील. चारपर्यंत नावे देता येतात."],
    ],
    ask: "acc_open",
    desk: ["Account opening", "खाता खोलना", "खाते उघडणे"],
  },
  {
    id: "home",
    icon: "home",
    colour: "#8a6100",
    title: ["Home loan", "गृह लोन", "गृहकर्ज"],
    lead: ["What to know before you sign for a house.", "घर के काग़ज़ पर हस्ताक्षर से पहले क्या जानें।", "घराच्या कागदांवर सही करण्यापूर्वी काय माहीत असावे."],
    points: [
      ["Keep your own share ready. A bank may lend up to 90% of the price for loans up to ₹30 lakh, and less for bigger loans.", "अपना हिस्सा तैयार रखें। ₹30 लाख तक के लोन पर बैंक क़ीमत का 90% तक दे सकता है, बड़े लोन पर कम।", "तुमचा हिस्सा तयार ठेवा. ₹30 लाखांपर्यंतच्या कर्जावर बँक किमतीच्या 90% पर्यंत देऊ शकते, मोठ्या कर्जावर कमी."],
      ["All your EMIs together should stay under half of your take-home pay.", "आपकी सभी EMI मिलाकर हाथ में आने वाले वेतन के आधे से कम रहनी चाहिए।", "तुमच्या सर्व EMI मिळून हातात येणाऱ्या पगाराच्या निम्म्यापेक्षा कमी असाव्यात."],
      ["A longer loan has a smaller EMI but costs far more interest in the end. Try both in the calculator.", "लंबे लोन में EMI छोटी होती है पर कुल ब्याज बहुत ज़्यादा लगता है। कैलकुलेटर में दोनों देखें।", "लांब मुदतीत EMI कमी असतो पण एकूण व्याज खूप जास्त लागते. कॅल्क्युलेटरमध्ये दोन्ही पाहा."],
      ["With a floating rate you can pay extra at any time without a fee.", "फ़्लोटिंग दर पर आप बिना शुल्क कभी भी अतिरिक्त भुगतान कर सकते हैं।", "फ्लोटिंग दरावर तुम्ही शुल्काशिवाय कधीही जादा रक्कम भरू शकता."],
      ["Bring PAN, address proof, income papers, six months of bank statements and the property papers.", "PAN, पते का प्रमाण, आय के काग़ज़, छह महीने का बैंक स्टेटमेंट और संपत्ति के काग़ज़ लाएँ।", "PAN, पत्त्याचा पुरावा, उत्पन्नाचे कागद, सहा महिन्यांचे बँक स्टेटमेंट आणि मालमत्तेचे कागद आणा."],
    ],
    ask: "loan",
    desk: ["Loans", "लोन", "कर्ज"],
  },
  {
    id: "insure",
    icon: "users",
    colour: "#0c6b45",
    title: ["Insurance for your family", "परिवार के लिए बीमा", "कुटुंबासाठी विमा"],
    lead: ["Low-cost cover from your savings account.", "आपके बचत खाते से कम ख़र्च में सुरक्षा।", "तुमच्या बचत खात्यातून कमी खर्चात संरक्षण."],
    points: [
      ["PM Jeevan Jyoti Bima: ₹2 lakh life cover for ₹436 a year. You can join between 18 and 50.", "पीएम जीवन ज्योति बीमा: ₹436 सालाना में ₹2 लाख का जीवन बीमा। 18 से 50 की उम्र में जुड़ सकते हैं।", "पीएम जीवन ज्योती विमा: वर्षाला ₹436 मध्ये ₹2 लाखांचा जीवन विमा. 18 ते 50 वयात सहभागी होता येते."],
      ["PM Suraksha Bima: ₹2 lakh accident cover for ₹20 a year, between 18 and 70.", "पीएम सुरक्षा बीमा: ₹20 सालाना में ₹2 लाख का दुर्घटना बीमा, 18 से 70 की उम्र में।", "पीएम सुरक्षा विमा: वर्षाला ₹20 मध्ये ₹2 लाखांचा अपघात विमा, 18 ते 70 वयात."],
      ["Insurance is your choice. A bank may not make you buy it to get a loan or a locker.", "बीमा लेना आपकी मर्ज़ी है। लोन या लॉकर के लिए बैंक इसे ज़बरदस्ती नहीं बेच सकता।", "विमा घेणे तुमची इच्छा आहे. कर्ज किंवा लॉकरसाठी बँक तो घ्यायला भाग पाडू शकत नाही."],
      ["Read what is not covered. You have 30 days after getting a new life or health policy to give it back.", "क्या शामिल नहीं है, यह पढ़ें। नई जीवन या स्वास्थ्य पॉलिसी मिलने के 30 दिन के भीतर लौटा सकते हैं।", "काय समाविष्ट नाही ते वाचा. नवीन जीवन किंवा आरोग्य पॉलिसी मिळाल्यावर 30 दिवसांत परत करता येते."],
    ],
    ask: "insur",
    desk: ["Insurance and investment", "बीमा और निवेश", "विमा आणि गुंतवणूक"],
  },
];
