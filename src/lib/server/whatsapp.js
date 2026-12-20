import "server-only";
import { randomUUID } from "crypto";
import {
  deleteLogin,
  readLogin,
  releaseLock,
  takeLock,
  writeLogin,
} from "@/lib/server/whatsapp-store";

// Sends PDFs from the admin's own WhatsApp, as a linked device like WhatsApp
// Web. The connection is only open while something is sent: the hosting may stop
// a server as soon as it has answered.

const CONNECT_TIMEOUT = 40 * 1000;
const ACK_TIMEOUT = 25 * 1000;
const LOGOUT_TIMEOUT = 10 * 1000;
const LOGOUT_ATTEMPTS = 2;
// The phone of a customer may ask for a message again right after it was sent,
// and a newly linked phone still hands over its keys.
const IDLE_AFTER_SEND = 8 * 1000;
const IDLE_AFTER_LINKING = 30 * 1000;
const LOCK_TIME = 120 * 1000;
const LOCK_WAIT = 30 * 1000;

// Only needed while connected; everything else is part of the login.
const NOT_SAVED = ["message-secret", "sender-key", "sender-key-memory"];

// WhatsApp's answer for a number that may not start new chats for now.
const LIMITED = "463";

/** An error whose message may be shown to the admin. */
export class WhatsAppError extends Error {
  constructor(message, { status = 502, disconnected = false } = {}) {
    super(message);
    this.status = status;
    this.disconnected = disconnected;
  }
}

// On globalThis, so that a reload during development does not lose track of an
// open connection.
const shared = (globalThis.bajarangWhatsApp ??= {
  owner: randomUUID(),
  queue: Promise.resolve(),
  session: null,
  stopLinking: null,
});

// One thing at a time; a failure does not stop the next one.
const enqueue = (task) => {
  const result = shared.queue.then(task);
  shared.queue = result.catch(() => {});
  return result;
};

const sleep = (time) => new Promise((resolve) => setTimeout(resolve, time));

const withTimeout = (promise, time, createError) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(createError()), time);
    }),
  ]).finally(() => clearTimeout(timer));
};

const getStatusCode = (error) => error?.output?.statusCode;

async function lock() {
  const end = Date.now() + LOCK_WAIT;
  while (!(await takeLock(shared.owner, LOCK_TIME))) {
    if (Date.now() > end) {
      throw new WhatsAppError("WhatsApp is busy. Please try again in a minute.");
    }
    await sleep(1000);
  }
}

// `saved` is the stored login, or null to link a new phone.
async function createSession(saved) {
  const baileys = await import("baileys");
  const { BufferJSON, proto } = baileys;

  const stored = saved ? JSON.parse(saved, BufferJSON.reviver) : null;
  const creds = stored?.creds || baileys.initAuthCreds();
  const keys = stored?.keys || {};
  const connectedAt = stored?.connectedAt || Date.now();

  const keyStore = {
    get: (type, ids) =>
      Object.fromEntries(
        ids
          .filter((id) => keys[type]?.[id] != null)
          .map((id) => [
            id,
            type === "app-state-sync-key"
              ? proto.Message.AppStateSyncKeyData.fromObject(keys[type][id])
              : keys[type][id],
          ]),
      ),
    set: (data) => {
      for (const [type, records] of Object.entries(data)) {
        keys[type] ??= {};
        for (const [id, value] of Object.entries(records)) {
          if (value) keys[type][id] = value;
          else delete keys[type][id];
        }
      }
    },
  };

  const socket = baileys.makeWASocket({
    auth: { creds, keys: keyStore },
    autoConnect: false,
    // Shown on the phone under Linked devices.
    browser: ["Bajarang Home Decor", "Chrome", "1.0"],
    countryCode: "IN",
    // The phone keeps showing its notifications.
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldIgnoreJid: (jid) =>
      Boolean(
        baileys.isJidGroup(jid) ||
          baileys.isJidBroadcast(jid) ||
          baileys.isJidNewsletter(jid),
      ),
    // Its log would contain phone numbers and keys.
    logger: createSilentLogger(),
  });

  const getPhone = () => baileys.jidDecode(creds.me?.id)?.user || "";

  return {
    baileys,
    creds,
    socket,
    getPhone,
    lastUsed: Date.now(),
    save: () =>
      writeLogin(
        JSON.stringify(
          {
            creds,
            connectedAt,
            keys: Object.fromEntries(
              Object.entries(keys).filter(([type]) => !NOT_SAVED.includes(type)),
            ),
          },
          BufferJSON.replacer,
        ),
        { phone: getPhone(), name: creds.me?.name || "", connectedAt },
      ),
  };
}

