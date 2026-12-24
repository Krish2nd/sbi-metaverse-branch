import { useMemo } from "react";
import type { IconName } from "../sbi/icons";
import { AccountDesk, Atm, Cdm, Kiosk, LoanDesk, TellerVisit } from "./desks";
import { useLang, type Line } from "./lang";
import { ForexDesk, PlanDesk } from "./lounge";
import { CallMission, CardMission, Hub, WithdrawMission } from "./missions";
import type { Desk } from "./riya";
import { WhatsAppDesk } from "./whatsapp";
import { DeskSheet, type Branch } from "./ui";

export const DESKS: Record<Desk, { title: Line; icon: IconName; button: Line; place?: string }> = {
  hub: { title: ["Practice banking", "बैंकिंग का अभ्यास", "बँकिंगचा सराव"], icon: "practice", button: ["Practice banking", "बैंकिंग का अभ्यास करें", "बँकिंगचा सराव करा"] },
  teller: { title: ["Counter visit", "काउंटर पर काम", "काउंटरवरील काम"], icon: "ticket", button: ["Visit a counter", "काउंटर पर जाएँ", "काउंटरवर जा"] },
  loan: { title: ["Loan calculator", "लोन कैलकुलेटर", "कर्ज कॅल्क्युलेटर"], icon: "percent", button: ["Open the loan calculator", "लोन कैलकुलेटर खोलें", "कर्ज कॅल्क्युलेटर उघडा"], place: "loan" },
  account: { title: ["Account opening", "खाता खोलना", "खाते उघडणे"], icon: "id", button: ["Fill in a practice form", "अभ्यास फ़ॉर्म भरें", "सराव फॉर्म भरा"], place: "acc_open" },
  atm: { title: ["Practice ATM", "अभ्यास ATM", "सराव ATM"], icon: "cash", button: ["Use the practice ATM", "अभ्यास ATM चलाएँ", "सराव ATM वापरा"], place: "atm1" },
  cdm: { title: ["Cash deposit machine", "कैश डिपॉज़िट मशीन", "कॅश डिपॉझिट मशीन"], icon: "deposit", button: ["Practise a deposit", "जमा करने का अभ्यास करें", "पैसे भरण्याचा सराव करा"], place: "cdm" },
  kiosk: { title: ["Self-service kiosk", "सेल्फ-सर्विस कियोस्क", "सेल्फ-सर्व्हिस कियोस्क"], icon: "screen", button: ["Use the kiosk", "कियोस्क चलाएँ", "कियोस्क वापरा"], place: "kiosk1" },
  withdraw: { title: ["Withdraw ₹500 safely", "₹500 सुरक्षित निकालें", "₹500 सुरक्षितपणे काढा"], icon: "cash", button: ["Play: withdraw ₹500 safely", "खेलें: ₹500 सुरक्षित निकालें", "खेळा: ₹500 सुरक्षितपणे काढा"], place: "atm1" },
  call: { title: ["Fake bank call", "नकली बैंक कॉल", "बनावट बँक कॉल"], icon: "phone", button: ["Play: spot the fake call", "खेलें: नकली कॉल पहचानें", "खेळा: बनावट कॉल ओळखा"], place: "lounge" },
  card: { title: ["Lost card", "खोया कार्ड", "हरवलेले कार्ड"], icon: "card", button: ["Play: block a lost card", "खेलें: खोया कार्ड ब्लॉक करें", "खेळा: हरवलेले कार्ड ब्लॉक करा"], place: "cservice" },
  whatsapp: { title: ["WhatsApp banking", "व्हाट्सऐप बैंकिंग", "व्हॉट्सॲप बँकिंग"], icon: "whatsapp", button: ["Try WhatsApp banking", "व्हाट्सऐप बैंकिंग आज़माएँ", "व्हॉट्सॲप बँकिंग वापरून पाहा"], place: "yono" },
  plan: { title: ["Savings planner", "बचत की योजना", "बचतीची योजना"], icon: "sunset", button: ["Plan your savings", "बचत की योजना बनाएँ", "बचतीची योजना करा"], place: "premium" },
  forex: { title: ["Money for a trip", "यात्रा के लिए मुद्रा", "प्रवासासाठी चलन"], icon: "globe", button: ["Open the currency calculator", "मुद्रा कैलकुलेटर खोलें", "चलन कॅल्क्युलेटर उघडा"], place: "forex" },
};

/** Which activity a place in the branch offers. */
export function deskAt(hotspotId: string): Desk | undefined {
  if (/^teller/.test(hotspotId) || hotspotId === "token") return "teller";
  if (/^atm\d/.test(hotspotId)) return "atm";
  if (/^kiosk|^passbook|^cheque|^directory/.test(hotspotId)) return hotspotId === "directory" ? "hub" : "kiosk";
  return ({ loan: "loan", rm3: "loan", credit: "loan", acc_open: "account", yono: "account", cdm: "cdm", cservice: "card", conf: "call", tablets: "hub", premium: "plan", rm1: "plan", forex: "forex", rm2: "forex", reception: "hub" } as Record<string, Desk>)[hotspotId];
}

export default function BankDesk({ desk, branch, onClose }: { desk: Desk; branch: Branch; onClose: () => void }) {
  const { t } = useLang();
  const d = DESKS[desk];
  const body = useMemo(() => ({ hub: Hub, teller: TellerVisit, loan: LoanDesk, account: AccountDesk, atm: Atm, cdm: Cdm, kiosk: Kiosk, withdraw: WithdrawMission, call: CallMission, card: CardMission, whatsapp: WhatsAppDesk, plan: PlanDesk, forex: ForexDesk })[desk], [desk]);
  const Body = body as (p: { branch: Branch }) => React.ReactNode;
  return (
    <DeskSheet title={t(...d.title)} icon={d.icon} onClose={onClose} onBack={desk === "hub" ? undefined : () => branch.open("hub")}>
      <Body key={desk} branch={branch} />
    </DeskSheet>
  );
}
