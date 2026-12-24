// apps/api/utils/uploadStorage.js - Chat upload ownership, quota, and cleanup.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const ChatMessage = require("../models/ChatMessage");

const UPLOAD_DIR = path.join(__dirname, "..", "uploads");
const SAFE_UPLOAD_FILENAME = /^[A-Za-z0-9._-]+$/;

const DEFAULT_UPLOAD_QUOTA_BYTES = 50 * 1024 * 1024;
const DEFAULT_UPLOAD_RETENTION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function integerFromEnv(name, fallback, { allowZero = false } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) return fallback;
  if (parsed === 0 && !allowZero) return fallback;
  return parsed;
}

function uploadQuotaBytes() {
  return integerFromEnv("CHAT_UPLOAD_QUOTA_BYTES", DEFAULT_UPLOAD_QUOTA_BYTES, {
    allowZero: true,
  });
}

function uploadRetentionMs() {
  return integerFromEnv(
    "CHAT_UPLOAD_RETENTION_MS",
    DEFAULT_UPLOAD_RETENTION_MS,
    {
      allowZero: true,
    },
  );
}

function uploadCleanupIntervalMs() {
  return integerFromEnv(
    "CHAT_UPLOAD_CLEANUP_INTERVAL_MS",
    DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS,
  );
}

const uploadSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true, unique: true },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    size: { type: Number, required: true, min: 0 },
    mimetype: String,
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ChatMessage",
      default: null,
      index: true,
    },
    unreferencedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true },
);

const quotaSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    usedBytes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

const ChatUpload =
  mongoose.models.ChatUpload || mongoose.model("ChatUpload", uploadSchema);
const ChatUploadQuota =
  mongoose.models.ChatUploadQuota ||
  mongoose.model("ChatUploadQuota", quotaSchema);

function uploadFilenameFromUrl(value) {
  if (typeof value !== "string") return null;

  const marker = "/uploads/";
  const index = value.lastIndexOf(marker);
  if (index === -1) return null;

  const filename = value.slice(index + marker.length);
  if (!SAFE_UPLOAD_FILENAME.test(filename)) return null;
  return filename;
}

function attachmentFilenames(attachments) {
  const filenames = new Set();
  for (const attachment of attachments || []) {
    if (!attachment || typeof attachment !== "object") continue;
    for (const key of ["url", "previewUrl"]) {
      const filename = uploadFilenameFromUrl(attachment[key]);
      if (filename) filenames.add(filename);
    }
  }
  return filenames;
}

async function referencedFilenames() {
  const messages = await ChatMessage.find({
    "attachments.0": { $exists: true },
  })
    .select("attachments.url attachments.previewUrl")
    .lean();

  const filenames = new Set();
  for (const message of messages) {
    for (const filename of attachmentFilenames(message.attachments)) {
      filenames.add(filename);
    }
  }
  return filenames;
}

