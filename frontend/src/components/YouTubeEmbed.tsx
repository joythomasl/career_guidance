import "./VideoSidePanel.css";

export default function YouTubeEmbed({ videoId, title }: { videoId: string; title: string }) {
  return (
    <div className="video-frame youtube-frame">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`}
        title={title}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
      />
    </div>
  );
}
