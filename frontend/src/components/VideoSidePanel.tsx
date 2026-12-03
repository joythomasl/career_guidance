import { useState } from "react";
import { ChevronRight, ExternalLink, PlayCircle, Video as VideoIcon } from "lucide-react";
import { Video } from "../placementApi";
import YouTubeEmbed from "./YouTubeEmbed";
import "./VideoSidePanel.css";

export default function VideoSidePanel({
  topic,
  problem,
  topicSearch,
  problemSearch,
}: {
  topic?: Video;
  problem?: Video;
  topicSearch?: string;
  problemSearch?: string;
}) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<"topic" | "problem">(topic || !problem ? "topic" : "problem");
  const active = tab === "topic" ? topic : problem;
  const searchQuery = tab === "topic"
    ? topicSearch || problemSearch || "data structures and algorithms tutorial"
    : problemSearch || topicSearch || "coding interview problem walkthrough";
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
  if (!open)
    return (
      <button className="video-reopen" onClick={() => setOpen(true)}>
        <VideoIcon /> Learn
      </button>
    );
  return (
    <aside className="video-panel">
      <header>
        <div>
          <span className="eyebrow">
            <PlayCircle size={14} /> Guided learning
          </span>
          <h3>Video studio</h3>
        </div>
        <button
          className="btn-icon"
          onClick={() => setOpen(false)}
          aria-label="Collapse video"
        >
          <ChevronRight />
        </button>
      </header>
      <div className="video-tabs">
        <button
          className={tab === "topic" ? "active" : ""}
          onClick={() => setTab("topic")}
        >
          Concept
        </button>
        <button
          className={tab === "problem" ? "active" : ""}
          onClick={() => setTab("problem")}
        >
          Walkthrough
        </button>
      </div>
      {active ? (
        <>
          <YouTubeEmbed videoId={active.video_id} title={active.title} />
          <h4>{active.title}</h4>
          <p>{active.channel}</p>
          <a className="video-search-link" href={`https://www.youtube.com/watch?v=${encodeURIComponent(active.video_id)}`} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Watch on YouTube
          </a>
          <a className="video-search-link" href={searchUrl} target="_blank" rel="noreferrer">
            Search for another video
          </a>
        </>
      ) : (
        <div className="empty-mini video-empty-state">
          <p>No curated video is attached to this question yet.</p>
          <a className="video-search-link" href={searchUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Search YouTube for this topic
          </a>
        </div>
      )}
      <div className="video-note">
        Watch, pause, then implement the idea without copying. Retrieval
        practice beats passive viewing.
      </div>
    </aside>
  );
}