async function ensureQuotaRecord(userId) {
  const existing = await ChatUploadQuota.exists({ userId });
  if (existing) return;

  const ownerId = new mongoose.Types.ObjectId(String(userId));
  const rows = await ChatUpload.aggregate([
    { $match: { ownerId } },
    { $group: { _id: null, usedBytes: { $sum: "$size" } } },
  ]);
  const usedBytes = rows[0]?.usedBytes || 0;

  try {
    await ChatUploadQuota.updateOne(
      { userId },
      { $setOnInsert: { usedBytes } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function reserveUpload(userId, size) {
  if (!Number.isFinite(size) || size < 0) return false;

  const quota = uploadQuotaBytes();
  if (size > quota) return false;

  await ensureQuotaRecord(userId);
  const updated = await ChatUploadQuota.findOneAndUpdate(
    { userId, usedBytes: { $lte: quota - size } },
    { $inc: { usedBytes: size } },
    { new: true },
  );
  return !!updated;
}

async function releaseUpload(userId, size) {
  if (!Number.isFinite(size) || size <= 0) return;

  await ChatUploadQuota.updateOne(
    { userId },
    [
      {
        $set: {
          usedBytes: {
            $cond: [
              {
                $gt: [{ $subtract: [{ $ifNull: ["$usedBytes", 0] }, size] }, 0],
              },
              { $subtract: [{ $ifNull: ["$usedBytes", 0] }, size] },
              0,
            ],
          },
        },
      },
    ],
    { updatePipeline: true },
  );
}

async function createUploadRecord({ filename, ownerId, size, mimetype }) {
  return ChatUpload.create({
    filename,
    ownerId,
    size,
    mimetype,
    messageId: null,
    unreferencedAt: new Date(),
  });
}

async function linkUploadsToMessage(attachments, messageId) {
  const filenames = attachmentFilenames(attachments);
  if (filenames.size === 0) return;

  await ChatUpload.updateMany(
    { filename: { $in: [...filenames] } },
    { $set: { messageId, unreferencedAt: null } },
  );
}

async function releaseUploadsForMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return;

  const messageIds = messages.map((message) => message._id);
  const filenames = new Set();
  for (const message of messages) {
    for (const filename of attachmentFilenames(message.attachments)) {
      filenames.add(filename);
    }
  }
  if (filenames.size === 0) return;

  const referenced = await referencedFilenames();
  const releasedAt = new Date();

  for (const filename of filenames) {
    const update = referenced.has(filename)
      ? { $set: { messageId: null } }
      : { $set: { messageId: null, unreferencedAt: releasedAt } };

    await ChatUpload.updateMany(
      { filename, messageId: { $in: messageIds } },
      update,
    );
  }
}

async function removeStoredFile(filename) {
  try {
    await fs.promises.unlink(path.join(UPLOAD_DIR, filename));
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return true;
    return false;
  }
}

async function cleanupUnreferencedUploads({ now = new Date() } = {}) {
  const retentionMs = uploadRetentionMs();
  const cutoff = new Date(now.getTime() - retentionMs);
  const referenced = await referencedFilenames();
  const records = await ChatUpload.find().lean();
  const known = new Set();
  let deletedCount = 0;

  for (const record of records) {
    const filename = record.filename;
    if (!filename || !SAFE_UPLOAD_FILENAME.test(filename)) continue;
    known.add(filename);

    if (referenced.has(filename)) {
      if (record.unreferencedAt !== null) {
        await ChatUpload.updateOne(
          { _id: record._id },
          { $set: { unreferencedAt: null } },
        );
      }
      continue;
    }

    const unreferencedAt = record.unreferencedAt || record.createdAt;
    if (unreferencedAt && unreferencedAt > cutoff) continue;

    if (!(await removeStoredFile(filename))) continue;
    await ChatUpload.deleteOne({ _id: record._id });
    await releaseUpload(record.ownerId, record.size);
    deletedCount += 1;
  }

  let entries = [];
  try {
    entries = await fs.promises.readdir(UPLOAD_DIR, { withFileTypes: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const filename = entry.name;
    if (filename.startsWith(".")) continue;
    if (known.has(filename) || referenced.has(filename)) continue;
    if (!SAFE_UPLOAD_FILENAME.test(filename)) continue;

    const filePath = path.join(UPLOAD_DIR, filename);
    const stat = await fs.promises.stat(filePath).catch(() => null);
    if (!stat || stat.mtime > cutoff) continue;

    if (await removeStoredFile(filename)) deletedCount += 1;
  }

  return { deletedCount };
}

function startUploadCleanup({ runImmediately = false } = {}) {
  let running = false;

  const run = async () => {
    if (running) return;
    running = true;
    try {
      await cleanupUnreferencedUploads();
    } catch (error) {
      console.error("Upload cleanup failed:", error.message);
    } finally {
      running = false;
    }
  };

  if (runImmediately) run();
  const timer = setInterval(run, uploadCleanupIntervalMs());
  if (typeof timer.unref === "function") timer.unref();

  return () => clearInterval(timer);
}

module.exports = {
  UPLOAD_DIR,
  uploadQuotaBytes,
  uploadRetentionMs,
  uploadCleanupIntervalMs,
  uploadFilenameFromUrl,
  reserveUpload,
  releaseUpload,
  createUploadRecord,
  linkUploadsToMessage,
  releaseUploadsForMessages,
  cleanupUnreferencedUploads,
  startUploadCleanup,
  ChatUpload,
  ChatUploadQuota,
};