function createSilentLogger() {
  const ignore = () => {};
  const logger = {
    level: "silent",
    trace: ignore,
    debug: ignore,
    info: ignore,
    warn: ignore,
    error: ignore,
    child: () => logger,
  };
  return logger;
}

// The library's own logout closes the connection without waiting for an answer,
// and then the phone may never hear of it.
async function requestLogout({ socket, creds }) {
  try {
    await withTimeout(
      socket.query({
        tag: "iq",
        attrs: { to: "s.whatsapp.net", type: "set", xmlns: "md" },
        content: [
          {
            tag: "remove-companion-device",
            attrs: { jid: creds.me.id, reason: "user_initiated" },
          },
        ],
      }),
      LOGOUT_TIMEOUT,
      () => new Error("no answer"),
    );
  } catch (error) {
    // Also when WhatsApp hangs up right away; the caller checks the result.
    console.warn("WhatsApp logout was not answered:", error.message);
  }
}

// Runs inside the queue.
async function closeSession() {
  const { session } = shared;
  if (!session) return;
  shared.session = null;
  try {
    await session.socket.destroy();
    await session.save();
  } finally {
    await releaseLock(shared.owner);
  }
}

// Runs inside the queue.
async function forgetSession() {
  const { session } = shared;
  shared.session = null;
  await session?.socket.destroy().catch(() => {});
  await deleteLogin();
  await releaseLock(shared.owner);
}

// Runs inside the queue. Returns the open connection, or opens it.
async function openSession() {
  await lock();
  if (!shared.session) {
    try {
      const saved = await readLogin();
      if (saved) shared.session = await createSession(saved);
    } catch (error) {
      await releaseLock(shared.owner);
      throw error;
    }
    if (!shared.session) {
      await forgetSession();
      throw new WhatsAppError("WhatsApp is not connected. Connect it in Settings.", {
        status: 409,
        disconnected: true,
      });
    }
  }

  const { session } = shared;
  session.lastUsed = Date.now();
  try {
    await withTimeout(
      session.socket.connect(),
      CONNECT_TIMEOUT,
      () => new WhatsAppError("WhatsApp did not answer. Please try again."),
    );
    return session;
  } catch (error) {
    const { loggedOut, forbidden } = session.baileys.DisconnectReason;
    const code = getStatusCode(error);
    if (code === loggedOut) {
      await forgetSession();
      throw new WhatsAppError(
        "WhatsApp was disconnected on the phone. Connect it again in Settings.",
        { status: 409, disconnected: true },
      );
    }
    await closeSession();
    if (error instanceof WhatsAppError) throw error;
    console.error("WhatsApp connection failed:", code, error.message);
    throw new WhatsAppError(
      code === forbidden
        ? "WhatsApp refused this number. Open WhatsApp on the phone to see why."
        : "WhatsApp could not be reached. Please try again.",
    );
  }
}

/**
 * Closes the connection once nothing was sent for a while. Call it after the
 * answer was sent, and keep the server running until it is done.
 */
export async function closeWhenIdle(idle = IDLE_AFTER_SEND) {
  const { session } = shared;
  if (!session) return;
  try {
    await enqueue(() => shared.session === session && session.save());
    const { lastUsed } = session;
    await sleep(idle);
    await enqueue(async () => {
      // Something was sent in the meantime; that request closes it.
      if (shared.session === session && session.lastUsed === lastUsed) {
        await closeSession();
      }
    });
  } catch (error) {
    console.error("Closing WhatsApp failed:", error.message);
  }
}

/** Sends a PDF to a number in WhatsApp's format. Resolves once it is accepted. */
export const sendPdf = ({ phone, pdf, fileName }) =>
  enqueue(async () => {
    const { baileys, creds, socket } = await openSession();

    let contact;
    try {
      [contact] = (await socket.onWhatsApp(phone)) || [];
    } catch (error) {
      console.error("WhatsApp number check failed:", error.message);
      throw new WhatsAppError("WhatsApp could not be reached. Please try again.");
    }
    if (!contact?.exists) {
      throw new WhatsAppError("This mobile number is not on WhatsApp.", {
        status: 400,
      });
    }

    const messageId = baileys.generateMessageIDV2(creds.me.id);
    let onAnswer;
    const answer = new Promise((resolve) => {
      onAnswer = ({ attrs }) => {
        if (attrs.id === messageId) resolve(attrs.error || "");
      };
      socket.ws.on("CB:ack,class:message", onAnswer);
    });

    try {
      try {
        await socket.sendMessage(
          contact.jid,
          { document: pdf, mimetype: "application/pdf", fileName },
          { messageId },
        );
      } catch (error) {
        console.error("WhatsApp send failed:", error.message);
        throw new WhatsAppError("The PDF could not be sent. Please try again.");
      }

      const refusal = await withTimeout(
        answer,
        ACK_TIMEOUT,
        () =>
          new WhatsAppError(
            "WhatsApp did not confirm the PDF. Check the chat before sending it again.",
          ),
      );
      if (refusal) {
        console.error("WhatsApp refused a message:", refusal);
        throw new WhatsAppError(
          refusal === LIMITED
            ? "WhatsApp does not let this number start new chats right now. Stop sending for a day."
            : "WhatsApp did not accept the PDF. Please try again.",
        );
      }
    } finally {
      socket.ws.off("CB:ack,class:message", onAnswer);
    }
  });

