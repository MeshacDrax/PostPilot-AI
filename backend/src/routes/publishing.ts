import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { ApiError, asyncHandler } from "../utils/http";

import { encryptAiApiKey, decryptAiApiKey } from "../services/aiCredentials";
const router = Router();
const credentials = z.object({
  key: z.string().trim().min(8).max(2048).regex(/^\S+$/),
});
const channel = z.object({
  id: z.string(),
  name: z.string(),
  service: z.string(),
  type: z.string(),
  isLocked: z.boolean(),
  isDisconnected: z.boolean(),
  isQueuePaused: z.boolean(),
});
const fields = "id name service type isLocked isDisconnected isQueuePaused";
const platforms: Record<string, string> = {
  twitter: "X",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};
function available(c: z.infer<typeof channel>) {
  return (
    platforms[c.service] &&
    !c.isLocked &&
    !c.isQueuePaused &&
    !c.isDisconnected &&
    !(c.service === "instagram" && c.type === "profile") &&
    !(c.service === "facebook" && c.type === "group")
  );
}
async function request(key: string, query: string, variables: object = {}) {
  try {
    const response = await fetch("https://api.buffer.com", {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw new ApiError(
        response.status === 401 ? 400 : 502,
        "Check the Buffer key, permissions and rate limits.",
      );
    const result = await response.json();
    if (result.errors?.length || !result.data) throw new Error();
    return result.data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      502,
      "Buffer did not confirm this request. Check the queue in Buffer.",
    );
  }
}
async function resolveKey(userId: string, supplied?: string) {
  if (supplied) return supplied;
  const saved = await prisma.bufferConnection.findUnique({ where: { userId } });
  if (!saved) throw new ApiError(400, "Connect Buffer on the calendar first.");
  return decryptAiApiKey(saved.encryptedApiKey);
}
router.get(
  "/connection",
  asyncHandler(async (req, res) => {
    const saved = await prisma.bufferConnection.findUnique({
      where: { userId: req.user!.id },
      select: { userId: true },
    });
    res.set("Cache-Control", "no-store").json({ connected: !!saved });
  }),
);
router.delete(
  "/connection",
  asyncHandler(async (req, res) => {
    await prisma.bufferConnection.deleteMany({
      where: { userId: req.user!.id },
    });
    res.json({ connected: false });
  }),
);
async function discover(key: string) {
  const account = await request(
    key,
    "query { account { organizations { id name } } }",
  );
  const orgs = z
    .array(z.object({ id: z.string(), name: z.string() }))
    .parse(account.account.organizations);
  const lists = await Promise.all(
    orgs.map(async (org) => {
      const data = await request(
        key,
        "query Channels($input: ChannelsInput!) { channels(input:$input) { " +
          fields +
          " } }",
        { input: { organizationId: org.id } },
      );
      return channel
        .array()
        .parse(data.channels)
        .filter(available)
        .map((c) => ({
          id: c.id,
          name: c.name,
          organization: org.name,
          platform: platforms[c.service],
        }));
    }),
  );
  return lists.flat();
}
router.put(
  "/connection",
  asyncHandler(async (req, res) => {
    const { key } = credentials.parse(req.body);
    const userId = req.user!.id;
    const channels = await discover(key);
    if (!channels.length)
      throw new ApiError(
        400,
        "No active channels. Check Buffer permissions and paused queues.",
      );
    const encryptedApiKey = encryptAiApiKey(key);
    await prisma.bufferConnection.upsert({
      where: { userId },
      create: { userId, encryptedApiKey },
      update: { encryptedApiKey },
    });
    res.set("Cache-Control", "no-store").json({ connected: true, channels });
  }),
);
router.post(
  "/channels",
  asyncHandler(async (req, res) => {
    const key = await resolveKey(
      req.user!.id,
      credentials.partial().parse(req.body).key,
    );
    res
      .set("Cache-Control", "no-store")
      .json({ channels: await discover(key) });
  }),
);
const publish = credentials.partial().extend({
  channelId: z.string().min(1),
  updatedAt: z.string().datetime(),
  confirm: z.literal(true),
  media: z
    .string()
    .url()
    .max(2000)
    .refine((v) => {
      const u = new URL(v);
      return u.protocol === "https:" && !u.username && !u.password;
    })
    .optional(),
  kind: z.enum(["image", "video"]).default("image"),
  ai: z.boolean().default(false),
});
router.post(
  "/:id/queue",
  asyncHandler(async (req, res) => {
    const input = publish.parse(req.body);
    const where = { id: req.params.id, userId: req.user!.id };
    const post = await prisma.calendarPost.findFirst({ where });
    if (!post) throw new ApiError(404, "Post not found.");
    if (
      post.delivery ||
      post.status !== "SCHEDULED" ||
      post.updatedAt.toISOString() !== input.updatedAt
    )
      throw new ApiError(409, "Refresh your calendar before scheduling.");
    if (post.scheduledAt.getTime() < Date.now() + 120000)
      throw new ApiError(400, "Choose a time at least two minutes ahead.");
    if (["Instagram", "TikTok"].includes(post.platform) && !input.media)
      throw new ApiError(400, "A public media URL is required.");
    const key = await resolveKey(req.user!.id, input.key);
    const data = await request(
      key,
      "query Channel($input:ChannelInput!){channel(input:$input){" +
        fields +
        "}}",
      { input: { id: input.channelId } },
    );
    const c = channel.parse(data.channel);
    if (
      !available(c) ||
      c.id !== input.channelId ||
      platforms[c.service] !== post.platform
    )
      throw new ApiError(
        400,
        "Choose a connected, active channel for this platform.",
      );
    const metadata =
      c.service === "twitter"
        ? { twitter: { isAiGenerated: input.ai } }
        : c.service === "instagram"
          ? {
              instagram: {
                type: input.kind === "video" ? "reel" : "post",
                shouldShareToFeed: true,
                isAiGenerated: input.ai,
              },
            }
          : c.service === "facebook"
            ? { facebook: { type: "post" } }
            : c.service === "tiktok"
              ? { tiktok: { isAiGenerated: input.ai } }
              : undefined;
    const payload = {
      channelId: c.id,
      text: post.text,
      schedulingType: "automatic",
      mode: "customScheduled",
      dueAt: post.scheduledAt.toISOString(),
      aiAssisted: input.ai,
      metadata,
      assets: input.media ? [{ [input.kind]: { url: input.media } }] : [],
    };
    // Claim once before any external write. A timeout must never cause a blind retry.
    const claim = await prisma.calendarPost.updateMany({
      where: {
        ...where,
        updatedAt: post.updatedAt,
        delivery: null,
        status: "SCHEDULED",
      },
      data: { delivery: "CHECK_BUFFER", destination: c.name },
    });
    if (!claim.count)
      throw new ApiError(
        409,
        "This post changed or has already been submitted.",
      );
    const answer = await request(
      key,
      "mutation Queue($input:CreatePostInput!){createPost(input:$input){... on PostActionSuccess {post{id status}} ... on MutationError {message}}}",
      { input: payload },
    );
    if (answer.createPost?.message && !answer.createPost.post) {
      await prisma.calendarPost.updateMany({
        where: { ...where, delivery: "CHECK_BUFFER" },
        data: { delivery: null, destination: null },
      });
      throw new ApiError(
        400,
        "Buffer declined this post. Check channel access, media, length and scheduling limits.",
      );
    }
    const remote = answer.createPost?.post;
    if (!remote?.id)
      throw new ApiError(
        502,
        "Submission unconfirmed. Check Buffer before taking further action.",
      );
    const saved = await prisma.calendarPost.update({
      where: { id: post.id },
      data: {
        bufferId: remote.id,
        delivery: remote.status,
        status: remote.status === "sent" ? "PUBLISHED" : "SCHEDULED",
      },
    });
    res.json({ post: saved });
  }),
);
router.post(
  "/:id/refresh",
  asyncHandler(async (req, res) => {
    const key = await resolveKey(
      req.user!.id,
      credentials.partial().parse(req.body).key,
    );
    const post = await prisma.calendarPost.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!post?.bufferId) throw new ApiError(404, "No linked Buffer post.");
    const saved = await refreshDelivery(post, key);
    res.json({ post: saved });
  }),
);
export default router;

