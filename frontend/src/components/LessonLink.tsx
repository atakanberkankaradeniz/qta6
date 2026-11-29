import { useState } from "react";
import { Icon } from "../art";
import type { Json } from "../engine";
import { lessonUrl, sampleCount, sampleLabel } from "../lessonLink";
import { useGame } from "../store";
import { Panel } from "./common";

const FIT = { maxWidth: "100%", minWidth: 0 }; // long variant names must not widen the page on a phone

/** For teachers and playtest facilitators: pick a mission, a verified variant and a starting sample, copy the link. Everyone who opens it
 *  starts the same scenario in a temporary lesson session (their campaign save is not touched). */
export function LessonLinkBuilder() {
  const { data } = useGame();
  const ms: Json[] = data?.missions ?? [];
  const [id, setId] = useState<string>(ms.some((m) => m.id === "C5") ? "C5" : ms[0]?.id ?? "A1");
  const [variant, setVariant] = useState(0);
  const [sample, setSample] = useState(1);
  const [copied, setCopied] = useState<"" | "copied" | "select">("");
  const m = ms.find((x) => x.id === id);
  if (!m) return null;
  const variants: Json[] = m.variants_index ?? [];
  const n = sampleCount(m);
  const url = lessonUrl(window.location.href, { mission: id, variant, sample });
  const pick = (next: string) => { setId(next); setVariant(0); setSample(1); setCopied(""); };
  const copy = () => {
    const done = () => setCopied("copied");
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => setCopied("select"));
    else setCopied("select");
  };
  return (
    <Panel title="Lesson link">
      <p className="small muted">For a class or a playtest: everyone who opens this link starts the same mission, scenario and sample, even without a campaign. Their progress stays in that browser tab and their saved campaign is not changed.</p>
      <div className="ctl"><label htmlFor="lesson-mission">Mission</label>
        <select id="lesson-mission" style={FIT} value={id} onChange={(e) => pick(e.target.value)}>{ms.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.title}</option>)}</select></div>
      <div className="ctl"><label htmlFor="lesson-variant">Scenario</label>
        <select id="lesson-variant" style={FIT} value={variant} onChange={(e) => { setVariant(Number(e.target.value)); setCopied(""); }} disabled={!variants.length}>
          <option value={0}>original scenario</option>
          {variants.map((v, i) => <option key={v.id} value={i + 1}>verified variant {i + 1}: {v.label}</option>)}
        </select></div>
      <div className="ctl"><label htmlFor="lesson-sample">Start on</label>
        <select id="lesson-sample" style={FIT} value={sample} onChange={(e) => { setSample(Number(e.target.value)); setCopied(""); }} disabled={n < 2}>
          {Array.from({ length: n }, (_, i) => <option key={i} value={i + 1}>{sampleLabel(m, i)}</option>)}
        </select></div>
      <div className="ctl"><label htmlFor="lesson-url">Link</label>
        <input id="lesson-url" className="mono" readOnly value={url} onFocus={(e) => e.currentTarget.select()} style={{ flex: 1, minWidth: 0 }} />
        <button onClick={copy}><Icon name="check" /> Copy link</button></div>
      <p className="small" role="status">{copied === "copied" ? "Link copied." : copied === "select" ? "Copying is blocked here: select the link above and copy it." : ""}</p>
    </Panel>
  );
}
