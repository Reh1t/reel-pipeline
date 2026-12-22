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
      {TEXT_FIELDS[field].label}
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
  ) => (
    <label>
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
      <form onSubmit={(e) => e.preventDefault()}>
        {text("name")}
        {text("cta")}
        {text("hook")}
        {choice("sky", "Opening sky", SKIES)}
        {text("line1")}
        {choice("object1", "First object", OBJECTS)}
        {text("line2")}
        {choice("object2", "Second object", OBJECTS)}
        {text("tagline", "full")}
        <label className="full">
          Your facts
          <textarea
            rows={4}
            maxLength={1000}
            value={story.facts}
            onChange={(e) => set("facts")(e.target.value)}
          />
        </label>
      </form>
      <div>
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
              ? "Approved. Any edit voids the approval."
              : blockers.join(" ") || "Every number is in your facts."}
          </p>
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById("studio")!).render(<Studio />);
