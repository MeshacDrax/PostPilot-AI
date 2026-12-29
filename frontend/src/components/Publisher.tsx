import { useState } from "react";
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
  close,
  done,
}: {
  post: CalendarPost;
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
        const { data } = await api.post("/publishing/channels", { key });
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
            key,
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
