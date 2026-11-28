import PushToggle from "./PushToggle";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FaBell } from "../lib/icons";
import { markAllRead, relativeTime, useNotifications } from "../lib/live";
import { getRole } from "../lib/session";

export const notificationsPath = () => (getRole() === "admin" ? "/admin/notifications" : "/dashboard/notifications");

export function NotificationBell() {
  const navigate = useNavigate();
  const boxRef = useRef(null);
  const [open, setOpen] = useState(false);
  const { items, unread } = useNotifications();

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event) => { if (!boxRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const openItem = (item) => {
    setOpen(false);
    navigate(`${notificationsPath()}/${item.id}`);
  };

  return (
    <div className="notif-bell" ref={boxRef}>
      <button type="button" className="icon-btn" aria-label={unread ? `${unread} unread notifications` : "Notifications"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <FaBell />
        {unread > 0 && <span className="notif-count">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="notif-dropdown" role="menu">
          <div className="notif-head">
            <strong>Notifications</strong>
            {unread > 0 && <button type="button" className="notif-mark" onClick={markAllRead}>Mark all read</button>}
          </div>
          {items.length === 0 ? (
            <div className="notif-empty">You have no notifications yet.</div>
          ) : (
            <div className="notif-list">
              {items.slice(0, 8).map((item) => (
                <button key={item.id} type="button" className={`notif-item ${item.read ? "is-read" : "is-unread"}`} onClick={() => openItem(item)}>
                  <span className="notif-tone notif-tone-info" />
                  <span className="notif-copy">
                    <strong>{item.title}</strong>
                    <small>{item.body}</small>
                    <em>{relativeTime(item.createdAt)}</em>
                  </span>
                </button>
              ))}
            </div>
          )}
          <PushToggle compact />
          <Link className="notif-all" to={notificationsPath()} onClick={() => setOpen(false)}>View all notifications</Link>
        </div>
      )}
    </div>
  );
}
