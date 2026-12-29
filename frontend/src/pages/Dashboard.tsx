import { useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  ChevronRight,
  FileText,
  Heart,
  Layers,
  Lightbulb,
  PenLine,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLoad } from "../hooks/useLoad";
import { Analytics } from "../types";
import { Notice, Spinner } from "../components/UI";

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [idea, setIdea] = useState("");
  const usage = useOutletContext<{ limit: number; used: number } | null>();
  const { data, error, loading, reload } = useLoad<Analytics>(
    "/analytics",
    "analytics",
  );
  const peak = Math.max(
    1,
    ...(data?.monthlyActivity ?? []).map((m) => m.count),
  );
  const total = data?.monthlyActivity.reduce((n, m) => n + m.count, 0) ?? 0;
  return (
    <div className="overview">
      <header>
        <div>
          <span>
            {new Date().toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </span>
          <h1>Welcome back, {user?.name.split(" ")[0]}!</h1>
        </div>
        <Link to="/app/calendar">
          <CalendarDays size={18} /> Calendar
        </Link>
      </header>
      <form
        className="compose"
        onSubmit={(event) => {
          event.preventDefault();
          navigate("/app/generate", { state: { brief: idea.trim() } });
        }}
      >
        <label htmlFor="brief">What would you like to write?</label>
        <div>
          <PenLine size={19} />
          <input
            id="brief"
            maxLength={3000}
            placeholder="Describe your next post…"
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
          />
          <button className="pp-btn">
            Create post <ArrowRight size={17} />
          </button>
        </div>
        <nav>
          <Link to="/app/templates">
            <Layers /> Browse templates
          </Link>
          <Link to="/app/ideas">
            <Lightbulb /> Find ideas
          </Link>
          <Link to="/app/brands">
            <Sparkles /> Brand kit
          </Link>
        </nav>
      </form>
      {error && (
        <>
          <Notice message={error} />
          <button className="text-link" onClick={() => void reload()}>
            Retry
          </button>
        </>
      )}
      {loading ? (
        <Spinner />
      ) : (
        data && (
          <>
            <div className="metrics">
              {(
                [
                  [FileText, "Posts this month", data.generatedThisMonth],
                  [Bookmark, "Saved posts", data.savedPosts],
                  [Heart, "Favorites", data.favoritePosts],
                  [
                    Sparkles,
                    "Monthly usage",
                    usage ? usage.used + " / " + usage.limit : data.aiUsage,
                  ],
                ] as const
              ).map(([Icon, label, value]) => (
                <article key={label}>
                  <Icon />
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </div>
            <div className="overview-grid">
              <section>
                <header>
                  <h2>Recent posts</h2>
                  <Link to="/app/content?view=all">
                    View all <ArrowRight size={15} />
                  </Link>
                </header>
                {data.recent.length ? (
                  data.recent.map((item) => (
                    <Link
                      key={item.id}
                      className="post-row"
                      to={"/app/content?edit=" + item.id}
                    >
                      <span>{item.platform[0]}</span>
                      <div>
                        <strong>{item.title || item.contentType}</strong>
                        <small>
                          {item.platform} ·{" "}
                          {new Date(item.createdAt).toLocaleDateString(
                            "en-GB",
                            { month: "short", day: "numeric" },
                          )}
                        </small>
                      </div>
                      <ChevronRight size={17} />
                    </Link>
                  ))
                ) : (
                  <div className="blank-library">
                    <FileText />
                    <h3>No posts yet</h3>
                    <p>Your drafts will appear here as you write.</p>
                    <Link to="/app/templates">
                      Start with a template <ArrowRight size={16} />
                    </Link>
                  </div>
                )}
              </section>
              <section>
                <header>
                  <h2>Activity</h2>
                  <Link to="/app/analytics">
                    Analytics <ArrowRight size={15} />
                  </Link>
                </header>
                <p>
                  {total} {total === 1 ? "post" : "posts"} in the last 6 months
                </p>
                <div className="graph">
                  {data.monthlyActivity.map(({ month, count }) => (
                    <div key={month}>
                      <small>{count}</small>
                      <i style={{ height: count ? (count / peak) * 90 : 2 }} />
                      {month}
                    </div>
                  ))}
                </div>
                <h3>Platforms</h3>
                {data.byPlatform.length ? (
                  data.byPlatform.map((item) => (
                    <p className="network-row" key={item.name}>
                      {item.name}
                      <strong>{item.count}</strong>
                    </p>
                  ))
                ) : (
                  <p>Create a post to see your platform mix.</p>
                )}
              </section>
            </div>
          </>
        )
      )}
    </div>
  );
}