async function refreshDelivery(
  post: { id: string; updatedAt: Date; bufferId: string | null },
  key: string,
) {
  const data = await request(
    key,
    "query Post($input:PostInput!){post(input:$input){id status dueAt}}",
    { input: { id: post.bufferId } },
  );
  if (data.post?.id !== post.bufferId || !data.post.status)
    throw new ApiError(502, "Check this post in Buffer.");
  const saved = await prisma.calendarPost.update({
    where: { id: post.id, updatedAt: post.updatedAt },
    data: {
      delivery: data.post.status,
      status: data.post.status === "sent" ? "PUBLISHED" : "SCHEDULED",
      ...(data.post.dueAt ? { scheduledAt: new Date(data.post.dueAt) } : {}),
    },
  });
  return saved;
}

export async function checkDelivery(message: unknown) {
  const { id } = z
    .object({ id: z.string().min(1) })
    .parse(message);
  const post = await prisma.calendarPost.findUnique({ where: { id } });
  if (
    !post?.bufferId ||
    post.status !== "SCHEDULED" ||
    !["scheduled", "sending"].includes(post.delivery || "")
  )
    return;
  if (post.scheduledAt.getTime() > Date.now()) return;
  const saved = await prisma.bufferConnection.findUnique({
    where: { userId: post.userId },
  });
  if (!saved) return;
  const result = await refreshDelivery(
    post,
    decryptAiApiKey(saved.encryptedApiKey),
  );
  return result;
}