/**
 * Links a phone. `onQr` gets the text of every new QR code and `onScanned` is
 * called after the scan. Resolves with the phone number. `signal` stops it, but
 * not after the scan: the phone already shows the link by then.
 */
export async function linkPhone({ onQr, onScanned, signal }) {
  // A dialog that was closed without telling the server.
  shared.stopLinking?.();

  const session = await createSession(null);
  const { socket, baileys } = session;
  let scanned = false;
  const stop = () => {
    if (!scanned) socket.destroy().catch(() => {});
  };
  shared.stopLinking = stop;
  signal.addEventListener("abort", stop, { once: true });

  let onScan;
  const scan = new Promise((resolve) => {
    onScan = resolve;
  });
  socket.ev.on("connection.update", ({ qr, isNewLogin }) => {
    if (qr) onQr(qr);
    if (isNewLogin) {
      scanned = true;
      onScanned();
      onScan();
    }
  });

  try {
    if (signal.aborted) stop();
    const connected = socket.connect();
    // Ends by itself when nobody scans: WhatsApp gives out only a few codes.
    await Promise.race([connected, scan]);
    await withTimeout(
      connected,
      CONNECT_TIMEOUT,
      () => new WhatsAppError("WhatsApp did not finish connecting. Please try again."),
    );
  } catch (error) {
    await socket.destroy().catch(() => {});
    if (error instanceof WhatsAppError) throw error;
    const expired =
      !scanned && getStatusCode(error) === baileys.DisconnectReason.timedOut;
    if (!signal.aborted && !expired) {
      console.error("WhatsApp linking failed:", error.message);
    }
    throw new WhatsAppError(
      expired
        ? "The QR code has expired."
        : "WhatsApp could not be connected. Please try again.",
    );
  } finally {
    signal.removeEventListener("abort", stop);
    if (shared.stopLinking === stop) shared.stopLinking = null;
  }

  let savedName;
  return enqueue(async () => {
    try {
      await lock();
      savedName = session.creds.me?.name;
      await session.save();
    } catch (error) {
      // Nothing was saved, so it could not be logged out later.
      await requestLogout(session);
      await socket.destroy().catch(() => {});
      throw error;
    }
    shared.session = session;
    session.lastUsed = Date.now();
    // Unless it is a business account, the phone tells its name a little later.
    socket.ev.on("creds.update", ({ me }) => {
      if (!me?.name || me.name === savedName) return;
      savedName = me.name;
      enqueue(() => shared.session === session && session.save()).catch(
        (error) => console.error("Saving WhatsApp failed:", error.message),
      );
    });
    return session.getPhone();
  });
}

export const finishLinking = () => closeWhenIdle(IDLE_AFTER_LINKING);

/**
 * Logs out on the phone too, so this app is gone from its Linked devices, and
 * forgets the login. Without a confirmation the login is kept, as only it can
 * log out; `force` forgets it anyway. Resolves with whether the phone was told.
 */
export const unlinkPhone = ({ force = false } = {}) =>
  enqueue(async () => {
    try {
      for (let attempt = 0; attempt <= LOGOUT_ATTEMPTS; attempt += 1) {
        // Once the phone has removed this app, WhatsApp refuses the login. That
        // is the only sure sign, so it connects again after every logout.
        const session = await openSession();
        if (attempt < LOGOUT_ATTEMPTS) {
          await requestLogout(session);
          await session.socket.disconnect();
        }
      }
      await closeSession();
    } catch (error) {
      // openSession has already forgotten the login.
      if (error.disconnected) return true;
      console.error("WhatsApp logout failed:", error.message);
    }

    if (force) {
      await forgetSession();
      return false;
    }
    throw new WhatsAppError("WhatsApp could not be logged out on the phone.");
  });
