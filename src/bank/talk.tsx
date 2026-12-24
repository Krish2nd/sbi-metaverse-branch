import { useEffect, useRef, useState, type FormEvent } from "react";
import Icon from "../components/Icon";
import { post, practice, rupees } from "./account";
import { DESKS } from "./index";
import { detectLang, langStore, say, useLang, useSaved, type Line } from "./lang";
import type { Desk } from "./riya";
import { slipCounter, slipStore } from "./slip";
import { answerOf, STAFF, whoKnows, type Job } from "./staff";
import { DeskSheet } from "./ui";

interface Turn {
  q?: string;
  a: string;
  /** A colleague, or a place, that can help further. */
  go?: { id: string; label: string };
  desk?: Desk;
}
/** The place where a member of staff works. */
export const placeOf = (job: Job): string => ({ cash: "staff_cash", ops: "ff_staff", trainer: "conf" } as Partial<Record<Job, string>>)[job] ?? job;

/** A talk with one member of staff about their own work. */
export default function TalkPanel({
  job,
  speak,
  ask,
  onWalk,
  onDesk,
  onDone,
  onClose,
}: {
  job: Job;
  /** Says a line with this person's voice and hands. */
  speak: (text: string) => void;
  /** Riya's answer, for questions that are nobody's special work. */
  ask: (question: string) => { text: string; hotspotId?: string; desk?: Desk };
  onWalk: (hotspotId: string) => void;
  onDesk: (d: Desk) => void;
  /** The slip was handed over. */
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useLang();
  const o = STAFF[job];
  const slip = useSaved(slipStore);
  const [log, setLog] = useState<Turn[]>([]);
  const [asked, setAsked] = useState<ReadonlySet<Line>>(new Set());
  const end = useRef<HTMLDivElement>(null);
  const spoken = useRef("");
  const name = o.name ? t(...o.name) : t(...o.work);
  const hello = t(...o.hello);

  useEffect(() => {
    if (spoken.current === hello) return; // once for each language
    spoken.current = hello;
    speak(hello);
  }, [hello]);
  useEffect(() => {
    if (log.length) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [log]);

  const add = (turn: Turn) => {
    setLog((l) => [...l.slice(-20), turn]);
    speak(turn.a);
  };
  const put = (a: (typeof o.answers)[number], q = t(...a.ask)) => {
    setAsked((s) => new Set(s).add(a.ask));
    add({ q, a: t(...a.say) });
  };
  const typed = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget.elements.namedItem("staffq") as HTMLInputElement;
    const q = el.value.trim();
    if (!q) return;
    el.value = "";
    el.blur();
    const tongue = detectLang(q, langStore.get());
    const mine = answerOf(job, q);
    if (mine) {
      setAsked((s) => new Set(s).add(mine.ask));
      return add({ q, a: say(tongue, mine.say) });
    }
    const other = whoKnows(q, job);
    if (other) {
      const c = STAFF[other];
      const who = say(tongue, c.name ?? c.work);
      const work = say(tongue, c.work);
      return add({
        q,
        a: say(tongue, [`That is ${who}'s work: ${work}. Ask there and you get the right answer.`, `यह काम ${who} देखते हैं: ${work}। सही जानकारी वहीं मिलेगी।`, `हे काम ${who} पाहतात: ${work}. योग्य माहिती तिथेच मिळेल.`]),
        go: { id: placeOf(other), label: who },
      });
    }
    const r = ask(q);
    add({ q, a: r.text, desk: r.desk, go: r.hotspotId && !r.desk ? { id: r.hotspotId, label: t("that place", "उस जगह", "त्या ठिकाणी") } : undefined });
  };
  const handOver = () => {
    if (!slip) return;
    const q = slip.kind === "in" ? t(`Here is my pay-in slip for ${rupees(slip.amount)}.`, `यह रही ${rupees(slip.amount)} की मेरी जमा पर्ची।`, `ही घ्या ${rupees(slip.amount)} ची पैसे भरण्याची स्लिप.`) : t(`Here is my withdrawal slip for ${rupees(slip.amount)}.`, `यह रही ${rupees(slip.amount)} की मेरी निकासी पर्ची।`, `ही घ्या ${rupees(slip.amount)} ची पैसे काढण्याची स्लिप.`);
    const n = STAFF[job].work[0].match(/\d$/)?.[0] ?? "";
    const left = post(slip.kind === "in" ? `Cash deposit, counter ${n}` : `Cash withdrawal, counter ${n}`, slip.kind === "in" ? slip.amount : -slip.amount);
    if (left === null) {
      const has = rupees(practice.get().balance);
      return add({ q, a: t(`The practice account has only ${has}, so I cannot pay this. Please write a new slip.`, `अभ्यास खाते में केवल ${has} हैं, इसलिए भुगतान नहीं हो सकता। कृपया नई पर्ची भरें।`, `सराव खात्यात फक्त ${has} आहेत, त्यामुळे पैसे देता येत नाहीत. कृपया नवीन स्लिप भरा.`), go: { id: "forms", label: t("the writing desk", "लिखने वाली मेज़", "लिहिण्याचे टेबल") } });
    }
    const line =
      slip.kind === "in"
        ? t(`Thank you. I counted ${rupees(slip.amount)} and it is in the account now. The new balance is ${rupees(left)}. Here is your stamped receipt.`, `धन्यवाद। मैंने ${rupees(slip.amount)} गिने और खाते में जमा हो गए। नया बैलेंस ${rupees(left)} है। यह रही मुहर लगी रसीद।`, `धन्यवाद. मी ${rupees(slip.amount)} मोजले आणि ते खात्यात जमा झाले. नवीन शिल्लक ${rupees(left)} आहे. ही शिक्का मारलेली पावती.`)
        : t(`Your signature matches. Here is ${rupees(slip.amount)}. Please count it here. The new balance is ${rupees(left)}.`, `हस्ताक्षर सही है। यह रहे ${rupees(slip.amount)}। कृपया यहीं गिन लें। नया बैलेंस ${rupees(left)} है।`, `सही जुळते. हे घ्या ${rupees(slip.amount)}. कृपया इथेच मोजून घ्या. नवीन शिल्लक ${rupees(left)} आहे.`);
    slipStore.set(null);
    onDone();
    add({ q, a: line });
  };

  const left = o.answers.filter((a) => !asked.has(a.ask));
  const takes = slip && o.takes?.includes(slip.kind);
  return (
    <DeskSheet title={name} icon={o.icon} onClose={onClose}>
      {o.name && <p className="-mt-1.5 mb-4 text-[15px] text-ink-2">{t(...o.work)}</p>}
      <div className="talk" aria-live="polite">
        <p className="talk-a">{hello}</p>
        {log.map((turn, i) => (
          <div key={i} className="contents">
            {turn.q && <p className="talk-q">{turn.q}</p>}
            <p className="talk-a">{turn.a}</p>
            {turn.go && (
              <button className="btn btn-sm self-start" onClick={() => onWalk(turn.go!.id)}>
                <Icon name="walk" className="h-[18px] w-[18px]" /> {t(`Walk to ${turn.go.label}`, `${turn.go.label} तक चलें`, `${turn.go.label} कडे चला`)}
              </button>
            )}
            {turn.desk && (
              <button className="btn btn-sm btn-go self-start" onClick={() => onDesk(turn.desk!)}>{t(...DESKS[turn.desk].button)}</button>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      {o.takes && (
        <div className="mt-4">
          {takes ? (
            <button className="btn btn-go w-full" onClick={handOver}>
              <Icon name="form" /> {t(`Hand over your slip for ${rupees(slip.amount)}`, `${rupees(slip.amount)} की पर्ची दें`, `${rupees(slip.amount)} ची स्लिप द्या`)}
            </button>
          ) : slip ? (
            <button className="btn w-full" onClick={() => onWalk(`teller${slipCounter(slip)}`)}>
              <Icon name="walk" /> {t(`Your slip goes to counter ${slipCounter(slip)}`, `आपकी पर्ची काउंटर ${slipCounter(slip)} पर जाएगी`, `तुमची स्लिप काउंटर ${slipCounter(slip)} वर द्या`)}
            </button>
          ) : (
            <button className="btn w-full" onClick={() => onWalk("forms")}>
              <Icon name="form" /> {t("Fill in a slip at the writing desk", "लिखने वाली मेज़ पर पर्ची भरें", "लिहिण्याच्या टेबलावर स्लिप भरा")}
            </button>
          )}
        </div>
      )}
      {left.length > 0 && (
        <ul className="mt-4 space-y-1.5" aria-label={t("Questions you can ask", "पूछने लायक सवाल", "विचारण्यासारखे प्रश्न")}>
          {left.map((a) => (
            <li key={a.ask[0]}>
              <button data-ask className="talk-ask" onClick={() => put(a)}>{t(...a.ask)}</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={typed} className="mt-4 flex gap-2">
        <input name="staffq" maxLength={200} autoComplete="off" enterKeyHint="send" aria-label={t("Your own question", "आपका सवाल", "तुमचा प्रश्न")} placeholder={t("Ask something else", "कुछ और पूछें", "आणखी काही विचारा")} className="desk-field !mt-0 flex-1" onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()} />
        <button type="submit" className="btn btn-go !px-4" aria-label={t("Ask", "पूछें", "विचारा")}><Icon name="send" /></button>
      </form>
      {o.desk && (
        <button className="btn mt-3 w-full" onClick={() => onDesk(o.desk!)}>{t(...DESKS[o.desk].button)}</button>
      )}
      <p className="mt-4 text-sm leading-relaxed text-ink-2">{t("Prepared answers for practice. Rules and charges change, so check with your own branch.", "अभ्यास के लिए तैयार उत्तर। नियम और शुल्क बदलते हैं, इसलिए अपनी शाखा से जाँच लें।", "सरावासाठी तयार उत्तरे. नियम आणि शुल्क बदलतात, म्हणून तुमच्या शाखेत खात्री करा.")}</p>
    </DeskSheet>
  );
}
