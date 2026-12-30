import { useEffect, useState } from "react";
import { CalendarPost } from "../types";
import { api, errorMessage } from "../services/api";
import { Button, Field, Notice } from "./UI";

type Channel = {
  id: string;
  name: string;
  organization: string;
  platform: string;
};
export function Publisher({
  post,
  connected,
  close,
  done,
}: {
  post: CalendarPost;
  connected: boolean;
  close: () => void;
  done: (message: string) => void;
}) {
  const [key, setKey] = useState("");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelId, setChannel] = useState("");
  const [media, setMedia] = useState("");
  const [kind, setKind] = useState("image");
  const [ai, setAi] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = channels.find((c) => c.id === channelId);
  const action = post.bufferId
    ? "refresh"
    : channels.length
      ? "queue"
      : "channels";
  const when = new Date(post.scheduledAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "long",
  });
  const submit = async () => {
    if (busy) return;
    if (
      action === "queue" &&
      (!selected ||
        !window.confirm(
          "Automatically publish this post to " +
            post.platform +
            " · " +
            selected.name +
            " on " +
            when +
            "? Buffer will publish even if PostPilot is closed.",
        ))
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (action === "channels") {
        const { data } = await api.post("/publishing/channels", {
          key: key || undefined,
        });
        const matches = data.channels.filter(
          (c: Channel) => c.platform === post.platform,
        );
        setChannels(matches);
        if (!matches.length)
          setError(
            "No eligible " +
              post.platform +
              " channel. Connect an active channel in Buffer. Facebook groups and personal Instagram profiles require manual publishing.",
          );
      } else {
        const { data } = await api.post(
          "/publishing/" + post.id + "/" + action,
          {
            key: key || undefined,
            channelId,
            updatedAt: post.updatedAt,
            media: media.trim() || undefined,
            kind,
            ai,
            confirm: true,
          },
        );
        done("Buffer status for " + post.title + " · " + data.post.delivery);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <form
        className="modal-card publisher"
        role="dialog"
        aria-modal="true"
        aria-label="Buffer publishing"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>{post.bufferId ? "Check delivery" : "Auto-publish with Buffer"}</h2>
        <strong>
          {post.platform} · {when}
        </strong>
        <p className="review-copy">{post.text}</p>
        {connected ? (
          <p>Using your saved Buffer connection.</p>
        ) : (
          <>
            <p>
              Connect your channel in{" "}
              <a
                href="https://publish.buffer.com/"
                target="_blank"
                rel="noreferrer"
              >
                Buffer
              </a>
              , then create a{" "}
              <a
                href="https://publish.buffer.com/settings/api"
                target="_blank"
                rel="noreferrer"
              >
                personal API key
              </a>{" "}
              with organization, channel and post read access plus post write
              access. PostPilot uses the key for this dialog only.
            </p>
            <Field label="Buffer API key">
              <input
                required
                type="password"
                minLength={8}
                autoComplete="off"
                disabled={busy}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value.trim());
                  setChannels([]);
                  setChannel("");
                }}
              />
            </Field>
          </>
        )}
        {action === "queue" && (
          <>
            <Field label="Publish to">
              <select
                required
                value={channelId}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option value="">Choose a channel</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.organization}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Media type">
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
            </Field>
            <Field
              label={
                "Public HTTPS media URL" +
                (["Instagram", "TikTok"].includes(post.platform)
                  ? " (required)"
                  : " (optional)")
              }
            >
              <input
                required={["Instagram", "TikTok"].includes(post.platform)}
                type="url"
                placeholder="https://…"
                value={media}
                onChange={(e) => setMedia(e.target.value)}
              />
            </Field>
            <label>
              <input
                type="checkbox"
                checked={ai}
                onChange={(e) => setAi(e.target.checked)}
              />{" "}
              Disclose AI assistance
            </label>
            <p>
              Manage changes and cancellations in Buffer after submission. Check
              network requirements before scheduling.
            </p>
          </>
        )}
        {error && <Notice message={error} />}
        <div className="modal-actions">
          <Button
            disabled={busy}
            variant="secondary"
            type="button"
            onClick={close}
          >
            Close
          </Button>
          <Button disabled={busy} type="submit">
            {busy
              ? "Working…"
              : action === "channels"
                ? "Find channels"
                : action === "queue"
                  ? "Schedule in Buffer"
                  : "Refresh status"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function BufferSettings({
  connected,
  update,
}: {
  connected: boolean;
  update: (value: boolean) => void;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [names, setNames] = useState("");
  const url = "/publishing/connection";
  useEffect(() => {
    let active = true;
    api
      .get(url)
      .then(({ data }) => {
        if (active) update(data.connected);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [update]);
  return (
    <details
      className="panel"
      style={{ padding: "18px", marginBottom: "18px" }}
    >
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        {busy
          ? "Checking Buffer…"
          : connected
            ? "Buffer connected"
            : "Connect Buffer"}
      </summary>
      <form
        style={{ display: "grid", gap: "12px", marginTop: "12px" }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            busy ||
            (connected &&
              !window.confirm(
                "Remove the saved Buffer key? Existing posts will still publish through Buffer.",
              ))
          )
            return;
          setBusy(true);
          setError("");
          try {
            const { data } = connected
              ? await api.delete(url)
              : await api.put(url, { key });
            setKey("");
            update(data.connected);
            setNames(
              data.channels
                ?.map((c: Channel) => c.platform + " · " + c.name)
                .join(", ") || "",
            );
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {connected ? (
          <p>
            {names} Choose Auto-publish on a calendar entry to review the
            channel and time. Disconnecting removes the saved key. Manage
            scheduled posts in Buffer.
          </p>
        ) : (
          <>
            <p>
              Create a{" "}
              <a
                href="https://publish.buffer.com/settings/api"
                target="_blank"
                rel="noreferrer"
              >
                Buffer API key
              </a>{" "}
              with read access to organizations, channels and posts, plus write
              access to posts. PostPilot encrypts it for your account. Saving it
              does not publish anything.
            </p>
            <Field label="Buffer API key">
              <input
                type="password"
                autoComplete="off"
                required
                minLength={8}
                maxLength={2048}
                disabled={busy}
                value={key}
                onChange={(e) => setKey(e.target.value.trim())}
              />
            </Field>
          </>
        )}
        {error && <Notice message={error} />}
        <Button type="submit" disabled={busy}>
          {connected ? "Disconnect Buffer" : "Verify and save"}
        </Button>
      </form>
    </details>
  );
}
