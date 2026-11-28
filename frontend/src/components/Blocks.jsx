/** Displays the content blocks used by blog articles and the website builder. Text is never treated as HTML. */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, ExternalLink, Plus } from "lucide-react";
import { mediaUrl } from "../lib/api";

const SAFE = /^(https:\/\/|mailto:|tel:|\/(?!\/))/;

export function SmartLink({ to, className, children }) {
  if (!to || !SAFE.test(to)) return <span className={className}>{children}</span>;
  return to.startsWith("/")
    ? <Link to={to} className={className}>{children}</Link>
    : <a href={to} className={className} target="_blank" rel="noopener noreferrer">{children}</a>;
}

/** Turns [words](https://link) and bare https:// addresses into links. */
function RichText({ text }) {
  const parts = String(text || "").split(/(\[[^\]\n]+\]\((?:https:\/\/|\/(?!\/))[^\s)]+\)|https:\/\/[^\s<>()]+)/g);
  return parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const named = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return <SmartLink key={i} to={named ? named[2] : part}>{named ? named[1] : part}</SmartLink>;
  });
}

const Paragraphs = ({ text }) => String(text || "").split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i}><RichText text={p} /></p>);

const youtubeId = (url) => /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(url || "")?.[1];

function Video({ block }) {
  const id = youtubeId(block.url);
  if (!block.url) return null;
  return (
    <figure className="blk-video">
      {id
        ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={block.caption || "Video"} allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
        : /\.(mp4|webm)(\?|$)/i.test(block.url) || block.url.startsWith("/uploads/")
          ? <video controls preload="metadata" src={mediaUrl(block.url)} />
          : <SmartLink to={block.url} className="blk-button"><ExternalLink size={16} /> Watch the video</SmartLink>}
      {block.caption && <figcaption>{block.caption}</figcaption>}
    </figure>
  );
}

function Carousel({ block }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = block.items.length;
  useEffect(() => {
    if (!block.autoplay || paused || count < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), 5000);
    return () => clearInterval(timer);
  }, [block.autoplay, paused, count]);
  if (!count) return null;
  const current = Math.min(index, count - 1);
  const go = (step) => setIndex((current + step + count) % count);
  return (
    <div className="blk-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      role="group" aria-roledescription="carousel" aria-label={block.title || "Slides"}>
      <div className="blk-carousel-track" style={{ transform: `translateX(-${current * 100}%)` }}>
        {block.items.map((item, i) => (
          <div className="blk-slide" key={i} inert={i !== current}>
            {item.image && <img src={mediaUrl(item.image)} alt={item.title || ""} loading="lazy" />}
            {(item.title || item.text) && <div className="blk-slide-caption">{item.title && <h3>{item.title}</h3>}{item.text && <p>{item.text}</p>}</div>}
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" className="blk-arrow is-left" onClick={() => go(-1)} aria-label="Previous slide"><ChevronLeft /></button>
          <button type="button" className="blk-arrow is-right" onClick={() => go(1)} aria-label="Next slide"><ChevronRight /></button>
          <div className="blk-dots">{block.items.map((_, i) => <button type="button" key={i} aria-label={`Slide ${i + 1}`} aria-current={i === current} onClick={() => setIndex(i)} />)}</div>
        </>
      )}
    </div>
  );
}

const Button = ({ label, to }) => (label && to ? <SmartLink to={to} className="blk-button">{label}</SmartLink> : null);

