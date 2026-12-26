import { Player, Thumbnail } from "@remotion/player";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ReelComposition } from "../src/Composition";
import { getCanvasDimensions, REEL_FPS } from "../src/theme";
import {
  DEMO,
  OBJECTS,
  problems,
  SKIES,
  type Story,
  TEXT_FIELDS,
  toScript,
} from "./story";

/** The mini-studio on the web page: a form, one still per scene, a person's approval, then the video. */
const Studio: React.FC = () => {
  const [story, setStory] = useState(DEMO);
  const [approved, setApproved] = useState(false);
  const set = (field: keyof Story) => (value: string) => {
    setStory({ ...story, [field]: value });
    setApproved(false); // as in the studio: an edit voids the approval
  };

  const text = (field: keyof typeof TEXT_FIELDS, className?: string) => (
    <label className={className}>
      <span>
        {TEXT_FIELDS[field].label}
        {story[field].length >= TEXT_FIELDS[field].max * 0.8 && (
          <i>
            {story[field].length} of {TEXT_FIELDS[field].max} characters
          </i>
        )}
      </span>
      <input
        value={story[field]}
        maxLength={TEXT_FIELDS[field].max}
        onChange={(e) => set(field)(e.target.value)}
      />
    </label>
  );
  const choice = (
    field: "object1" | "object2" | "sky",
    label: string,
    options: Record<string, string>,
    className?: string,
  ) => (
    <label className={className}>
      {label}
      <select value={story[field]} onChange={(e) => set(field)(e.target.value)}>
        {Object.entries(options).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );

  const script = toScript(story);
  const blockers = problems(story);
  const frames = script.scenes.map((s) => Math.round(s.seconds * REEL_FPS));
  const total = frames.reduce((a, b) => a + b, 0);
  const { width, height } = getCanvasDimensions(script.aspect);
  const video = {
    component: ReelComposition,
    inputProps: { script, branding: { name: "", title: "", handle: "" } },
    durationInFrames: total,
    fps: REEL_FPS,
    compositionWidth: width,
    compositionHeight: height,
    style: { width: "100%" },
  };
  let start = 0;

  return (
    <div className="studio">
      <div className="preview">
        {approved ? (
          <Player {...video} controls autoPlay />
        ) : (
          <ol className="stills" aria-label="Storyboard, one still per scene">
            {frames.map((length, i) => {
              const still = start + Math.round(length * 0.8);
              start += length;
              return (
                <li key={i}>
                  <Thumbnail {...video} frameToDisplay={still} />
                </li>
              );
            })}
          </ol>
        )}
        <div className="gatekeeper">
          <button
            type="button"
            className="btn"
            disabled={!approved && blockers.length > 0}
            onClick={() => setApproved(!approved)}
          >
            {approved ? "Back to the storyboard" : "Approve storyboard"}
          </button>
          <p role="status">
            {approved
              ? "Approved. If you change anything, you approve it again."
              : blockers.join(" ") ||
                "Looks good. Every number is in your facts."}
          </p>
        </div>
        <label>
          Your facts
          <textarea
            rows={4}
            maxLength={1000}
            value={story.facts}
            onChange={(e) => set("facts")(e.target.value)}
          />
        </label>
      </div>
      <form onSubmit={(e) => e.preventDefault()}>
        {text("name")}
        {text("cta")}
        {text("hook", "full")}
        {text("line1", "full")}
        {text("line2", "full")}
        {choice("object1", "First object", OBJECTS)}
        {choice("object2", "Second object", OBJECTS)}
        {choice("sky", "Opening sky", SKIES, "full")}
        {text("tagline", "full")}
      </form>
    </div>
  );
};

createRoot(document.getElementById("studio")!).render(<Studio />);
