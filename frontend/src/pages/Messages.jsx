import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import BottomNav from "../components/BottomNav";
import Ph from "../components/Ph";
import Skel from "../components/Skel";
import { apiFetch } from "../utils/api";
import { useUser } from "../context/UserContext";
import { socket } from "../utils/socket";
import useFocusTrap from "../hooks/useFocusTrap";

// Issue type → supportRole mapping
const ISSUE_TYPES = [
  { label: "Technical issue", desc: "App bugs, login problems, broken features", role: "technical", icon: "fa-wrench" },
  { label: "Orders & Payments", desc: "Payment disputes, refunds, order status", role: "administrative", icon: "fa-credit-card" },
  { label: "Account help", desc: "Verification, seller approval, account access", role: "administrative", icon: "fa-user-shield" },
  { label: "Advertise on UMP", desc: "Sponsored posts, banners, promotional campaigns", role: "administrative", icon: "fa-bullhorn" },
];

function UMPContactPicker({ onSelect, onClose }) {
  const [step, setStep] = useState("pick"); // "pick" | "loading" | "error"
  const [error, setError] = useState("");
  const dialogRef = useFocusTrap(onClose);

  // If the user dismisses the modal while `choose` is still awaiting the network,
  // the request can resolve after unmount — without this guard it would call
  // onSelect() late and silently open a support thread the user never confirmed,
  // or set state on an unmounted component.
  const cancelledRef = useRef(false);
  useEffect(() => () => { cancelledRef.current = true; }, []);

  async function choose(issueType) {
    setStep("loading");
    try {
      const admins = await apiFetch(`/api/messages/support-team?role=${issueType.role}`);
      if (cancelledRef.current) return;
      const list = Array.isArray(admins) ? admins : [];
      if (list.length === 0) {
        setError(`No ${issueType.label} support admin is currently available. Please try again later.`);
        setStep("error");
        return;
      }
      // Pick randomly so load is spread across all admins assigned to this role
      const admin = list[Math.floor(Math.random() * list.length)];
      onSelect({ _id: admin._id, name: admin.name || "UMP Support", avatar: admin.avatar, issueType: issueType.label });
    } catch {
      if (cancelledRef.current) return;
      setError("Couldn't reach support. Please try again.");
      setStep("error");
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,.45)" }} onClick={onClose}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Contact UMP Support" tabIndex={-1} style={{ background: "var(--paper)", borderRadius: 16, width: "min(420px, 92vw)", overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,.25)", outline: "none" }} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{ background: "#1e293b", padding: "20px 20px 16px", display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <i className="fa-solid fa-shield-halved" style={{ color: "#f59e0b", fontSize: "1.4rem" }}></i>
              <span style={{ color: "#fff", fontWeight: 700, fontSize: "1.6rem" }}>Contact UMP Support</span>
            </div>
            <p style={{ color: "#94a3b8", fontSize: "1.2rem", margin: 0 }}>Choose the type of issue and we'll connect you with the right team.</p>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "1.6rem", padding: 0, lineHeight: 1, marginLeft: 12 }}>
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: "16px 20px 20px" }}>
          {step === "loading" && (
            <div style={{ textAlign: "center", padding: "24px 0", color: "var(--ink-3)" }}>
              <i className="fa-solid fa-circle-notch fa-spin" style={{ fontSize: "2rem" }}></i>
              <p style={{ marginTop: 10, fontSize: "1.3rem" }}>Finding the right admin…</p>
            </div>
          )}
          {step === "error" && (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <i className="fa-solid fa-triangle-exclamation" style={{ fontSize: "2rem", color: "#f59e0b", marginBottom: 10 }}></i>
              <p style={{ fontSize: "1.3rem", color: "var(--ink-2)", marginBottom: 16 }}>{error}</p>
              <button className="btn btn-ghost btn-sm" onClick={() => setStep("pick")}>Try again</button>
            </div>
          )}
          {step === "pick" && ISSUE_TYPES.map((t) => (
            <button
              key={t.label}
              onClick={() => choose(t)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "13px 14px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer", marginBottom: 10, textAlign: "left", transition: "border-color .12s" }}
              onMouseEnter={e => e.currentTarget.style.borderColor = "#f59e0b"}
              onMouseLeave={e => e.currentTarget.style.borderColor = "var(--line)"}
            >
              <div style={{ width: 40, height: 40, borderRadius: 10, background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <i className={`fa-solid ${t.icon}`} style={{ color: "#f59e0b", fontSize: "1.3rem" }}></i>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1.35rem", color: "var(--ink-1)", marginBottom: 2 }}>{t.label}</div>
                <div style={{ fontSize: "1.15rem", color: "var(--ink-3)" }}>{t.desc}</div>
              </div>
              <i className="fa-solid fa-chevron-right" style={{ marginLeft: "auto", color: "var(--ink-4)", fontSize: "1rem" }}></i>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function getAvatarUrl(avatar) {
  if (!avatar) return null;
  if (typeof avatar === "string") return avatar;
  return avatar.url || null;
}

function Avatar({ avatar, name, size = 44 }) {
  const url = getAvatarUrl(avatar);
  const initial = (name || "U")[0].toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {url
        ? <img src={url} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : <Ph kind="portrait-3" label={initial} />}
    </div>
  );
}

// Shield badge shown next to admin names
function AdminBadge({ small = false }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 3,
      background: "#1e293b", color: "#f59e0b",
      borderRadius: 4, padding: small ? "1px 5px" : "2px 7px",
      fontSize: small ? "1rem" : "1.1rem", fontWeight: 700,
      flexShrink: 0, letterSpacing: "0.01em",
    }}>
      <i className="fa-solid fa-shield-halved" style={{ fontSize: small ? "0.85rem" : "0.95rem" }}></i>
      {small ? "Admin" : "UMP Admin"}
    </span>
  );
}

export default function Messages() {
  const navigate = useNavigate();
  const { user } = useUser();
  const [searchParams] = useSearchParams();
  const withId   = searchParams.get("with");
  const withName = searchParams.get("name") || "Seller";

  const [convos, setConvos]           = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [authError, setAuthError]     = useState(false);
  const [search, setSearch]           = useState("");
  const [filter, setFilter]           = useState("All");
  const [showPicker, setShowPicker]   = useState(false);
  const [activeThread, setActiveThread] = useState(
    withId ? { receiverId: withId, otherUser: { _id: withId, name: withName } } : null
  );

  function loadConvos() {
    setLoadingList(true);
    setAuthError(false);
    apiFetch("/api/messages/conversations")
      .then((d) => {
        const list = Array.isArray(d) ? d : (d.conversations || []);
        setConvos(list);
        list.forEach((c) => {
          if ((c.unreadCount || 0) > 0) {
            const otherId = c.conversationWith || c._id;
            apiFetch(`/api/messages/conversation/${otherId}/read`, { method: "PUT" }).catch(() => {});
          }
        });
      })
      .catch((err) => { if (err?.status === 401) setAuthError(true); })
      .finally(() => setLoadingList(false));
  }

  useEffect(() => { loadConvos(); }, []);

  // Update sidebar conversation list when a new message arrives so the preview
  // and unread badge stay current without a full page refresh.
  useEffect(() => {
    function onNewMessage(msg) {
      const myId     = user?._id?.toString();
      const senderId = typeof msg.sender === "object" ? msg.sender?._id?.toString() : msg.sender?.toString();
      const otherId  = senderId === myId
        ? (typeof msg.receiver === "object" ? msg.receiver?._id?.toString() : msg.receiver?.toString())
        : senderId;
      if (!otherId) return;

      const isActiveThread = activeThread?.receiverId?.toString() === otherId;
      const preview = msg.text || (msg.attachments?.length ? "📎 Attachment" : "");
      const unreadDelta = isActiveThread || senderId === myId ? 0 : 1;

      setConvos((prev) => {
        const exists = prev.some((c) => (c.conversationWith?.toString() || c._id?.toString()) === otherId);
        if (exists) {
          return prev.map((c) => {
            const cId = c.conversationWith?.toString() || c._id?.toString();
            if (cId !== otherId) return c;
            return { ...c, latestMessage: preview, unreadCount: (c.unreadCount || 0) + unreadDelta };
          });
        }
        // First message in a new conversation — build a minimal sidebar entry from the payload.
        // The sender/receiver fields are populated objects when coming from the HTTP route.
        const otherUser = senderId === myId
          ? (typeof msg.receiver === "object" ? msg.receiver : null)
          : (typeof msg.sender   === "object" ? msg.sender   : null);
        if (!otherUser) return prev; // can't build entry without populated user data
        return [{
          conversationWith: otherId,
          _id: otherId,
          name: otherUser.name,
          avatar: otherUser.avatar,
          roles: otherUser.roles || (otherUser.role ? [otherUser.role] : []),
          latestMessage: preview,
          unreadCount: unreadDelta,
        }, ...prev];
      });
    }
    socket.on("new_message", onNewMessage);
    return () => socket.off("new_message", onNewMessage);
  }, [user, activeThread]);

  // Auto-open support picker when arriving from the "Advertise on UMP" banner
  useEffect(() => {
    if (searchParams.get("advertise") === "1") setShowPicker(true);
  }, [searchParams]);

  function openThread(convo) {
    const receiverId = convo.receiverId || convo.conversationWith || convo._id;
    const otherUser  = convo.otherUser  || { _id: receiverId, name: convo.name, avatar: convo.avatar, roles: convo.roles };
    setActiveThread({ ...convo, receiverId, otherUser });
    // Immediately clear the unread badge in the sidebar
    if ((convo.unreadCount || 0) > 0) {
      setConvos((prev) =>
        prev.map((c) => {
          const cId = c.conversationWith?.toString() || c._id?.toString();
          return cId === receiverId.toString() ? { ...c, unreadCount: 0 } : c;
        })
      );
      apiFetch(`/api/messages/conversation/${receiverId}/read`, { method: "PUT" }).catch(() => {});
    }
  }

  const filtered = convos.filter((c) => {
    const name = c.name || c.otherUser?.name || "";
    if (search) return name.toLowerCase().includes(search.toLowerCase());
    if (filter === "Unread") return (c.unreadCount || 0) > 0;
    return true;
  });

  return (
    <div className={`msg-layout${activeThread ? " view-thread" : ""}`}>
      <Navbar />

      <div className="msg-body">
        {/* ── Left sidebar ── */}
        <div className="msg-sidebar">
          <div style={{ padding: "16px 16px 10px", flexShrink: 0, borderBottom: "1px solid var(--line)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h2 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.02em", margin: 0 }}>Messages</h2>
            </div>
            <div className="search-wrap">
              <i className="fas fa-magnifying-glass search-icon" />
              <input
                className="input"
                placeholder="Search conversations…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ height: 38, padding: "8px 12px 8px 38px", fontSize: "1.35rem" }}
              />
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
              {["All", "Unread"].map((f) => (
                <span
                  key={f}
                  className={`chip${filter === f ? " active" : ""}`}
                  style={{ cursor: "pointer", fontSize: "1.2rem", padding: "4px 12px" }}
                  onClick={() => setFilter(f)}
                >{f}</span>
              ))}
            </div>
          </div>

          {/* Pinned UMP Team contact */}
          <button
            onClick={() => setShowPicker(true)}
            style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "rgba(30,41,59,.05)", border: "none", borderBottom: "2px solid rgba(245,158,11,.25)", cursor: "pointer", textAlign: "left" }}
          >
            <div style={{ width: 48, height: 48, borderRadius: "50%", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, position: "relative" }}>
              <i className="fa-solid fa-shield-halved" style={{ color: "#f59e0b", fontSize: "1.5rem" }}></i>
              <span style={{ position: "absolute", bottom: -1, right: -1, width: 13, height: 13, borderRadius: "50%", background: "#22c55e", border: "2px solid var(--paper)" }}></span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                <strong style={{ fontSize: "1.4rem", fontWeight: 700, color: "var(--ink-1)" }}>UMP Team</strong>
                <span style={{ background: "#1e293b", color: "#f59e0b", borderRadius: 4, padding: "1px 6px", fontSize: "1rem", fontWeight: 700 }}>Support</span>
              </div>
              <span style={{ fontSize: "1.2rem", color: "var(--ink-3)" }}>Get help from our support team</span>
            </div>
            <i className="fa-solid fa-chevron-right" style={{ color: "var(--ink-4)", fontSize: "1rem" }}></i>
          </button>

          <div className="msg-sidebar-scroll">
            {loadingList ? (
              <div style={{ display: "flex", flexDirection: "column" }}>
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, borderBottom: "1px solid var(--line)" }}>
                    <Skel.Circle size={48} />
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 7 }}>
                      <Skel.Line w="55%" h={13} />
                      <Skel.Line w="80%" h={11} />
                    </div>
                    <Skel w={36} h={11} r={4} style={{ flexShrink: 0 }} />
                  </div>
                ))}
              </div>
            ) : authError ? (
              <div style={{ padding: "40px 16px", textAlign: "center" }}>
                <i className="fas fa-lock" style={{ fontSize: "2.8rem", color: "var(--ink-4)", marginBottom: 12 }} />
                {user ? (
                  <>
                    <p style={{ fontSize: "1.4rem", color: "var(--ink-2)", marginBottom: 8 }}>Session expired</p>
                    <p style={{ fontSize: "1.2rem", color: "var(--ink-3)", marginBottom: 16 }}>Your session timed out. Sign in again to continue.</p>
                    <button className="btn btn-primary btn-sm" onClick={() => navigate("/login")}>Sign in again</button>
                  </>
                ) : (
                  <>
                    <p style={{ fontSize: "1.4rem", color: "var(--ink-2)", marginBottom: 16 }}>Sign in to view messages</p>
                    <button className="btn btn-primary btn-sm" onClick={() => navigate("/login")}>Sign in</button>
                  </>
                )}
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ padding: "40px 16px", textAlign: "center" }}>
                <i className="fas fa-comments" style={{ fontSize: "2.8rem", color: "var(--ink-4)", marginBottom: 12 }} />
                <p style={{ fontSize: "1.4rem", color: "var(--ink-2)" }}>No conversations yet</p>
              </div>
            ) : (
              filtered.map((c) => {
                const name     = c.name || c.otherUser?.name || "User";
                const preview  = c.latestMessage || c.lastMessage || "";
                const time     = c.latestCreatedAt || c.lastMessageTime
                  ? formatTime(c.latestCreatedAt || c.lastMessageTime)
                  : "";
                const unread   = c.unreadCount || 0;
                const key      = c.conversationWith?.toString() || c._id?.toString();
                const isActive = activeThread?.receiverId?.toString() === (c.conversationWith?.toString() || c._id?.toString());
                const isAdmin  = Array.isArray(c.roles) && c.roles.includes("admin");

                return (
                  <button
                    key={key}
                    onClick={() => openThread(c)}
                    className={`msg-convo-item${isActive ? " active" : ""}`}
                    style={{
                      width: "100%", padding: "12px 16px", display: "flex", alignItems: "center", gap: 12,
                      background: isAdmin && !isActive ? "rgba(30,41,59,.04)" : "transparent",
                      border: "none", borderBottom: "1px solid var(--line)", cursor: "pointer", textAlign: "left", transition: "background .12s",
                    }}
                  >
                    <div style={{ position: "relative" }}>
                      <Avatar avatar={c.avatar || c.otherUser?.avatar} name={name} size={48} />
                      {isAdmin && (
                        <span style={{
                          position: "absolute", bottom: -2, right: -2,
                          width: 16, height: 16, borderRadius: "50%",
                          background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center",
                          border: "2px solid var(--paper)",
                        }}>
                          <i className="fa-solid fa-shield-halved" style={{ fontSize: "0.65rem", color: "#f59e0b" }}></i>
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3, gap: 6 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <strong style={{ fontSize: "1.4rem", fontWeight: unread ? 700 : 600, color: "var(--ink-1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</strong>
                          {isAdmin && <AdminBadge small />}
                        </div>
                        <span style={{ fontSize: "1.1rem", color: unread ? "var(--accent)" : "var(--ink-3)", fontWeight: unread ? 700 : 400, flexShrink: 0 }}>{time}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: "1.25rem", color: unread ? "var(--ink-2)" : "var(--ink-3)", fontWeight: unread ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {isAdmin && c.isAdminLastMessage && <i className="fa-solid fa-shield-halved" style={{ marginRight: 4, fontSize: "1rem", color: "#f59e0b" }}></i>}
                          {preview || "No messages yet"}
                        </span>
                        {unread > 0 && (
                          <span style={{ background: isAdmin ? "#1e293b" : "var(--accent)", color: isAdmin ? "#f59e0b" : "#fff", minWidth: 20, height: 20, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "1rem", fontWeight: 700, flexShrink: 0 }}>{unread}</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <BottomNav />
        </div>

        {/* ── Right panel ── */}
        <div className="msg-panel">
          {activeThread
            ? <MsgThread convo={activeThread} onBack={() => setActiveThread(null)} />
            : <EmptyPanel />}
        </div>
      </div>

      {showPicker && (
        <UMPContactPicker
          onClose={() => setShowPicker(false)}
          onSelect={(admin) => {
            setShowPicker(false);
            setActiveThread({
              receiverId: admin._id,
              otherUser: {
                _id:    admin._id,
                name:   admin.name,
                avatar: admin.avatar,
                roles:  ["admin"],
              },
            });
          }}
        />
      )}
    </div>
  );
}

// ─── Book at negotiated rate button (buyer / service) ────────────────────────
function BookAtNegotiatedRateButton({ meta }) {
  const navigate = useNavigate();
  const fmt = (n) => "₦" + Number(n).toLocaleString("en-NG");
  return (
    <button
      onClick={() => navigate(`/services/${meta.itemId}`, { state: { negotiationId: meta.negotiationId, negotiatedRate: meta.proposedPrice } })}
      style={{
        width: "100%", padding: "9px 0", borderRadius: 8,
        background: "var(--accent)", color: "#fff",
        border: "none", cursor: "pointer",
        fontSize: "1.25rem", fontWeight: 700, fontFamily: "var(--font-sans)",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      }}
    >
      <i className="fas fa-calendar-check" /> Book at {fmt(meta.proposedPrice)}
    </button>
  );
}

// ─── Negotiation card rendered inside a chat bubble ───────────────────────────
function NegotiationCard({ msg, iAmSeller, onRespond, onApply }) {
  const meta = msg.meta || {};
  const [acting, setActing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [appliedLocally, setAppliedLocally] = useState(false);
  const [cardError, setCardError] = useState("");
  const [counterMode, setCounterMode] = useState(false);
  const [counterInput, setCounterInput] = useState("");
  const status = msg._negotiationStatus || meta.status || "pending";

  const fmt = (n) => "₦" + Number(n).toLocaleString("en-NG");

  const statusColor = status === "accepted" ? "#16a34a"
    : status === "rejected" ? "#ef4444"
    : status === "countered" ? "#f97316"
    : "#f59e0b";
  const statusLabel = status === "accepted" ? "Accepted"
    : status === "rejected" ? "Rejected"
    : status === "countered" ? "Counter offer"
    : "Pending";
  const statusIcon = status === "accepted" ? "fa-check-circle"
    : status === "rejected" ? "fa-times-circle"
    : status === "countered" ? "fa-arrows-left-right"
    : "fa-clock";

  async function respond(action, counterPrice) {
    if (acting) return;
    setActing(true);
    setCardError("");
    try {
      await onRespond(msg.negotiationId, action, counterPrice);
      if (action === "counter") {
        setCounterMode(false);
        setCounterInput("");
      }
    } catch (err) {
      setCardError(err?.body?.message || err?.message || "Action failed. Try again.");
    } finally {
      setActing(false);
    }
  }

  async function applyPrice() {
    if (applying || appliedLocally || meta._applied) return;
    setAppliedLocally(true); // disable instantly; revert only on error
    setApplying(true);
    setCardError("");
    try {
      await onApply(msg.negotiationId);
    } catch (err) {
      setAppliedLocally(false);
      setCardError(err?.body?.message || err?.message || "Could not apply price. Try again.");
    } finally {
      setApplying(false);
    }
  }

  const counterVal = Number(counterInput);
  const counterValid = counterVal > meta.proposedPrice && counterVal < meta.originalPrice;

  return (
    <div style={{
      background: "var(--white)", border: "1px solid var(--line)", borderRadius: 14,
      overflow: "hidden", minWidth: 240, maxWidth: 320,
    }}>
      {/* Item preview */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 12px 10px" }}>
        {meta.itemImage ? (
          <img src={meta.itemImage} alt={meta.itemName} style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
        ) : (
          <div style={{ width: 44, height: 44, borderRadius: 8, background: "var(--surface)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <i className="fas fa-box" style={{ color: "var(--ink-4)" }} />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: "1.25rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ink-1)" }}>
            {meta.itemName}
          </div>
          <div style={{ fontSize: "1.1rem", color: "var(--ink-3)" }}>
            {meta.itemType === "Service" ? "Service" : "Product"}
          </div>
        </div>
      </div>

      {/* Price comparison */}
      <div style={{ padding: "0 12px 10px", display: "flex", gap: 12, alignItems: "center" }}>
        <div>
          <div style={{ fontSize: "1.05rem", color: "var(--ink-4)", marginBottom: 1 }}>Listed price</div>
          <div style={{ fontSize: "1.3rem", fontWeight: 600, color: "var(--ink-2)", textDecoration: "line-through" }}>{fmt(meta.originalPrice)}</div>
        </div>
        <i className="fas fa-arrow-right" style={{ color: "var(--ink-4)", fontSize: "1rem" }} />
        <div>
          <div style={{ fontSize: "1.05rem", color: "var(--ink-4)", marginBottom: 1 }}>
            {meta.isCounter ? "Counter offer" : "Offer"}
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--accent)" }}>
            {fmt(meta.isCounter ? meta.counterPrice : meta.proposedPrice)}
          </div>
          {meta.isCounter && (
            <div style={{ fontSize: "1rem", color: "var(--ink-4)" }}>
              Buyer offered {fmt(meta.proposedPrice)}
            </div>
          )}
        </div>
      </div>

      {/* Status badge */}
      <div style={{ padding: "6px 12px", background: "var(--surface)", display: "flex", alignItems: "center", gap: 6 }}>
        <i className={`fas ${statusIcon}`} style={{ color: statusColor, fontSize: "1rem" }} />
        <span style={{ fontSize: "1.1rem", fontWeight: 700, color: statusColor }}>{statusLabel}</span>
      </div>

      {/* Seller actions — Reject / Counter / Accept on the initiating card while pending */}
      {iAmSeller && !meta.isResponse && status === "pending" && !counterMode && (
        <div style={{ display: "flex", gap: 0, borderTop: "1px solid var(--line)" }}>
          <button
            onClick={() => respond("reject")}
            disabled={acting}
            style={{ flex: 1, padding: "10px 0", background: "none", border: "none", borderRight: "1px solid var(--line)", cursor: acting ? "default" : "pointer", fontSize: "1.2rem", fontWeight: 700, color: "#ef4444", fontFamily: "var(--font-sans)" }}
          >
            {acting ? <i className="fas fa-spinner fa-spin" /> : "Reject"}
          </button>
          <button
            onClick={() => setCounterMode(true)}
            disabled={acting}
            style={{ flex: 1, padding: "10px 0", background: "none", border: "none", borderRight: "1px solid var(--line)", cursor: acting ? "default" : "pointer", fontSize: "1.2rem", fontWeight: 700, color: "var(--accent)", fontFamily: "var(--font-sans)" }}
          >
            Counter
          </button>
          <button
            onClick={() => respond("accept")}
            disabled={acting}
            style={{ flex: 1, padding: "10px 0", background: "none", border: "none", cursor: acting ? "default" : "pointer", fontSize: "1.2rem", fontWeight: 700, color: "#16a34a", fontFamily: "var(--font-sans)" }}
          >
            {acting ? <i className="fas fa-spinner fa-spin" /> : "Accept"}
          </button>
        </div>
      )}

      {/* Counter price input — shown when seller clicks Counter */}
      {iAmSeller && !meta.isResponse && status === "pending" && counterMode && (
        <div style={{ padding: "10px 12px", borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: "1.15rem", fontWeight: 600, color: "var(--ink-2)", marginBottom: 6 }}>Your counter offer</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <div style={{ position: "relative", flex: 1 }}>
              <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: "1.3rem", fontWeight: 700, color: "var(--ink-2)", pointerEvents: "none" }}>₦</span>
              <input
                type="number"
                min="1"
                step="1"
                className="input"
                style={{ paddingLeft: 26, fontSize: "1.3rem", fontWeight: 700, height: 38 }}
                placeholder={(meta.proposedPrice + 1).toString()}
                value={counterInput}
                onChange={(e) => { setCounterInput(e.target.value); setCardError(""); }}
                autoFocus
              />
            </div>
            <button
              onClick={() => respond("counter", counterVal)}
              disabled={acting || !counterInput || !counterValid}
              style={{ padding: "8px 12px", background: counterValid ? "var(--accent)" : "var(--surface)", color: counterValid ? "#fff" : "var(--ink-3)", border: "none", borderRadius: 8, cursor: counterValid && !acting ? "pointer" : "default", fontSize: "1.2rem", fontWeight: 700, fontFamily: "var(--font-sans)", whiteSpace: "nowrap" }}
            >
              {acting ? <i className="fas fa-spinner fa-spin" /> : "Send"}
            </button>
            <button
              onClick={() => { setCounterMode(false); setCounterInput(""); setCardError(""); }}
              style={{ padding: "8px 10px", background: "none", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer", fontSize: "1.15rem", color: "var(--ink-3)", fontFamily: "var(--font-sans)" }}
            >
              ✕
            </button>
          </div>
          {counterInput && !counterValid && (
            <p style={{ fontSize: "1.05rem", color: "#ef4444", marginTop: 4, marginBottom: 0 }}>
              Must be between {fmt(meta.proposedPrice)} and {fmt(meta.originalPrice)}
            </p>
          )}
        </div>
      )}

      {/* Buyer counter-response — Accept or Reject the seller's counter offer */}
      {!iAmSeller && meta.isResponse && meta.isCounter && status === "countered" && (
        <div style={{ display: "flex", gap: 0, borderTop: "1px solid var(--line)" }}>
          <button
            onClick={() => respond("reject")}
            disabled={acting}
            style={{ flex: 1, padding: "10px 0", background: "none", border: "none", borderRight: "1px solid var(--line)", cursor: acting ? "default" : "pointer", fontSize: "1.25rem", fontWeight: 700, color: "#ef4444", fontFamily: "var(--font-sans)" }}
          >
            {acting ? <i className="fas fa-spinner fa-spin" /> : "Decline"}
          </button>
          <button
            onClick={() => respond("accept")}
            disabled={acting}
            style={{ flex: 1, padding: "10px 0", background: "none", border: "none", cursor: acting ? "default" : "pointer", fontSize: "1.25rem", fontWeight: 700, color: "#16a34a", fontFamily: "var(--font-sans)" }}
          >
            {acting ? <i className="fas fa-spinner fa-spin" /> : "Accept"}
          </button>
        </div>
      )}

      {/* Apply-to-cart button — seller sees this on the response card after accepting a Product negotiation */}
      {iAmSeller && meta.isResponse && meta.canApply && meta.itemType === "Product" && (
        <div style={{ padding: "10px 12px", borderTop: "1px solid var(--line)" }}>
          {(() => {
            const done = meta._applied || appliedLocally;
            return (
              <button
                onClick={applyPrice}
                disabled={applying || done}
                style={{
                  width: "100%", padding: "9px 0", borderRadius: 8,
                  background: applying || done ? "var(--surface)" : "var(--accent)",
                  color: applying || done ? "var(--ink-3)" : "#fff",
                  border: "none", cursor: applying || done ? "default" : "pointer",
                  fontSize: "1.25rem", fontWeight: 700, fontFamily: "var(--font-sans)",
                }}
              >
                {applying
                  ? <><i className="fas fa-spinner fa-spin" /> Applying…</>
                  : done
                  ? <><i className="fas fa-check" /> Price applied to cart</>
                  : <><i className="fas fa-cart-plus" /> Apply price to buyer's cart</>}
              </button>
            );
          })()}
        </div>
      )}

      {/* Book-at-negotiated-rate button — buyer sees this on the response card after a Service negotiation is accepted */}
      {!iAmSeller && meta.isResponse && meta.canApply && meta.itemType === "Service" && !meta._applied && (
        <div style={{ padding: "10px 12px", borderTop: "1px solid var(--line)" }}>
          <BookAtNegotiatedRateButton meta={meta} />
        </div>
      )}
      {!iAmSeller && meta.isResponse && meta.itemType === "Service" && meta._applied && (
        <div style={{ padding: "8px 12px 10px", borderTop: "1px solid var(--line)", fontSize: "1.15rem", color: "#16a34a", display: "flex", alignItems: "center", gap: 5 }}>
          <i className="fas fa-check-circle" /> Booked at negotiated rate
        </div>
      )}

      {cardError && (
        <div style={{ padding: "6px 12px 10px", fontSize: "1.1rem", color: "#ef4444", display: "flex", alignItems: "center", gap: 5 }}>
          <i className="fas fa-circle-exclamation" style={{ fontSize: "0.9rem" }} /> {cardError}
        </div>
      )}
    </div>
  );
}

// Compare calendar dates (midnight-to-midnight), not elapsed milliseconds.
// Math.floor((now - d) / 86400000) counts 24h blocks, so a message from
// 11:58 PM yesterday reads as diffDays=0 ("today") at 00:02 AM — wrong.
function calendarDayDiff(iso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const msgDay = new Date(iso);
  msgDay.setHours(0, 0, 0, 0);
  return Math.round((today - msgDay) / 86400000);
}

function formatTime(iso) {
  const d = new Date(iso);
  const diffDays = calendarDayDiff(iso);
  if (diffDays === 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// Timestamp shown inside each message bubble — always includes the time;
// adds date context when the message is not from today.
function formatMessageTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const diffDays = calendarDayDiff(iso);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 0) return time;
  if (diffDays === 1) return `Yesterday ${time}`;
  if (diffDays < 7) return `${d.toLocaleDateString([], { weekday: "short" })} ${time}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric", year: diffDays > 365 ? "numeric" : undefined })} ${time}`;
}

// Label shown in the date-separator row between messages from different calendar days.
function formatDateSeparator(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const diffDays = calendarDayDiff(iso);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: "long" });
  return d.toLocaleDateString([], { month: "long", day: "numeric", year: diffDays > 365 ? "numeric" : undefined });
}

function EmptyPanel() {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, background: "var(--surface)", color: "var(--ink-3)" }}>
      <div style={{ width: 80, height: 80, borderRadius: "50%", background: "var(--line)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "3rem" }}>
        <i className="fas fa-comments" />
      </div>
      <div style={{ textAlign: "center" }}>
        <p style={{ fontSize: "1.6rem", fontWeight: 700, color: "var(--ink-2)", margin: "0 0 4px" }}>Your messages</p>
        <p style={{ fontSize: "1.3rem", margin: 0 }}>Select a conversation to start chatting</p>
      </div>
    </div>
  );
}

function MsgThread({ convo, onBack }) {
  const navigate   = useNavigate();
  const { user }   = useUser();
  const [messages, setMessages]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [text, setText]           = useState("");
  const [sending, setSending]     = useState(false);
  const [authError, setAuthError] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  const other      = convo?.otherUser || {};
  const receiverId = convo?.receiverId || convo?.conversationWith || other._id;
  const otherIsAdmin = other.roles?.includes("admin") ?? convo?.roles?.includes("admin") ?? false;
  const iAmAdmin     = user?.roles?.includes("admin") ?? false;

  const mapMessage = useCallback((m) => {
    const senderId = typeof m.sender === "object" ? m.sender?._id?.toString() : m.sender?.toString();
    const isAdminMsg = m.isAdminMessage || m.sender?.roles?.includes("admin");
    return { ...m, isOwn: senderId !== receiverId?.toString(), isAdminMessage: !!isAdminMsg };
  }, [receiverId]);

  useEffect(() => {
    if (!receiverId) { setLoading(false); return; }
    setLoading(true);
    setMessages([]);
    apiFetch(`/api/messages/user?conversationWith=${receiverId}`)
      .then((d) => {
        const raw    = Array.isArray(d) ? d : (d.messages || []);
        const sorted = [...raw].reverse();
        setMessages(sorted.map(mapMessage));
        apiFetch(`/api/messages/conversation/${receiverId}/read`, { method: "PUT" }).catch(() => {});
      })
      .catch((err) => { if (err?.status === 401) setAuthError(true); })
      .finally(() => setLoading(false));
  }, [receiverId, mapMessage]);

  // Listen for real-time negotiation status changes
  useEffect(() => {
    function onNegotiationUpdate({ negotiationId, status }) {
      setMessages((prev) =>
        prev.map((m) =>
          m.negotiationId?.toString() === negotiationId?.toString()
            ? { ...m, _negotiationStatus: status }
            : m
        )
      );
    }
    socket.on("negotiation_update", onNegotiationUpdate);
    return () => socket.off("negotiation_update", onNegotiationUpdate);
  }, []);

  // Listen for incoming real-time messages from the OTHER person in this thread.
  // We deliberately skip messages where we are the sender — those are already
  // added optimistically in send(), so processing them here would duplicate them.
  useEffect(() => {
    function onNewMessage(msg) {
      const senderId = typeof msg.sender === "object" ? msg.sender?._id?.toString() : msg.sender?.toString();
      const myId     = user?._id?.toString();
      if (senderId === myId) return;                        // own message — skip
      if (senderId !== receiverId?.toString()) return;      // different thread — skip
      setMessages((prev) => {
        const exists = prev.some((m) => m._id === msg._id);
        if (exists) return prev;
        return [...prev, mapMessage(msg)];
      });
    }
    socket.on("new_message", onNewMessage);
    return () => socket.off("new_message", onNewMessage);
  }, [receiverId, mapMessage, user]);

  // Live-update delivered/seen checkmarks as the other person receives/reads our messages.
  useEffect(() => {
    function onStatusUpdate({ messageIds, deliveredAt, isRead }) {
      const idSet = new Set((messageIds || []).map((id) => id.toString()));
      setMessages((prev) =>
        prev.map((m) =>
          idSet.has(m._id?.toString())
            ? { ...m, deliveredAt: deliveredAt || m.deliveredAt, isRead: isRead || m.isRead }
            : m
        )
      );
    }
    socket.on("message_status_update", onStatusUpdate);
    return () => socket.off("message_status_update", onStatusUpdate);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleNegotiationRespond(negotiationId, action, counterPrice) {
    await apiFetch(`/api/negotiations/${negotiationId}/respond`, {
      method: "PUT",
      body: action === "counter" ? { action, counterPrice } : { action },
    });
    const newStatus = action === "accept" ? "accepted" : action === "reject" ? "rejected" : "countered";
    setMessages((prev) =>
      prev.map((m) =>
        m.negotiationId?.toString() === negotiationId?.toString()
          ? { ...m, _negotiationStatus: newStatus }
          : m
      )
    );
  }

  async function handleApplyPrice(negotiationId) {
    await apiFetch(`/api/negotiations/${negotiationId}/apply`, { method: "PUT" });
    setMessages((prev) =>
      prev.map((m) =>
        m.negotiationId?.toString() === negotiationId?.toString()
          ? { ...m, meta: { ...(m.meta || {}), _applied: true } }
          : m
      )
    );
  }

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    const draft = text.trim();
    const replyToId = replyingTo?._id;
    const optimisticId = `opt_${Date.now()}`;
    const optimistic = {
      _id: optimisticId,
      text: draft,
      isOwn: true,
      isAdminMessage: iAmAdmin,
      createdAt: new Date().toISOString(),
      replyTo: replyingTo ? { _id: replyingTo._id, text: replyingTo.text, isOwn: replyingTo.isOwn } : null,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    setReplyingTo(null);
    if (inputRef.current) inputRef.current.style.height = "auto"; // collapse the grown textarea back to one line
    setSending(true);
    try {
      const res = await apiFetch("/api/messages/send", {
        method: "POST",
        body: { receiver: receiverId, text: draft, ...(replyToId && { replyTo: replyToId }) },
      });
      const real = res?.message;
      if (real?._id) {
        setMessages((prev) => prev.map((m) => (m._id === optimisticId ? { ...mapMessage(real), isOwn: true } : m)));
      }
    } catch (err) {
      if (err?.status === 401) setAuthError(true);
    } finally {
      setSending(false);
    }
  }

  function replyLabelFor(replyTo) {
    if (!replyTo) return null;
    if (typeof replyTo.isOwn === "boolean") return replyTo.isOwn ? "You" : (other.name || "them");
    const senderId = typeof replyTo.sender === "object" ? replyTo.sender?._id?.toString() : replyTo.sender?.toString();
    const isOwn = !!senderId && senderId !== receiverId?.toString();
    return isOwn ? "You" : (other.name || "them");
  }

  function scrollToMessage(id) {
    const el = document.getElementById(`msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.style.background = "rgba(249,115,22,.12)";
      setTimeout(() => { el.style.background = ""; }, 900);
    }
  }

  if (authError) return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>
      <i className="fas fa-lock" style={{ fontSize: "3rem", color: "var(--ink-4)" }} />
      <p style={{ fontSize: "1.5rem", color: "var(--ink-2)", textAlign: "center" }}>Session expired — please sign in again</p>
      <button className="btn btn-primary" onClick={() => navigate("/login")}>Sign in again</button>
      <button className="btn btn-ghost" onClick={onBack}>Go back</button>
    </div>
  );

  const hasText = text.trim().length > 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, height: "100%", overflow: "hidden" }}>

      {/* ── Thread header ── */}
      <div className={`msg-thread-header${otherIsAdmin ? "" : " light"}`}
        style={{ background: otherIsAdmin ? "#0f172a" : "var(--paper)" }}>

        {/* Back — mobile only */}
        <button
          className={`msg-back-btn mob-only${otherIsAdmin ? " dark" : " light"}`}
          onClick={onBack}
          aria-label="Back to conversations"
        >
          <i className="fas fa-chevron-left" style={{ fontSize: "1.15rem" }} />
        </button>

        {/* Avatar with admin dot */}
        <div style={{ position: "relative", flexShrink: 0 }}>
          <Avatar avatar={other.avatar} name={other.name} size={38} />
          {otherIsAdmin && (
            <span style={{
              position: "absolute", bottom: -1, right: -1,
              width: 14, height: 14, borderRadius: "50%",
              background: "#f59e0b",
              display: "flex", alignItems: "center", justifyContent: "center",
              border: "2px solid #0f172a",
            }}>
              <i className="fa-solid fa-shield-halved" style={{ fontSize: "0.55rem", color: "#0f172a" }} />
            </span>
          )}
        </div>

        {/* Name + subtitle */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 1 }}>
            <strong style={{
              fontSize: "1.45rem", lineHeight: 1.2,
              color: otherIsAdmin ? "#f1f5f9" : "var(--ink-1)",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {other.name || "User"}
            </strong>
            {otherIsAdmin && (
              <span style={{
                background: "rgba(245,158,11,.2)", color: "#f59e0b",
                borderRadius: 4, padding: "1px 5px",
                fontSize: "0.95rem", fontWeight: 700, flexShrink: 0,
                letterSpacing: "0.01em",
              }}>Admin</span>
            )}
          </div>
          <span style={{ fontSize: "1.1rem", color: otherIsAdmin ? "#64748b" : "var(--ink-3)", lineHeight: 1 }}>
            {otherIsAdmin ? "UMP Support" : "Seller"}
          </span>
        </div>

        {/* Admin-mode chip — right side */}
        {iAmAdmin && (
          <div className="msg-admin-chip">
            <i className="fa-solid fa-shield-halved" style={{ fontSize: "0.9rem" }} />
            <span>Admin</span>
          </div>
        )}
      </div>

      {/* ── Admin notice strip (dismissible) ── */}
      {otherIsAdmin && !noticeDismissed && (
        <button
          className={`msg-notice-strip${otherIsAdmin ? " dark" : ""}`}
          onClick={() => setNoticeDismissed(true)}
          style={{ width: "100%", textAlign: "left", border: "none", font: "inherit" }}
        >
          <i className="fa-solid fa-shield-halved" style={{ color: "#f59e0b", flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: "1.15rem" }}>
            Official UMP support — messages are monitored for quality
          </span>
          <i className="fas fa-xmark" style={{ color: "var(--ink-4)", fontSize: "1rem", flexShrink: 0 }} />
        </button>
      )}

      {/* ── Messages area ── */}
      <div className="msg-bubble-area" style={{ background: "var(--surface)" }}>
        {loading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "8px 0" }}>
            {[80, 60, 90, 50, 70].map((w, i) => (
              <div key={i} style={{ display: "flex", justifyContent: i % 2 === 0 ? "flex-start" : "flex-end" }}>
                <Skel w={w * 2} h={36} r={18} />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div style={{ margin: "auto", textAlign: "center", color: "var(--ink-3)", paddingTop: 40 }}>
            <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--line)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px", fontSize: "1.6rem" }}>
              <i className="fas fa-comment-dots" />
            </div>
            <p style={{ fontSize: "1.3rem", margin: 0 }}>No messages yet</p>
            <p style={{ fontSize: "1.15rem", color: "var(--ink-4)", marginTop: 4 }}>Say hello to start the conversation</p>
          </div>
        ) : null}

        {messages.map((msg, idx) => {
          const isMe          = msg.isOwn;
          const isAdminMsg    = msg.isAdminMessage;
          const isNegotiation = msg.type === "negotiation" && msg.meta;

          const prevMsg = messages[idx - 1];
          const showDateSep = !prevMsg || (
            msg.createdAt && prevMsg.createdAt &&
            new Date(msg.createdAt).toDateString() !== new Date(prevMsg.createdAt).toDateString()
          );

          const iAmSellerOnThisCard = isNegotiation && (
            msg.meta.isResponse ? isMe : !isMe
          );

          // Optimistic messages (not yet confirmed by the server) don't have a real
          // id yet — replying to one would silently send replyTo: null since the
          // backend rejects non-ObjectId values, so hide the affordance until then.
          const isPending = typeof msg._id === "string" && msg._id.startsWith("opt_");

          let bubbleBg, bubbleColor, borderRadius;
          if (isNegotiation) {
            bubbleBg = "transparent"; bubbleColor = "var(--ink-1)"; borderRadius = 0;
          } else if (isAdminMsg && isMe) {
            bubbleBg = "#1e293b"; bubbleColor = "#f1f5f9"; borderRadius = "18px 18px 4px 18px";
          } else if (isAdminMsg) {
            bubbleBg = "#1e293b"; bubbleColor = "#f1f5f9"; borderRadius = "18px 18px 18px 4px";
          } else if (isMe) {
            bubbleBg = "var(--accent)"; bubbleColor = "#fff"; borderRadius = "18px 18px 4px 18px";
          } else {
            bubbleBg = "var(--white)"; bubbleColor = "var(--ink-1)"; borderRadius = "18px 18px 18px 4px";
          }

          return (
            <div key={msg._id} id={`msg-${msg._id}`} style={{ display: "flex", flexDirection: "column", alignItems: isMe ? "flex-end" : "flex-start", gap: 2, transition: "background .3s", borderRadius: 10 }}>

              {/* Date separator */}
              {showDateSep && msg.createdAt && (
                <div style={{ alignSelf: "center", margin: "10px 0 6px", display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                  <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
                  <span style={{ fontSize: "1.05rem", color: "var(--ink-3)", whiteSpace: "nowrap", padding: "2px 10px", background: "var(--surface)", borderRadius: 20, border: "1px solid var(--line)" }}>
                    {formatDateSeparator(msg.createdAt)}
                  </span>
                  <div style={{ flex: 1, height: 1, background: "var(--line)" }} />
                </div>
              )}

              {/* Label above incoming admin message */}
              {!isMe && isAdminMsg && (
                <div style={{ display: "flex", alignItems: "center", gap: 4, paddingLeft: 4, marginBottom: 1 }}>
                  <i className="fa-solid fa-shield-halved" style={{ fontSize: "0.9rem", color: "#f59e0b" }} />
                  <span style={{ fontSize: "1.05rem", fontWeight: 700, color: "#1e293b" }}>UMP Team</span>
                </div>
              )}

              {/* Negotiation label */}
              {isNegotiation && (
                <div style={{ display: "flex", alignItems: "center", gap: 5, paddingLeft: isMe ? 0 : 4, paddingRight: isMe ? 4 : 0, marginBottom: 2 }}>
                  <i className="fas fa-handshake" style={{ fontSize: "1rem", color: "var(--accent)" }} />
                  <span style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--ink-2)" }}>
                    {msg.meta?.isResponse ? "Negotiation response" : "Price negotiation"}
                  </span>
                </div>
              )}

              <div style={{ display: "flex", alignItems: "flex-end", gap: 4, maxWidth: isNegotiation ? "min(340px, 86vw)" : "78%" }}>
                {isMe && !isNegotiation && !isPending && (
                  <button
                    type="button"
                    onClick={() => setReplyingTo({ _id: msg._id, text: msg.content || msg.text, isOwn: msg.isOwn })}
                    title="Reply"
                    style={{ order: -1, background: "none", border: "none", cursor: "pointer", color: "var(--ink-4)", padding: 4, flexShrink: 0 }}
                  >
                    <i className="fas fa-reply" style={{ fontSize: "1.1rem" }} />
                  </button>
                )}

                <div style={{ minWidth: 0 }}>
                  {msg.replyTo && (
                    <button
                      type="button"
                      onClick={() => scrollToMessage(msg.replyTo._id)}
                      style={{
                        display: "block", width: "100%", textAlign: "left", cursor: "pointer",
                        background: isMe ? "rgba(255,255,255,.18)" : "var(--surface)",
                        border: "none", borderLeft: `3px solid ${isMe ? "rgba(255,255,255,.5)" : "var(--accent)"}`,
                        borderRadius: 8, padding: "5px 9px", marginBottom: 3,
                        fontSize: "1.15rem", lineHeight: 1.3,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: isMe ? "rgba(255,255,255,.85)" : "var(--accent)", fontSize: "1.05rem" }}>
                        {replyLabelFor(msg.replyTo)}
                      </div>
                      <div style={{
                        color: isMe ? "rgba(255,255,255,.85)" : "var(--ink-3)",
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}>
                        {msg.replyTo.text || "Attachment"}
                      </div>
                    </button>
                  )}
                  <div style={{
                    background: bubbleBg, color: bubbleColor,
                    padding: isNegotiation ? 0 : "9px 14px",
                    borderRadius,
                    fontSize: "1.4rem", lineHeight: 1.5,
                    boxShadow: isAdminMsg ? "0 2px 8px rgba(30,41,59,.18)" : isNegotiation ? "none" : "0 1px 3px rgba(0,0,0,.07)",
                    wordBreak: "break-word",
                    border: isAdminMsg ? "1px solid rgba(245,158,11,.12)" : "none",
                  }}>
                    {isNegotiation ? (
                      <NegotiationCard
                        msg={msg}
                        iAmSeller={iAmSellerOnThisCard}
                        onRespond={handleNegotiationRespond}
                        onApply={handleApplyPrice}
                      />
                    ) : (msg.content || msg.text)}
                  </div>
                </div>

                {!isMe && !isNegotiation && (
                  <button
                    type="button"
                    onClick={() => setReplyingTo({ _id: msg._id, text: msg.content || msg.text, isOwn: msg.isOwn })}
                    title="Reply"
                    style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink-4)", padding: 4, flexShrink: 0 }}
                  >
                    <i className="fas fa-reply" style={{ fontSize: "1.1rem" }} />
                  </button>
                )}
              </div>

              {/* Timestamp + admin indicator */}
              <div style={{ display: "flex", alignItems: "center", gap: 4, paddingLeft: isMe ? 0 : 4, paddingRight: isMe ? 4 : 0 }}>
                <span style={{ fontSize: "1rem", color: "var(--ink-4)" }}>
                  {formatMessageTime(msg.createdAt)}
                </span>
                {isMe && isAdminMsg && (
                  <span style={{ fontSize: "0.95rem", color: "#f59e0b", display: "flex", alignItems: "center", gap: 2, fontWeight: 600 }}>
                    <i className="fa-solid fa-shield-halved" style={{ fontSize: "0.75rem" }} /> Admin
                  </span>
                )}
                {isMe && !isAdminMsg && (
                  <i
                    className={`fas ${msg.isRead || msg.deliveredAt ? "fa-check-double" : "fa-check"}`}
                    style={{ fontSize: "0.85rem", color: msg.isRead ? "#3b82f6" : "var(--ink-4)" }}
                  />
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* ── Reply preview strip ── */}
      {replyingTo && (
        <div style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: "8px 14px", background: "var(--surface)",
          borderTop: "1px solid var(--line)",
        }}>
          <div style={{ flex: 1, minWidth: 0, borderLeft: "3px solid var(--accent)", paddingLeft: 8 }}>
            <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--accent)" }}>
              Replying to {replyingTo.isOwn ? "yourself" : (other.name || "them")}
            </div>
            <div style={{ fontSize: "1.15rem", color: "var(--ink-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {replyingTo.text || "Attachment"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink-3)", padding: 6, flexShrink: 0 }}
            aria-label="Cancel reply"
          >
            <i className="fas fa-xmark" style={{ fontSize: "1.3rem" }} />
          </button>
        </div>
      )}

      {/* ── Input bar ── */}
      <form onSubmit={send} className="msg-input-bar">
        <div className={`msg-input-pill${iAmAdmin ? " admin" : ""}`}>
          {iAmAdmin && (
            // .msg-input-pill aligns children to flex-end (so the pill grows
            // upward as the textarea gains lines) — without alignSelf this
            // icon sinks to the textarea's bottom edge instead of sitting on
            // the text baseline, making it look like it's falling out of the pill.
            <i className="fa-solid fa-shield-halved" style={{ color: "#f59e0b", fontSize: "1.1rem", marginRight: 8, flexShrink: 0, alignSelf: "center" }} />
          )}
          <textarea
            ref={inputRef}
            rows={1}
            placeholder={iAmAdmin ? "Message as UMP Admin…" : "Type a message…"}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
            }}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter inserts a newline (standard chat-app convention)
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(e);
              }
            }}
          />
        </div>
        <button
          type="submit"
          className={`msg-send-btn${hasText ? ` ready${iAmAdmin ? " admin" : ""}` : " idle"}`}
          disabled={!hasText || sending}
          aria-label="Send"
        >
          {sending
            ? <i className="fas fa-spinner fa-spin" />
            : <i className="fas fa-paper-plane" style={{ marginLeft: hasText ? -1 : 0 }} />}
        </button>
      </form>
    </div>
  );
}