function Block({ block }) {
  const { type, title, items = [] } = block;
  const heading = title && !["heading", "banner", "split", "carousel"].includes(type) ? <h2 className="blk-title">{title}</h2> : null;
  if (type === "heading") { const Tag = block.level === 3 ? "h3" : "h2"; return <Tag className="blk-heading">{title || block.text}</Tag>; }
  if (type === "paragraph") return <div className="blk-text">{heading}<Paragraphs text={block.text} /></div>;
  if (type === "quote") return <blockquote className="blk-quote"><p><RichText text={block.text} /></p>{block.author && <cite>{block.author}</cite>}</blockquote>;
  if (type === "list") return <div className="blk-text">{heading}<ul>{String(block.text || "").split("\n").filter((l) => l.trim()).map((l, i) => <li key={i}><RichText text={l} /></li>)}</ul></div>;
  if (type === "image") {
    return block.image ? (
      <figure className={`blk-image is-${block.layout}`}><img src={mediaUrl(block.image)} alt={block.caption || ""} loading="lazy" />{block.caption && <figcaption>{block.caption}</figcaption>}</figure>
    ) : null;
  }
  if (type === "gallery") return <div>{heading}<div className="blk-gallery">{items.filter((i) => i.image).map((i, n) => <figure key={n}><img src={mediaUrl(i.image)} alt={i.caption || ""} loading="lazy" />{i.caption && <figcaption>{i.caption}</figcaption>}</figure>)}</div></div>;
  if (type === "video") return <Video block={block} />;
  if (type === "link") return <p className="blk-link">{block.layout === "center" ? <Button label={block.buttonLabel || block.url} to={block.url} /> : <SmartLink to={block.url}>{block.buttonLabel || block.url} <ExternalLink size={14} /></SmartLink>}</p>;
  if (type === "cards") {
    return (
      <div>{heading}
        <div className="blk-cards" style={{ "--columns": block.columns }}>
          {items.map((item, i) => (
            <article className="blk-card" key={i} style={{ "--delay": `${i * 80}ms` }}>
              {item.image && <img src={mediaUrl(item.image)} alt="" loading="lazy" />}
              <div>{item.title && <h3>{item.title}</h3>}<Paragraphs text={item.text} /><Button label={item.linkLabel} to={item.linkUrl} /></div>
            </article>
          ))}
        </div>
      </div>
    );
  }
  if (type === "accordion") return <div>{heading}<div className="blk-accordion">{items.map((item, i) => <details key={i}><summary>{item.title}<Plus size={18} aria-hidden="true" /></summary><div><Paragraphs text={item.text} /></div></details>)}</div></div>;
  if (type === "carousel") return <div>{title && <h2 className="blk-title">{title}</h2>}<Carousel block={block} /></div>;
  if (type === "stats") return <div>{heading}<div className="blk-stats">{items.map((item, i) => <div key={i}><strong>{item.value}</strong><span>{item.label || item.title}</span></div>)}</div></div>;
  if (type === "banner") {
    return (
      <div className="blk-banner" style={block.image ? { backgroundImage: `linear-gradient(rgba(20,12,50,.7), rgba(20,12,50,.7)), url("${encodeURI(mediaUrl(block.image))}")` } : undefined}>
        {title && <h2>{title}</h2>}<Paragraphs text={block.text} /><Button label={block.buttonLabel} to={block.buttonUrl} />
      </div>
    );
  }
  return (
    <div className={`blk-split ${block.layout === "right" ? "is-reversed" : ""}`}>
      {block.image && <img src={mediaUrl(block.image)} alt="" loading="lazy" />}
      <div>{title && <h2 className="blk-title">{title}</h2>}<Paragraphs text={block.text} /><Button label={block.buttonLabel} to={block.buttonUrl} /></div>
    </div>
  );
}

export function BlockList({ blocks = [] }) {
  return <div className="blk-list">{blocks.map((block) => <Block key={block.id} block={block} />)}</div>;
}

/** Fades or slides its content in the first time it scrolls into view. */
export function Animated({ kind = "rise", className = "", children }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(kind === "none" || !("IntersectionObserver" in window));
  useEffect(() => {
    if (shown || !ref.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setShown(true); observer.disconnect(); } }, { threshold: 0, rootMargin: "0px 0px -40px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown]);
  return <div ref={ref} className={`anim anim-${kind} ${shown ? "is-in" : ""} ${className}`}>{children}</div>;
}
