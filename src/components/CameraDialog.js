"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";

const getCameraError = (error) => {
  if (error?.name === "NotAllowedError") {
    return "Camera access is blocked. Allow it in the browser's site settings and try again.";
  }
  if (error?.name === "NotFoundError") {
    return "No camera was found on this device.";
  }
  return "The camera could not be started. Close other apps that use it and try again.";
};

/**
 * Live camera for computers; phones open their own camera app instead.
 * `onCapture` resolves to true when the photo was kept.
 */
export default function CameraDialog({ onCapture, onClose }) {
  const dialogRef = useRef(null);
  const videoRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [count, setCount] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    const video = videoRef.current;
    let active = true;
    let stream = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    dialog.showModal();
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: {
          facingMode: "environment",
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
      })
      .then((cameraStream) => {
        stream = cameraStream;
        if (active) video.srcObject = stream;
        else stop();
      })
      .catch((cameraError) => {
        if (active) setError(getCameraError(cameraError));
      });

    return () => {
      active = false;
      stop();
      video.srcObject = null;
      dialog.close();
    };
  }, []);

  const takePhoto = () => {
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          setError("The photo could not be taken. Please try again.");
          return;
        }
        const kept = await onCapture(
          new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" }),
        );
        if (kept) setCount((current) => current + 1);
      },
      "image/jpeg",
      0.95,
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="camera-dialog"
      aria-label="Take photo"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {error ? <p role="alert">{error}</p> : null}
      <video
        ref={videoRef}
        hidden={Boolean(error)}
        autoPlay
        muted
        playsInline
        onLoadedData={() => setReady(true)}
      />
      <div className="camera-actions">
        <span role="status">
          {count ? `${count} photo${count > 1 ? "s" : ""} added` : ""}
        </span>
        <button type="button" className="button secondary" onClick={onClose}>
          {count ? "Done" : "Cancel"}
        </button>
        <button
          type="button"
          className="button primary"
          onClick={takePhoto}
          disabled={!ready || Boolean(error)}
        >
          <Camera size={18} />
          Take photo
        </button>
      </div>
    </dialog>
  );
}
