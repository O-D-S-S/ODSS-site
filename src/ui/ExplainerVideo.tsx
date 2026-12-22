import { useState } from "react";

/** The explainer video. The section stays hidden while public/odss-explainer.mp4 is missing. */
export default function ExplainerVideo() {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    <section className="wrap section" id="watch" aria-labelledby="watch-title">
      <h2 id="watch-title">Watch how it works</h2>
      <video className="explainer" src="/odss-explainer.mp4" poster="/odss-explainer.jpg" controls playsInline preload="metadata" aria-labelledby="watch-title" onError={() => setMissing(true)} />
    </section>
  );
}
