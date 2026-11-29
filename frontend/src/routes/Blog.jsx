/** The public blog: article list, article page and the home page preview. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, Heart, MessageCircle, Newspaper, Search, Share2, UserRound } from "lucide-react";
import { api, mediaUrl } from "../lib/api";
import { useSeo } from "../lib/seo";
import { Animated, BlockList } from "../components/Blocks";
import { ArticleEngagement } from "../components/ArticleEngagement";
import { LoadingState, PageHero } from "./Public";

const when = (value) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

const TOTALS = [["likes", "like", Heart], ["comments", "comment", MessageCircle], ["shares", "share", Share2]];

function CardTotals({ totals }) {
  return (
    <ul className="article-card-totals">
      {TOTALS.map(([key, word, Icon]) => {
        const count = totals?.[key] || 0;
        return <li key={key}><Icon size={15} aria-hidden="true" /> {count} {count === 1 ? word : `${word}s`}</li>;
      })}
    </ul>
  );
}

function ArticleCard({ article }) {
  return (
    <div className="col">
      <Link to={`/blog/${article._id}`} className="card h-100 article-card">
        <div className="article-card-media">{article.cover ? <img src={mediaUrl(article.cover)} alt="" loading="lazy" /> : <Newspaper size={40} aria-hidden="true" />}</div>
        <div className="card-body">
          <small><CalendarDays size={14} /> {when(article.publishedAt || article.createdAt)}</small>
          <h3>{article.title}</h3>
          {article.excerpt && <p>{article.excerpt}</p>}
          <span>Read more <ArrowRight size={15} /></span>
          <CardTotals totals={article.engagement} />
        </div>
      </Link>
    </div>
  );
}

export function ArticleGrid({ articles }) {
  return <div className="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-4">{articles.map((a) => <ArticleCard key={a._id} article={a} />)}</div>;
}

export function RecentArticles() {
  const [items, setItems] = useState([]);
  useEffect(() => { api("/blogs").then((x) => setItems((x.data || []).filter((a) => a.status === "published").slice(0, 3))).catch(() => {}); }, []);
  return (
    <section className="container py-5">
      <div className="section-row"><div><div className="eyebrow">BLOG</div><h2 className="section-title">Recent articles</h2></div><Link to="/blog">All articles <ArrowRight size={15} /></Link></div>
      {items.length ? <Animated><ArticleGrid articles={items} /></Animated> : <p className="text-muted">Articles from CUAITS will appear here soon.</p>}
    </section>
  );
}

export function BlogList() {
  useSeo({ title: "Blog", description: "Articles and stories from CUAITS." });
  const [items, setItems] = useState(null);
  const [query, setQuery] = useState("");
  useEffect(() => { api("/blogs").then((x) => setItems((x.data || []).filter((a) => a.status === "published"))).catch(() => setItems([])); }, []);
  const shown = (items || []).filter((a) => `${a.title} ${a.excerpt} ${a.author}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <main className="site-page">
      <PageHero title="Blog" eyebrow="STORIES AND ARTICLES"><p>News, ideas and guides from the CUAITS community.</p></PageHero>
      <section className="container page-section">
        <label className="table-search mb-4"><Search size={17} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search articles" aria-label="Search articles" /></label>
        {!items ? <LoadingState /> : shown.length ? <ArticleGrid articles={shown} /> : <p className="text-muted">No articles to show yet.</p>}
      </section>
    </main>
  );
}

export function BlogArticle() {
  const { id } = useParams();
  const [state, setState] = useState({ article: null, error: "" });
  useEffect(() => { api(`/blogs/${id}`).then((x) => setState({ article: x.data, error: "" })).catch(() => setState({ article: null, error: "This article was not found." })); }, [id]);
  const { article, error } = state;
  useSeo({ title: article?.title || "Article", description: article?.excerpt });
  return (
    <main className="site-page article-page">
      <div className="container">
        <Link to="/blog" className="detail-back"><ArrowLeft size={16} /> All articles</Link>
        {error ? <p>{error}</p> : !article ? <LoadingState /> : (
          <article className="article-body">
            <h1>{article.title}</h1>
            <p className="article-meta"><span><UserRound size={15} /> {article.author}</span><span><CalendarDays size={15} /> {when(article.publishedAt || article.createdAt)}</span></p>
            {article.cover && <img className="article-cover" src={mediaUrl(article.cover)} alt="" />}
            <BlockList blocks={article.blocks} />
          </article>
        )}
        {article?._id === id && article.status === "published" && <ArticleEngagement key={id} article={article} />}
      </div>
    </main>
  );
}
