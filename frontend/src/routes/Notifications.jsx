import PushToggle from "../components/PushToggle";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FaArrowLeft, FaArrowRight, FaBell } from "../lib/icons";
import { api } from "../lib/api";
import { CHANGED_EVENT, markAllRead, relativeTime, useNotifications } from "../lib/live";
import { Badge, Button, EmptyState, PageHeader } from "../components/UI";
import { PageLoader } from "../components/Loaders";
import { notificationsPath } from "../components/NotificationBell";

export function NotificationsPage() {
  const navigate = useNavigate();
  const { items, unread, loading } = useNotifications();
  const [filter, setFilter] = useState("all");
  const visible = filter === "unread" ? items.filter((i) => !i.read) : items;
  return (
    <div>
      <PageHeader eyebrow="UPDATES" title="Notifications" description="Everything that has happened, updated live." action={unread > 0 ? <Button variant="outline" onClick={markAllRead}>Mark all read</Button> : null} />
      <PushToggle />
      <div className="chip-row">
        {["all", "unread"].map((key) => (
          <button key={key} type="button" className={`chip ${filter === key ? "is-active" : ""}`} onClick={() => setFilter(key)}>
            {key === "all" ? `All (${items.length})` : `Unread (${unread})`}
          </button>
        ))}
      </div>
      {loading ? <PageLoader label="Loading notifications…" /> : visible.length === 0 ? (
        <EmptyState icon={<FaBell />} title="Nothing here" description="New activity will appear as it happens." />
      ) : (
        <div className="notif-page-list">
          {visible.map((item) => (
            <button key={item.id} type="button" className={`notif-card ${item.read ? "" : "is-unread"}`} onClick={() => navigate(`${notificationsPath()}/${item.id}`)}>
              <span className="notif-card-icon"><FaBell /></span>
              <span className="notif-card-copy">
                <strong>{item.title}</strong>
                <small>{item.body}</small>
              </span>
              <em>{relativeTime(item.createdAt)}</em>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotificationDetail() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, item: null, error: "" });
  useEffect(() => {
    let alive = true;
    api(`/notifications/${id}`)
      .then((x) => {
        if (alive) setState({ loading: false, item: x.data, error: "" });
        window.dispatchEvent(new Event(CHANGED_EVENT));
      })
      .catch((err) => alive && setState({ loading: false, item: null, error: err.message }));
    return () => { alive = false; };
  }, [id]);

  const back = <Link to={notificationsPath()} className="ui-btn ui-btn-outline ui-btn-md"><FaArrowLeft /> <span>All notifications</span></Link>;
  if (state.loading) return <PageLoader />;
  if (!state.item) return <EmptyState icon={<FaBell />} title="Notification not found" description={state.error} action={back} />;
  const { item } = state;
  return (
    <div>
      <PageHeader eyebrow="NOTIFICATION" title={item.title} action={back} />
      <article className="notif-detail">
        <div className="notif-detail-meta">
          <Badge variant="info">{item.type.replace("-", " ")}</Badge>
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
        </div>
        <p>{item.body}</p>
        {item.href && <Link to={item.href} className="ui-btn ui-btn-primary ui-btn-md"><span>Open related page</span> <FaArrowRight /></Link>}
      </article>
    </div>
  );
}
