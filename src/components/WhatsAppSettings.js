"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import {
  MessageCircle,
  QrCode as QrCodeIcon,
  Smartphone,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import toast from "react-hot-toast";
import { useWhatsApp } from "@/context/WhatsAppContext";
import { connectWhatsApp, disconnectWhatsApp } from "@/lib/whatsapp";

const formatPhone = (phone) =>
  phone.replace(/^91(\d{5})(\d{5})$/, "+91 $1 $2").replace(/^(?=\d)/, "+");

// Gets a QR code from the server and waits for the scan. Leaving it stops that.
function QrCode({ onCancel, onConnected }) {
  // Pressing "Show a new QR code" starts over.
  const [attempt, setAttempt] = useState(0);
  const [image, setImage] = useState("");
  const [scanned, setScanned] = useState(false);
  const [error, setError] = useState("");
  const onConnectedRef = useRef(onConnected);

  useEffect(() => {
    onConnectedRef.current = onConnected;
  });

  useEffect(() => {
    const stopper = new AbortController();
    connectWhatsApp({
      signal: stopper.signal,
      onMessage: (message) => {
        if (stopper.signal.aborted) return;
        if (message.type === "qr") setImage(message.image);
        if (message.type === "scanned") setScanned(true);
      },
    })
      .then((phone) => {
        if (!stopper.signal.aborted) onConnectedRef.current(phone);
      })
      .catch((connectError) => {
        if (!stopper.signal.aborted) setError(connectError.message);
      });
    return () => stopper.abort();
  }, [attempt]);

  const retry = () => {
    setImage("");
    setScanned(false);
    setError("");
    setAttempt((current) => current + 1);
  };

  return (
    <>
      <div className="whatsapp-qr" role="status">
        {error ? (
          <>
            <p>{error}</p>
            <button
              type="button"
              className="button whatsapp-button"
              onClick={retry}
            >
              Show a new QR code
            </button>
          </>
        ) : scanned ? (
          <>
            <div className="spinner" />
            <p>Scanned. Connecting, please wait...</p>
          </>
        ) : image ? (
          <img src={image} alt="QR code to connect WhatsApp" />
        ) : (
          <>
            <div className="spinner" />
            <p>Getting the QR code...</p>
          </>
        )}
      </div>
      {scanned && !error ? null : (
        <button type="button" className="whatsapp-cancel" onClick={onCancel}>
          Cancel
        </button>
      )}
    </>
  );
}

// The name of the account can arrive up to half a minute after the scan.
const NAME_CHECKS = 8;
const NAME_CHECK_GAP = 5000;

export default function WhatsAppSettings() {
  const { status, error, refresh, setStatus } = useWhatsApp();
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const needsName = Boolean(status?.connected && !status.name);
  useEffect(() => {
    if (!needsName) return;
    let checks = 0;
    const timer = setInterval(() => {
      checks += 1;
      if (checks === NAME_CHECKS) clearInterval(timer);
      refresh();
    }, NAME_CHECK_GAP);
    return () => clearInterval(timer);
  }, [needsName, refresh]);

  const handleConnected = (phone) => {
    setConnecting(false);
    setStatus({ connected: true, phone });
    toast.success("WhatsApp connected.");
  };

  const handleDisconnect = async () => {
    if (
      !window.confirm(
        "Disconnect WhatsApp? It is also removed from Linked devices on the phone.",
      )
    ) {
      return;
    }
    setDisconnecting(true);
    try {
      const { removedFromPhone } = await disconnectWhatsApp().catch((error) => {
        if (
          error.canForce &&
          window.confirm(
            "The phone could not be reached, so it still shows this app. Press Cancel to try again later, or OK to disconnect only here.",
          )
        ) {
          return disconnectWhatsApp({ force: true });
        }
        throw error;
      });
      setStatus({ connected: false });
      if (removedFromPhone) {
        toast.success("WhatsApp disconnected here and on the phone.");
      } else {
        toast(
          "Disconnected here. Also remove Bajarang Home Decor under Linked devices on the phone.",
          { duration: 10000 },
        );
      }
    } catch (disconnectError) {
      toast.error(disconnectError.message);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <h1>Settings</h1>
      </div>

      <section className="list-sheet whatsapp-card">
        <header className="whatsapp-header">
          <MessageCircle size={26} aria-hidden="true" />
          <h2>WhatsApp</h2>
          {status ? (
            <span className={`whatsapp-state${status.connected ? " is-on" : ""}`}>
              {status.connected ? "Connected" : "Not connected"}
            </span>
          ) : null}
        </header>

        {status?.connected ? (
          <div className="whatsapp-account">
            <span className="whatsapp-avatar">
              <Smartphone size={26} aria-hidden="true" />
            </span>
            <div>
              <strong>{status.name || formatPhone(status.phone || "")}</strong>
              <span>
                {status.name
                  ? formatPhone(status.phone || "")
                  : "Bills are sent from this number."}
              </span>
            </div>
            <button
              type="button"
              className="button secondary"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              <Unplug size={18} />
              {disconnecting ? "Disconnecting..." : "Disconnect"}
            </button>
          </div>
        ) : status ? (
          <div className="whatsapp-login">
            <div>
              <h3>Scan to connect</h3>
              <ol className="whatsapp-steps">
                <li>
                  <span>
                    Open <strong>WhatsApp</strong> on your phone
                  </span>
                </li>
                <li>
                  <span>
                    Tap <strong>Menu ⋮</strong> on Android, or{" "}
                    <strong>Settings</strong> on iPhone
                  </span>
                </li>
                <li>
                  <span>
                    Tap <strong>Linked devices</strong>, then{" "}
                    <strong>Link a device</strong>
                  </span>
                </li>
                <li>
                  <span>Point your phone at the QR code</span>
                </li>
              </ol>
            </div>
            <div className="whatsapp-scan">
              {connecting ? (
                <QrCode
                  onCancel={() => setConnecting(false)}
                  onConnected={handleConnected}
                />
              ) : (
                <div className="whatsapp-qr">
                  <QrCodeIcon size={84} strokeWidth={1.2} aria-hidden="true" />
                  <button
                    type="button"
                    className="button whatsapp-button"
                    onClick={() => setConnecting(true)}
                  >
                    Connect WhatsApp
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : error ? (
          <div className="whatsapp-account">
            <p>{error}</p>
            <button type="button" className="button secondary" onClick={refresh}>
              Try again
            </button>
          </div>
        ) : (
          <div className="page-loading">
            <div className="spinner" role="status" aria-label="Loading" />
          </div>
        )}

        <p className="whatsapp-note">
          <TriangleAlert size={20} aria-hidden="true" />
          <span>
            Do not send too many messages in one day, or WhatsApp can block your
            number. This is not an official WhatsApp service.
          </span>
        </p>
      </section>
    </div>
  );
}
