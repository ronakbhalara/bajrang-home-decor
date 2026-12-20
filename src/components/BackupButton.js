"use client";

import { useEffect, useRef, useState } from "react";
import { DatabaseBackup, FolderOpen } from "lucide-react";
import toast from "react-hot-toast";
import { BACKUP_FOLDER, createBackup, getBackupDownloads } from "@/lib/backup";
import {
  canUseFolder,
  chooseFolder,
  forgetFolder,
  getSavedFolder,
  writeBackup,
} from "@/lib/backup-folder";
import { downloadBlob } from "@/lib/pdf";

// A second download right behind the first can replace it on a phone.
const DOWNLOAD_GAP = 1500;

function FolderDialog({ busy, onChoose, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="camera-dialog backup-dialog"
      aria-labelledby="backupTitle"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="backupTitle">Where should backups be kept?</h2>
      <p>
        Choose a place once. A folder named <strong>{BACKUP_FOLDER}</strong> is
        made there, and every backup gets its own folder in it with the date and
        time.
      </p>
      <p>
        The browser does not accept Documents, Downloads or the Desktop itself.
        Open one of them, make a new folder in it and choose that.
      </p>
      <div className="camera-actions">
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button primary"
          onClick={onChoose}
          disabled={busy}
        >
          <FolderOpen size={18} />
          Choose folder
        </button>
      </div>
    </dialog>
  );
}

// Saves all data as a JSON and an Excel file.
export default function BackupButton() {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  // Without a chosen folder the backup is downloaded as two files.
  const save = async (chosen) => {
    const toastId = toast.loading("Making the backup...");
    try {
      const backup = await createBackup();
      if (!chosen) {
        const [json, excel] = getBackupDownloads(backup);
        downloadBlob(excel.blob, excel.name);
        await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP));
        downloadBlob(json.blob, json.name);
        // Some phones let only the first file through without a new tap.
        toast.success(
          <span>
            Backup downloaded: Excel and JSON. Is one missing? Tap it:{" "}
            <button
              type="button"
              className="toast-link"
              onClick={() => downloadBlob(excel.blob, excel.name)}
            >
              Excel
            </button>{" "}
            <button
              type="button"
              className="toast-link"
              onClick={() => downloadBlob(json.blob, json.name)}
            >
              JSON
            </button>
          </span>,
          { id: toastId, duration: 20000 },
        );
        return;
      }
      await writeBackup(chosen, BACKUP_FOLDER, backup);
      toast.success(
        <span>
          Backup saved in {BACKUP_FOLDER} / {backup.folder}
          <button
            type="button"
            className="toast-link"
            onClick={() => {
              toast.dismiss(toastId);
              setAsking(true);
            }}
          >
            Change place
          </button>
        </span>,
        { id: toastId, duration: 10000 },
      );
    } catch (error) {
      if (error?.name === "NotFoundError") {
        // The chosen folder was moved or deleted.
        await forgetFolder();
        toast.error("The backup folder is gone. Choose a place again.", {
          id: toastId,
        });
        setAsking(true);
        return;
      }
      toast.error(error?.message || "The backup could not be made.", {
        id: toastId,
      });
    }
  };

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      // Closing the browser's folder window is not an error.
      if (error?.name !== "AbortError") {
        toast.error(error?.message || "The folder could not be used.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClick = () =>
    run(async () => {
      if (!canUseFolder()) {
        await save(null);
        return;
      }
      const folder = await getSavedFolder();
      if (folder) await save(folder);
      else setAsking(true);
    });

  const handleChoose = () =>
    run(async () => {
      const folder = await chooseFolder();
      setAsking(false);
      await save(folder);
    });

  return (
    <>
      <button
        type="button"
        className="button secondary backup-button"
        onClick={handleClick}
        disabled={busy}
        aria-label="Backup"
        title="Save all data as JSON and Excel"
      >
        <DatabaseBackup size={19} />
        <span>Backup</span>
      </button>
      {asking ? (
        <FolderDialog
          busy={busy}
          onChoose={handleChoose}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}
